import { NextResponse } from "next/server";
import {
  evaluateMessage,
  type PersonaName,
  type RelationshipStage,
} from "@/lib/relationshipBrain";
import { buildRelationshipContext, buildRelationshipInstructions, type ConversationMessage } from "@/lib/relationshipContext";
import { getLlmProvider, type LlmHistoryMessage } from "@/lib/llm/provider";
import { createPendingHumanReply } from "@/lib/pendingHumanReplies";
import {
  applyPostGenerationGate,
  getLocalFallbackReply,
  type ChatMode,
} from "@/lib/relationshipPipeline";

const personas: PersonaName[] = ["Real Me", "Midnight Me", "Parallel Me"];
const modes: ChatMode[] = ["Human", "Twin", "Mystery"];
const stages: RelationshipStage[] = ["New", "Familiar", "Close", "Intimate"];

function isPersona(value: unknown): value is PersonaName {
  return typeof value === "string" && personas.includes(value as PersonaName);
}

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
  let body: { message?: unknown; history?: unknown; mode?: unknown; persona?: unknown; stage?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
  if (!message) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }

  const mode: ChatMode = isMode(body.mode) ? body.mode : "Mystery";
  const persona: PersonaName = isPersona(body.persona) ? body.persona : "Real Me";
  const stage: RelationshipStage = isStage(body.stage) ? body.stage : "Familiar";
  const evaluation = evaluateMessage(message, stage, persona);
  const context = buildRelationshipContext({ message, evaluation, persona, stage });

  if (evaluation.status === "RED") {
    try {
      await createPendingHumanReply(message);
      return NextResponse.json({ reply: evaluation.suggestedResponse });
    } catch {
      console.error("Could not persist the deferred question for the creator.");
      return NextResponse.json({
        reply: `${evaluation.suggestedResponse} I couldn't save this for Emma just now. Please try again later.`,
        handoffSaved: false,
      });
    }
  }

  const history = sanitizeHistory(body.history);
  const provider = getLlmProvider();
  let generatedResponse: string | null = null;

  if (provider) {
    try {
      generatedResponse = await provider.generateResponse({
        instructions: buildRelationshipInstructions(context),
        history: toLlmHistory(history),
        message,
      });
    } catch (error) {
      console.warn("LLM unavailable — using local fallback.", error instanceof Error ? error.message : "Unknown provider error");
    }
  } else {
    console.info("LLM unavailable — using local fallback.");
  }

  const finalResponse = applyPostGenerationGate({
    response: generatedResponse ?? getLocalFallbackReply(message, mode, evaluation),
    message,
    mode,
    persona,
    evaluation,
  });

  return NextResponse.json({ reply: finalResponse.text });
}