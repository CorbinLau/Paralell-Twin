import { NextResponse } from "next/server";
import {
  evaluateMessage,
  type PersonaName,
  type RelationshipStage,
} from "@/lib/relationshipBrain";
import { buildRelationshipContext, buildRelationshipInstructions, type ConversationMessage } from "@/lib/relationshipContext";
import { getLlmProvider, type LlmHistoryMessage } from "@/lib/llm/provider";
import { getChatExchangeByRequestId, getRecentHistory, getRelevantHumanMemories, persistChatExchange } from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { classifierPersonaNames, getActivePersona, personaKeys, type PersonaKey } from "@/lib/creatorPersonas";
import { randomUUID } from "node:crypto";
import {
  applyPostGenerationGate,
  getLocalFallbackReply,
  getBoundedYellowReply,
  type ChatMode,
} from "@/lib/relationshipPipeline";

const modes: ChatMode[] = ["Human", "Twin", "Mystery"];
const stages: RelationshipStage[] = ["New", "Familiar", "Close", "Intimate"];

function isMode(value: unknown): value is ChatMode {
  return typeof value === "string" && modes.includes(value as ChatMode);
}

function isStage(value: unknown): value is RelationshipStage {
  return typeof value === "string" && stages.includes(value as RelationshipStage);
}

function sanitizeHistory(value: unknown): ConversationMessage[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item): item is { sender: unknown; text: unknown } => Boolean(item) && typeof item === "object")
    .filter(
      (item): item is { sender: "me" | "them"; text: string } =>
        (item.sender === "me" || item.sender === "them") && typeof item.text === "string",
    )
    .slice(-12)
    .map((item) => ({ sender: item.sender, text: item.text.trim().slice(0, 2000) }))
    .filter((item) => item.text.length > 0);
}

function toLlmHistory(history: ConversationMessage[]): LlmHistoryMessage[] {
  return history.map((item) => ({
    role: item.sender === "me" ? "user" : "assistant",
    content: item.text,
  }));
}

export async function POST(request: Request) {
  let body: { message?: unknown; history?: unknown; mode?: unknown; personaKey?: unknown; persona?: unknown; stage?: unknown; requestId?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
  if (!message) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }
  if (body.requestId !== undefined && (typeof body.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId))) {
    return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
  }
  const requestId = typeof body.requestId === "string" ? body.requestId : randomUUID();

  try {
    const existing = await getChatExchangeByRequestId(requestId, message);
    if (existing) return NextResponse.json(existing);
  } catch {
    console.error("Could not check an existing chat request.");
    return NextResponse.json({ error: "Conversation unavailable. Please try again." }, { status: 503 });
  }

  const mode: ChatMode = isMode(body.mode) ? body.mode : "Mystery";
  const legacyKey = Object.entries(classifierPersonaNames)
    .find(([, name]) => name === body.persona)?.[0] as PersonaKey | undefined;
  if (body.persona !== undefined && !legacyKey) {
    return NextResponse.json({ error: "This side of the creator is unavailable." }, { status: 400 });
  }
  const requestedKey = body.personaKey ?? legacyKey;
  if (requestedKey !== undefined && (typeof requestedKey !== "string" ||
      !personaKeys.includes(requestedKey as PersonaKey))) {
    return NextResponse.json({ error: "This side of the creator is unavailable." }, { status: 400 });
  }
  let selectedPersona: Awaited<ReturnType<typeof getActivePersona>>;
  try {
    selectedPersona = await getActivePersona(requestedKey as PersonaKey | undefined);
  } catch {
    console.error("Could not load active Persona.");
    return NextResponse.json({ error: "Conversation unavailable. Please try again." }, { status: 503 });
  }
  if (!selectedPersona) {
    return NextResponse.json({ error: "This side of the creator is not available." }, { status: 409 });
  }
  const persona: PersonaName = classifierPersonaNames[selectedPersona.key];
  const stage: RelationshipStage = isStage(body.stage) ? body.stage : "Familiar";
  const evaluation = evaluateMessage(message, stage, persona);

  if (evaluation.status === "RED") {
    try {
      const exchange = await persistChatExchange(message, evaluation.suggestedResponse, true, requestId);
      return NextResponse.json(exchange);
    } catch {
      console.error("Could not persist the deferred question for the creator.");
      return NextResponse.json({
        reply: `${evaluation.suggestedResponse} I couldn't save this for the creator just now. Please try again later.`,
        handoffSaved: false,
      });
    }
  }
  const boundedReply = getBoundedYellowReply(message, evaluation, persona);
  if (boundedReply !== null) {
    try {
      return NextResponse.json(await persistChatExchange(message, boundedReply, false, requestId));
    } catch {
      console.error("Could not save the bounded conversation exchange.");
      return NextResponse.json({ error: "Message could not be saved. Please try again." }, { status: 503 });
    }
  }

  let history: LlmHistoryMessage[];
  let humanConfirmedMemories: string[];
  let creatorCanon: Awaited<ReturnType<typeof getActiveCreatorCanon>>;
  try {
    creatorCanon = await getActiveCreatorCanon();
    [history, humanConfirmedMemories] = await Promise.all([
      getRecentHistory(creatorCanon), getRelevantHumanMemories(message, creatorCanon),
    ]);
  } catch {
    console.error("Could not load relationship history from persistent storage.");
    return NextResponse.json({ error: "Conversation unavailable. Please try again." }, { status: 503 });
  }
  const context = buildRelationshipContext({ message, evaluation, persona: selectedPersona, stage, humanConfirmedMemories, creatorCanon });
  const provider = getLlmProvider();
  let generatedResponse: string | null = null;

  if (provider) {
    try {
      generatedResponse = await provider.generateResponse({
        instructions: buildRelationshipInstructions(context),
        history: history.length > 0 ? history : toLlmHistory(sanitizeHistory(body.history)),
        message,
      });
    } catch (error) {
      console.warn("LLM unavailable — using local fallback.", error instanceof Error ? error.message : "Unknown provider error");
    }
  } else {
    console.info("LLM unavailable — using local fallback.");
  }

  const finalResponse = applyPostGenerationGate({
    response: generatedResponse ?? getLocalFallbackReply(message, mode, evaluation, creatorCanon),
    message,
    mode,
    persona,
    evaluation,
    canon: creatorCanon,
  });

  try {
    const exchange = await persistChatExchange(message, finalResponse.text, false, requestId);
    return NextResponse.json(exchange);
  } catch {
    console.error("Could not persist the conversation exchange.");
    return NextResponse.json({ error: "Message could not be saved. Please try again." }, { status: 503 });
  }
}