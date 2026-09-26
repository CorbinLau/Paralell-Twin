import { classifierPersonaNames } from "./creatorPersonas";
import type { ConversationTurnInput } from "./conversationTurn";
import { getLlmProvider } from "./llm/provider";
import { buildRelationshipContext, buildRelationshipInstructions } from "./relationshipContext";
import {
  applyPostGenerationGate,
  type PostGateResult,
} from "./relationshipPipeline";
import {
  assessExpressionNaturalness,
  formatExpressionReply,
} from "./creatorExpression";
import { realizeBoundedInteractionSurface } from "./creatorFingerprint";
import { createDefaultCreatorSentiment } from "./relationshipSentiment";

export async function generatePresenceMessage(input: ConversationTurnInput & {
  instruction: string;
  fallbackText: string;
}): Promise<PostGateResult> {
  const creatorSentiment = input.creatorSentiment ?? createDefaultCreatorSentiment();
  const evaluation = input.evaluation!;
  const context = buildRelationshipContext({
    message: input.message,
    evaluation,
    persona: input.persona,
    stage: input.stage,
    humanConfirmedMemories: input.humanConfirmedMemories ?? [],
    subscriberContinuity: input.subscriberContinuity ?? [],
    subscriberInteractionPrior: input.subscriberInteractionPrior ?? null,
    creatorSentiment,
    creatorCanon: input.creatorCanon,
    subscriberName: input.subscriberName,
    relationshipId: input.relationshipId,
    recentCreatorReplies: input.history
      .filter((item) => item.role === "assistant")
      .map((item) => item.content),
    creatorExpressionDNA: input.creatorExpressionDNA,
    creatorLinguisticFingerprint: input.creatorLinguisticFingerprint,
    creatorStylePreferences: input.creatorStylePreferences,
  });

  let draft: string | null = null;
  const provider = input.provider === undefined ? getLlmProvider() : input.provider;
  if (provider) {
    try {
      const result = await provider.generateResponse({
        instructions: `${buildRelationshipInstructions(context)}

PROACTIVE PRESENCE TASK
${input.instruction}
Write only the message itself. Keep it brief and specific. Do not claim the Creator's feelings, current activity, location, clothing, physical activity, availability, or offline intent. Do not imply that media was just recorded or created.`,
        history: input.history,
        message: `Write a natural follow-up using the relationship context and the Subscriber's earlier message: "${input.message}"`,
      });
      draft = result.trim() || null;
    } catch {
      draft = null;
    }
  }

  const expressed = formatExpressionReply(draft ?? input.fallbackText, context.creatorExpressionDNA).text;
  const naturalness = assessExpressionNaturalness(
    expressed,
    input.message,
    context.recentCreatorReplies,
  );
  const candidate = naturalness.useFallback
    ? formatExpressionReply(input.fallbackText, context.creatorExpressionDNA).text
    : expressed;
  const styled = realizeBoundedInteractionSurface({
    response: candidate,
    fingerprint: input.creatorLinguisticFingerprint ?? null,
    message: input.message,
    classification: evaluation.status,
    preferences: input.creatorStylePreferences ?? [],
  });
  return applyPostGenerationGate({
    response: styled,
    message: input.message,
    mode: input.mode ?? "Mystery",
    persona: classifierPersonaNames[input.persona.key],
    evaluation,
    canon: input.creatorCanon,
    creatorSentiment,
  });
}