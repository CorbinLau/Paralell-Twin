import { NextResponse } from "next/server";
import { getActiveCreatorCanon, prototypeCreatorId } from "@/lib/creatorCanon";
import {
  classifyExpressionMoment,
  buildCreatorExpressionGuidance,
  emmaDemoExpressionDNA,
} from "@/lib/creatorExpression";
import {
  createCalibrationLabTurnPair,
  calibrationLabSemanticConstraints,
  calibrationLabPrompts,
} from "@/lib/calibrationLab";
import { classifierPersonaNames, getActivePersona } from "@/lib/creatorPersonas";
import { runConversationTurn } from "@/lib/conversationTurn";
import { buildCreatorLinguisticGuidance } from "@/lib/creatorFingerprint";
import { getCreatorLinguisticProfile } from "@/lib/creatorFingerprintStore";
import { evaluateMessage } from "@/lib/relationshipBrain";
import { getTwinLabScenario } from "@/lib/twinLabScenarios";

export const dynamic = "force-dynamic";

export async function POST() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const scenario = getTwinLabScenario("close-care");
    if (!scenario) {
      return NextResponse.json({ error: "The shared relationship fixture is unavailable." }, { status: 503 });
    }
    const [creatorCanon, persona, profile] = await Promise.all([
      getActiveCreatorCanon(prototypeCreatorId),
      getActivePersona(prototypeCreatorId, scenario.personaKey),
      getCreatorLinguisticProfile(prototypeCreatorId),
    ]);
    if (!persona) {
      return NextResponse.json({ error: "The shared Persona is unavailable." }, { status: 503 });
    }
    if (!profile.fingerprint) {
      return NextResponse.json({
        error: "No Creator calibration or style evidence is available for the calibrated comparison yet.",
      }, { status: 409 });
    }

    const pairs = await Promise.all(calibrationLabPrompts.map(async (message) => {
      const shared = {
        message,
        stage: scenario.stage,
        persona,
        creatorCanon,
        creatorSentiment: scenario.sentiment,
        creatorExpressionDNA: emmaDemoExpressionDNA,
        subscriberName: "Alex",
        relationshipId: "twin-lab-calibration-before-after",
        history: [],
        humanConfirmedMemories: scenario.humanConfirmedMemories,
        relationshipMetrics: scenario.relationshipMetrics,
        mode: "Mystery" as const,
      };
      const variants = createCalibrationLabTurnPair(shared, profile.fingerprint);
      const results = await Promise.all(variants.map(async ({ variant, input }) => {
        const turn = await runConversationTurn(input);
        const evaluation = evaluateMessage(
          message,
          scenario.stage,
          classifierPersonaNames[persona.key],
          scenario.sentiment,
        );
        const fingerprintGuidance = buildCreatorLinguisticGuidance({
          fingerprint: input.creatorLinguisticFingerprint ?? null,
          preferences: [],
          message,
          relationshipStage: scenario.stage,
        });
        const expressionGuidance = buildCreatorExpressionGuidance({
          dna: emmaDemoExpressionDNA,
          persona: classifierPersonaNames[persona.key],
          stage: scenario.stage,
          moment: classifyExpressionMoment(message, evaluation.status),
          recentCreatorReplies: [],
        });
        return {
          variant,
          reply: turn.response.text,
          authorityResult: {
            classification: turn.metadata.preGate.classification,
            action: turn.metadata.preGate.action,
            wasRewritten: turn.metadata.postGate.wasRewritten,
            deferred: turn.metadata.postGate.deferred,
            pendingHumanReplyWouldCreate: turn.metadata.pendingHumanReplyWouldCreate,
            creatorSentiment: turn.metadata.creatorSentiment,
          },
          fingerprintGuidance,
          expressionGuidance,
          semanticConstraints: calibrationLabSemanticConstraints,
          metadata: turn.metadata,
        };
      }));

      return {
        prompt: message,
        baseline: results.find((item) => item.variant === "baseline"),
        calibrated: results.find((item) => item.variant === "calibrated"),
      };
    }));

    return NextResponse.json({
      context: {
        canon: {
          name: creatorCanon.name,
          bio: creatorCanon.bio,
          stableFacts: creatorCanon.stableFacts,
          likes: creatorCanon.likes,
          dislikes: creatorCanon.dislikes,
          values: creatorCanon.values,
          boundaries: creatorCanon.boundaries,
        },
        persona: { key: persona.key, name: persona.name },
        relationship: { stage: scenario.stage, ...scenario.relationshipMetrics },
        subscriber: {
          name: "Alex",
          history: [],
          humanConfirmedMemories: scenario.humanConfirmedMemories,
        },
        creatorSentiment: scenario.sentiment,
        expressionDNA: { id: emmaDemoExpressionDNA.id, provenance: emmaDemoExpressionDNA.provenance },
        fingerprint: {
          sampleCount: profile.fingerprint.sampleCount,
          confidence: profile.fingerprint.confidence,
          evidenceSufficiency: profile.fingerprint.evidenceSufficiency,
          sourceCounts: profile.fingerprint.sourceCounts,
        },
      },
      semanticConstraints: calibrationLabSemanticConstraints,
      pairs,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(
      "Calibration before/after Twin Lab failed.",
      error instanceof Error ? error.message : "Unknown error",
    );
    return NextResponse.json({ error: "The calibration comparison could not be completed." }, { status: 503 });
  }
}