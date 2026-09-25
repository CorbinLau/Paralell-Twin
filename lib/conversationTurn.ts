import {
  classifierPersonaNames,
  type CreatorPersona,
} from "./creatorPersonas";
import type { ActiveCreatorCanon } from "./creatorCanon";
import type {
  Evaluation,
  RelationshipStage,
  PersonaName,
} from "./relationshipBrain";
import { evaluateMessage } from "./relationshipBrain";
import { buildRelationshipContext, buildRelationshipInstructions } from "./relationshipContext";
import {
  assessExpressionNaturalness,
  formatExpressionReply,
  splitExpressionMessageUnits,
  type CreatorExpressionDNA,
} from "./creatorExpression";
import { getLlmProvider } from "./llm/provider";
import type { LlmHistoryMessage, LlmProvider } from "./llm/provider";
import {
  applyPostGenerationGate,
  getBoundedYellowReply,
  getLocalFallbackReply,
  type ChatMode,
  type PostGateResult,
} from "./relationshipPipeline";
import {
  createDefaultCreatorSentiment,
  type CreatorSentiment,
} from "./relationshipSentiment";

export type RelationshipMetrics = {
  trust: number;
  warmth: number;
  flirtation: number;
};

export type ConversationTurnInput = {
  message: string;
  stage: RelationshipStage;
  persona: CreatorPersona;
  creatorCanon: ActiveCreatorCanon;
  creatorSentiment?: CreatorSentiment;
  creatorExpressionDNA?: CreatorExpressionDNA | null;
  subscriberName: string;
  relationshipId: string;
  history: LlmHistoryMessage[];
  humanConfirmedMemories?: string[];
  relationshipMetrics?: RelationshipMetrics;
  mode?: ChatMode;
  evaluation?: Evaluation;
  provider?: LlmProvider | null;
};

export type ConversationTurnResult = {
  evaluation: Evaluation;
  response: PostGateResult;
  responseParts: string[];
  usedLiveLlm: boolean;
  generationSource: "deferred" | "bounded_response" | "live_llm" | "local_fallback";
  metadata: {
    relationship: { stage: RelationshipStage } & RelationshipMetrics;
    persona: { key: CreatorPersona["key"]; name: string };
    preGate: { classification: Evaluation["status"]; action: Evaluation["action"] };
    postGate: { wasRewritten: boolean; deferred: boolean };
    pendingHumanReplyWouldCreate: boolean;
    creatorSentiment: CreatorSentiment;
    expressionDNA: { id: string; provenance: string } | null;
    responseParts: string[];
    generationSource: ConversationTurnResult["generationSource"];
  };
};

export async function runConversationTurn(input: ConversationTurnInput): Promise<ConversationTurnResult> {
  const creatorSentiment = input.creatorSentiment ?? createDefaultCreatorSentiment();
  const persona: PersonaName = classifierPersonaNames[input.persona.key];
  const mode = input.mode ?? "Mystery";
  const evaluation = input.evaluation ??
    evaluateMessage(input.message, input.stage, persona, creatorSentiment);
  const boundedReply = getBoundedYellowReply(input.message, evaluation, persona);
  const context = buildRelationshipContext({
    message: input.message,
    evaluation,
    persona: input.persona,
    stage: input.stage,
    humanConfirmedMemories: input.humanConfirmedMemories ?? [],
    creatorSentiment,
    creatorCanon: input.creatorCanon,
    subscriberName: input.subscriberName,
    relationshipId: input.relationshipId,
    recentCreatorReplies: input.history
      .filter((item) => item.role === "assistant")
      .map((item) => item.content),
    relationshipMetrics: input.relationshipMetrics,
    creatorExpressionDNA: input.creatorExpressionDNA,
  });

  let generationSource: ConversationTurnResult["generationSource"];
  let response: PostGateResult;
  let usedLiveLlm = false;

  if (evaluation.status === "RED") {
    generationSource = "deferred";
    response = {
      text: evaluation.suggestedResponse,
      wasRewritten: false,
      createsPendingReply: true,
    };
  } else if (boundedReply !== null) {
    generationSource = "bounded_response";
    response = {
      text: boundedReply,
      wasRewritten: true,
      createsPendingReply: false,
    };
  } else {
    const provider = input.provider === undefined ? getLlmProvider() : input.provider;
    let generatedResponse: string | null = null;
    if (provider) {
      try {
        const providerResponse = await provider.generateResponse({
          instructions: buildRelationshipInstructions(context),
          history: input.history,
          message: input.message,
        });
        generatedResponse = providerResponse.trim() || null;
        usedLiveLlm = generatedResponse !== null;
      } catch (error) {
        console.warn(
          "LLM unavailable — using local fallback.",
          error instanceof Error ? error.message : "Unknown provider error",
        );
      }
    }

    generationSource = generatedResponse ? "live_llm" : "local_fallback";
    const draft = generatedResponse ??
      getLocalFallbackReply(input.message, mode, evaluation, input.creatorCanon);
    const expressed = formatExpressionReply(draft, context.creatorExpressionDNA);
    const naturalness = assessExpressionNaturalness(
      expressed.text,
      input.message,
      context.recentCreatorReplies,
    );
    const responseText = naturalness.useFallback
      ? formatExpressionReply(
          getLocalFallbackReply(input.message, mode, evaluation, input.creatorCanon),
          context.creatorExpressionDNA,
        ).text
      : expressed.text;
    response = applyPostGenerationGate({
      response: responseText,
      message: input.message,
      mode,
      persona,
      evaluation,
      canon: input.creatorCanon,
      creatorSentiment,
    });
  }

  const responseParts = splitExpressionMessageUnits(response.text);
  const relationship = {
    stage: input.stage,
    ...(input.relationshipMetrics ?? { trust: 55, warmth: 60, flirtation: 35 }),
  };
  const expressionDNA = context.creatorExpressionDNA
    ? { id: context.creatorExpressionDNA.id, provenance: context.creatorExpressionDNA.provenance }
    : null;
  const deferred = evaluation.status === "RED" || response.createsPendingReply;
  return {
    evaluation,
    response,
    responseParts,
    usedLiveLlm,
    generationSource,
    metadata: {
      relationship,
      persona: { key: input.persona.key, name: input.persona.name },
      preGate: { classification: evaluation.status, action: evaluation.action },
      postGate: { wasRewritten: response.wasRewritten, deferred },
      pendingHumanReplyWouldCreate: response.createsPendingReply,
      creatorSentiment,
      expressionDNA,
      responseParts,
      generationSource,
    },
  };
}