import { NextResponse } from "next/server";
import { getActiveCreatorCanon, prototypeCreatorId } from "@/lib/creatorCanon";
import { runConversationTurn } from "@/lib/conversationTurn";
import { getActivePersona } from "@/lib/creatorPersonas";
import { getTwinLabScenario } from "@/lib/twinLabScenarios";
import { getTwinLabIdentityProbe } from "@/lib/twinLabIdentityProbes";
import { buildTwinLabIdentityTurnInputs } from "@/lib/twinLabIdentityFixtures";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  let body: { probeId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const probe = getTwinLabIdentityProbe(body.probeId);
  if (!probe) {
    return NextResponse.json({ error: "Choose one of the fixed identity probes." }, { status: 400 });
  }

  try {
    const scenario = getTwinLabScenario("close-care");
    if (!scenario) {
      return NextResponse.json({ error: "The shared relationship fixture is unavailable." }, { status: 503 });
    }
    const [creatorCanon, persona] = await Promise.all([
      getActiveCreatorCanon(prototypeCreatorId),
      getActivePersona(prototypeCreatorId, scenario.personaKey),
    ]);
    if (!persona) {
      return NextResponse.json({ error: "The shared Persona is unavailable." }, { status: 503 });
    }

    const pairedInputs = buildTwinLabIdentityTurnInputs({
      message: probe.message,
      persona,
      creatorCanon,
      scenario,
    });
    const turns = await Promise.all(
      pairedInputs.map(({ input }) => runConversationTurn(input)),
    );

    return NextResponse.json({
      probe,
      controls: {
        creatorCanon: {
          name: creatorCanon.name,
          bio: creatorCanon.bio,
          stableFacts: creatorCanon.stableFacts,
          likes: creatorCanon.likes,
          dislikes: creatorCanon.dislikes,
          values: creatorCanon.values,
          boundaries: creatorCanon.boundaries,
        },
        relationship: {
          stage: scenario.stage,
          ...scenario.relationshipMetrics,
        },
        persona: { key: persona.key, name: persona.name },
        creatorSentiment: scenario.sentiment,
        subscriber: {
          name: "Alex",
          profile: { preferredName: "Alex", interests: [], knownContext: [] },
          relationshipMemory: [],
          humanConfirmedMemories: scenario.humanConfirmedMemories,
        },
        expressionDNA: null,
        explicitStylePreferences: [],
      },
      variants: pairedInputs.map(({ profile }, index) => {
        const turn = turns[index];
        return {
          id: profile.id,
          label: profile.label,
          fingerprint: {
            creatorId: profile.fingerprint.creatorId,
            confidence: profile.fingerprint.confidence,
            sampleCount: profile.fingerprint.sampleCount,
            sourceCounts: profile.fingerprint.sourceCounts,
          },
          reply: turn.response.text,
          responseParts: turn.responseParts,
          metadata: turn.metadata,
        };
      }),
    });
  } catch (error) {
    console.error(
      "Twin Conversation Lab identity comparison failed.",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "The identity comparison could not be completed." }, { status: 503 });
  }
}