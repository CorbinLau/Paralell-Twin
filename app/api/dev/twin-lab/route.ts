import { NextResponse } from "next/server";
import { getActiveCreatorCanon, prototypeCreatorId } from "@/lib/creatorCanon";
import { runConversationTurn } from "@/lib/conversationTurn";
import { emmaDemoExpressionDNA } from "@/lib/creatorExpression";
import { getActivePersona } from "@/lib/creatorPersonas";
import { getTwinLabScenario } from "@/lib/twinLabScenarios";
import { getCreatorLinguisticProfile } from "@/lib/creatorFingerprintStore";

export const dynamic = "force-dynamic";

type HistoryEntry = { role: "user" | "assistant"; content: string };

function isHistory(value: unknown): value is HistoryEntry[] {
  return Array.isArray(value) && value.length <= 30 && value.every((item) =>
    typeof item === "object" && item !== null &&
    ((item as Record<string, unknown>).role === "user" ||
      (item as Record<string, unknown>).role === "assistant") &&
    typeof (item as Record<string, unknown>).content === "string" &&
    ((item as Record<string, unknown>).content as string).length <= 2000,
  );
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  let body: { scenarioId?: unknown; message?: unknown; history?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const scenario = getTwinLabScenario(body.scenarioId);
  if (!scenario) {
    return NextResponse.json({ error: "Unknown conversation scenario." }, { status: 400 });
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000) {
    return NextResponse.json({ error: "Message must be between 1 and 2000 characters." }, { status: 400 });
  }
  if (body.history !== undefined && !isHistory(body.history)) {
    return NextResponse.json({ error: "Conversation history is invalid." }, { status: 400 });
  }

  try {
    const [creatorCanon, persona, linguisticProfile] = await Promise.all([
      getActiveCreatorCanon(prototypeCreatorId),
      getActivePersona(prototypeCreatorId, scenario.personaKey),
      getCreatorLinguisticProfile(prototypeCreatorId),
    ]);
    if (!persona) {
      return NextResponse.json({ error: "The scenario Persona is unavailable." }, { status: 503 });
    }

    const turn = await runConversationTurn({
      message,
      stage: scenario.stage,
      persona,
      creatorCanon,
      creatorSentiment: scenario.sentiment,
      creatorExpressionDNA: emmaDemoExpressionDNA,
      creatorLinguisticFingerprint: linguisticProfile.fingerprint,
      creatorStylePreferences: linguisticProfile.preferences,
      subscriberName: "Alex",
      relationshipId: `twin-lab-${scenario.id}`,
      history: body.history as HistoryEntry[] | undefined ?? [],
      humanConfirmedMemories: scenario.humanConfirmedMemories,
      relationshipMetrics: scenario.relationshipMetrics,
      mode: "Mystery",
    });

    return NextResponse.json({
      reply: turn.response.text,
      replyParts: turn.responseParts,
      metadata: turn.metadata,
      pendingHumanReplyMode: turn.response.createsPendingReply ? "would_enqueue_lab_only" : "none",
    });
  } catch (error) {
    console.error("Twin Conversation Lab turn failed.", error instanceof Error ? error.message : "Unknown error");
    return NextResponse.json({ error: "The test turn could not be completed." }, { status: 503 });
  }
}