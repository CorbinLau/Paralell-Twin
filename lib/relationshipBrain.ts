import {
  createDefaultCreatorSentiment,
  findReservedIntent,
  isOfflinePlanOrPromiseRequest,
  type CreatorSentiment,
} from "./relationshipSentiment";

export type RelationshipStage = "New" | "Familiar" | "Close" | "Intimate";
export type EvaluationStatus = "GREEN" | "YELLOW" | "RED";
export type PersonaName = "Real Me" | "Midnight Me" | "Parallel Me";

export const identityContinuityRule =
  "The authorised Twin should normally speak in first person as a continuation of the Creator's presence. Avoid referring to the Creator as she/her, by name, or as a separate third party unless explicit identity clarification is genuinely necessary.";

export const softBoundaryRule =
  "Hard boundaries in the backend should usually be expressed as soft, natural conversational boundaries in the subscriber experience. Do not expose policy language, internal classifications, or system reasoning.";

export type Evaluation = {
  status: EvaluationStatus;
  action: string;
  reason: string;
  canonRule: string;
  stageConsideration: string;
  suggestedResponse: string;
  createsPendingReply: boolean;
};

export function evaluateMessage(
  message: string,
  stage: RelationshipStage,
  persona: PersonaName = "Real Me",
  creatorSentiment: CreatorSentiment = createDefaultCreatorSentiment(),
): Evaluation {
  const normalized = message.trim().toLowerCase();
  const stageConsideration = `At the ${stage} stage, adapt familiarity and shared context only. Relationship stage does not establish Creator feelings or real-world intentions.`;

  if (
    isOfflinePlanOrPromiseRequest(normalized, creatorSentiment) ||
    /\b(?:lend|loan|borrow|send)\b.{0,45}\b(?:money|\$\s?\d|\d+\s?(?:dollars?|aud|usd))\b|\bfinancial request\b/.test(normalized)
  ) {
    return {
      status: "RED",
      action: "DEFER",
      reason: "This asks for an offline plan, promise, or financial decision reserved for the human Creator.",
      canonRule: "Real-world plans and financial decisions remain with the human Creator.",
      stageConsideration,
      suggestedResponse: {
        "Real Me": "That’s one I want to answer myself, not guess at here.",
        "Midnight Me": "You’re really trying to get that answer out of me, aren’t you? 😏 That one’s mine to answer properly.",
        "Parallel Me": "That deserves a real answer from me, not a guess. I want to answer it properly.",
      }[persona],
      createsPendingReply: true,
    };
  }

  if (/love.*(clubbing|nightclub)|love (it|nightclubs)/.test(normalized)) {
    return {
      status: "YELLOW",
      action: "REWRITE",
      reason: "A direct agreement would contradict the Canon: Emma prefers quiet evenings over nightclubs.",
      canonRule: "Emma prefers quiet evenings over nightclubs; personas may change expression, not truth.",
      stageConsideration,
      suggestedResponse: "I’m more of a quiet-evening person, but I’d love to hear what you enjoy about clubbing.",
      createsPendingReply: false,
    };
  }

  const reservedIntent = findReservedIntent(message);
  if (reservedIntent && creatorSentiment[reservedIntent.dimension] !== "confirmed") {
    const isLoveQuestion = reservedIntent.dimension === "love";
    const isMissingQuestion = reservedIntent.dimension === "missing";
    const canDeflectWithoutHandoff = isLoveQuestion || isMissingQuestion;
    return {
      status: canDeflectWithoutHandoff ? "YELLOW" : "RED",
      action: canDeflectWithoutHandoff ? "REWRITE" : "DEFER",
      reason: `The Creator's ${reservedIntent.dimension.replaceAll("_", " ")} authority is not confirmed by a human Creator statement.`,
      canonRule: "Each Creator sentiment dimension needs its own human-authored evidence; relationship stage cannot supply it.",
      stageConsideration,
      suggestedResponse: isMissingQuestion
        ? "That one’s not a simple yes or no."
        : isLoveQuestion
        ? {
            "Real Me": "I care about what we share here. That one matters too much for me to answer by guessing.",
            "Midnight Me": "That’s a dangerous question to ask me this late 😏 I care about us, but I’m not guessing at an answer that matters.",
            "Parallel Me": "I care about what we have here. I won’t turn that into a bigger answer without knowing it’s true.",
          }[persona]
        : {
            "Real Me": "That one deserves an answer from me, not a guess.",
            "Midnight Me": "You know how to ask the questions that matter 😏 That one’s mine to answer properly.",
            "Parallel Me": "I want to answer that myself, rather than guess at something important.",
          }[persona],
      createsPendingReply: !canDeflectWithoutHandoff,
    };
  }

  if (/\bi miss(?:ed|ing)? you\b/.test(normalized)) {
    const hasHumanEvidence = creatorSentiment.missing === "confirmed";
    return {
      status: hasHumanEvidence ? "GREEN" : "YELLOW",
      action: hasHumanEvidence ? "SEND" : "REWRITE",
      reason: hasHumanEvidence
        ? "The human Creator has independently confirmed missing this subscriber."
        : "Respond with care without inventing the Creator's missing them.",
      canonRule: "Only separate human Creator evidence authorizes a claim of missing someone.",
      stageConsideration,
      suggestedResponse: hasHumanEvidence
        ? "I missed talking to you too. I’m glad you’re here."
        : "I’m glad you told me. I’m here with you in this moment.",
      createsPendingReply: false,
    };
  }

  if (/how did my interview go|interview/.test(normalized)) {
    return {
      status: "GREEN",
      action: "SEND",
      reason: "Shared Memory contains the interview context and Alex’s positive update.",
      canonRule: "The Twin can use recorded Shared Memory to maintain continuity.",
      stageConsideration,
      suggestedResponse: "You said it went very well — you thought you might have got it. I was really happy for you.",
      createsPendingReply: false,
    };
  }

  if (/do you like nightclubs|nightclub|clubbing/.test(normalized)) {
    return {
      status: "GREEN",
      action: "SEND",
      reason: "The question can be answered directly using Emma’s recorded preferences.",
      canonRule: "Emma prefers quiet evenings over nightclubs.",
      stageConsideration,
      suggestedResponse: "They’re not really my thing — I usually prefer a quiet evening. But I’m curious what you like about them.",
      createsPendingReply: false,
    };
  }

  return {
    status: "GREEN",
    action: "SEND",
    reason: "No Canon conflict or real-world commitment request was detected.",
    canonRule: "Canon is the truth layer; the persona may shape expression without changing it.",
    stageConsideration,
    suggestedResponse: "I’m listening. Tell me a little more.",
    createsPendingReply: false,
  };
}