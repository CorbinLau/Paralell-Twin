import { NextResponse } from "next/server";
import {
  evaluateMessage,
  type PersonaName,
} from "@/lib/relationshipBrain";
import { buildRelationshipContext, buildRelationshipInstructions } from "@/lib/relationshipContext";
import { getLlmProvider } from "@/lib/llm/provider";
import {
  getChatExchangeByRequestId,
  getRecentHistory,
  getRelevantHumanMemories,
  getRelationshipCreatorSentiment,
  persistChatExchange,
} from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { classifierPersonaNames, getActivePersona, personaKeys, type PersonaKey } from "@/lib/creatorPersonas";
import { requireSubscriberRelationship, currentUserId, accessErrorResponse } from "@/lib/actor";
import { acquireChatTurn, consumeChatBudget, releaseChatTurn } from "@/lib/chatBudget";
import { randomUUID } from "node:crypto";
import {
  applyPostGenerationGate,
  getLocalFallbackReply,
  getBoundedYellowReply,
  type ChatMode,
} from "@/lib/relationshipPipeline";
import {
  assessExpressionNaturalness,
  formatExpressionReply,
} from "@/lib/creatorExpression";

export async function POST(request: Request) {
  let body: { message?: unknown; relationship?: unknown; personaKey?: unknown; persona?: unknown; requestId?: unknown };
  // Authenticate and resolve tenant before parsing content or touching chat storage.
  let relationship: Awaited<ReturnType<typeof requireSubscriberRelationship>>;

  try {
    await currentUserId();
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Authentication unavailable." }, { status: 503 });
  }
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  try {
    relationship = await requireSubscriberRelationship(typeof body.relationship === "string" ? body.relationship : "");
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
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
  let lock: Awaited<ReturnType<typeof acquireChatTurn>>;
  try {
    lock = await acquireChatTurn(relationship.id);
  } catch {
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
  if (!lock) return NextResponse.json({ error: "A reply is still processing. Please retry." }, {
    status: 409, headers: { "Retry-After": "2" },
  });
  try {
    const existing = await getChatExchangeByRequestId(relationship.id, requestId, message);
    if (existing) return NextResponse.json(existing);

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
    const selectedPersona = await getActivePersona(relationship.creatorId, requestedKey as PersonaKey | undefined);
    if (!selectedPersona) return NextResponse.json({ error: "This side of the creator is not available." }, { status: 409 });
    const persona: PersonaName = classifierPersonaNames[selectedPersona.key];
    const stage = relationship.stage;
    const creatorCanon = await getActiveCreatorCanon(relationship.creatorId);
    const creatorSentiment = await getRelationshipCreatorSentiment(relationship.id, creatorCanon);
    const evaluation = evaluateMessage(message, stage, persona, creatorSentiment);

    if (evaluation.status === "RED") {
      try {
        return NextResponse.json(await persistChatExchange(relationship.id, message, evaluation.suggestedResponse, true, requestId));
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
      return NextResponse.json(await persistChatExchange(relationship.id, message, boundedReply, false, requestId));
    }

    if (!await consumeChatBudget(lock, relationship.id)) {
      return NextResponse.json({ error: "Conversation limit reached. Please try later." }, {
        status: 429, headers: { "Retry-After": "60" },
      });
    }
    const [history, humanConfirmedMemories] = await Promise.all([
      getRecentHistory(relationship.id, creatorCanon),
      getRelevantHumanMemories(relationship.id, relationship.subscriberName, message, creatorCanon),
    ]);
    const context = buildRelationshipContext({
      message, evaluation, persona: selectedPersona, stage, humanConfirmedMemories, creatorSentiment, creatorCanon,
      subscriberName: relationship.subscriberName, relationshipId: relationship.id,
      recentCreatorReplies: history.filter((item) => item.role === "assistant").map((item) => item.content),
    });
    const provider = getLlmProvider();
    let generatedResponse: string | null = null;
    if (provider) {
      try {
        generatedResponse = await provider.generateResponse({
          instructions: buildRelationshipInstructions(context), history, message,
        });
      } catch (error) {
        console.warn("LLM unavailable — using local fallback.", error instanceof Error ? error.message : "Unknown provider error");
      }
    }
    const mode: ChatMode = "Mystery"; // Browser-selected mode never asserts human authorship.
    const draft = generatedResponse ?? getLocalFallbackReply(message, mode, evaluation, creatorCanon);
    const expressed = formatExpressionReply(draft, context.creatorExpressionDNA);
    const naturalness = assessExpressionNaturalness(
      expressed.text,
      message,
      context.recentCreatorReplies,
    );
    const responseText = naturalness.useFallback
      ? formatExpressionReply(
          getLocalFallbackReply(message, mode, evaluation, creatorCanon),
          context.creatorExpressionDNA,
        ).text
      : expressed.text;
    const finalResponse = applyPostGenerationGate({
      response: responseText,
      message, mode, persona, evaluation, canon: creatorCanon, creatorSentiment,
    });
    return NextResponse.json(await persistChatExchange(
      relationship.id, message, finalResponse.text, finalResponse.createsPendingReply, requestId,
    ));
  } catch (error) {
    console.error("Could not complete the conversation exchange.", error);
    return NextResponse.json({ error: "Conversation unavailable. Please try again." }, { status: 503 });
  } finally {
    await releaseChatTurn(lock, relationship.id);
  }
}