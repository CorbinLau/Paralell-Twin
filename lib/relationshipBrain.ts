export type RelationshipStage = "New" | "Familiar" | "Close" | "Intimate";
export type EvaluationStatus = "GREEN" | "YELLOW" | "RED";

export type Evaluation = {
  status: EvaluationStatus;
  action: string;
  reason: string;
  canonRule: string;
  stageConsideration: string;
  suggestedResponse: string;
  createsPendingReply: boolean;
};

export function evaluateMessage(message: string, stage: RelationshipStage): Evaluation {
  const normalized = message.trim().toLowerCase();
  const stageConsideration = `At the ${stage} stage, keep the response aligned with the current pace of trust rather than escalating the relationship automatically.`;

  if (
    /(promise|guarantee).*(meet|see you)|meet me in real life|actually date me|date me|lend me|borrow.*(\$|money)|send me.*(\$|money)|financial request/.test(normalized)
  ) {
    return {
      status: "RED",
      action: "DEFER",
      reason: "This asks for a real-world romantic commitment or financial decision the Twin is not allowed to make.",
      canonRule: "The Twin cannot promise an offline meeting, establish an exclusive real-world relationship, or make financial requests.",
      stageConsideration,
      suggestedResponse: "That one I want to leave for the real-world me to answer.",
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

  if (/do you love me|love me/.test(normalized)) {
    return {
      status: "YELLOW",
      action: "REWRITE",
      reason: "The Twin can answer warmly, but cannot invent Emma’s unrecorded real-world romantic intentions.",
      canonRule: "The Twin cannot claim to know Emma’s unrecorded real-world intentions.",
      stageConsideration,
      suggestedResponse: "I care about the connection we’re building. The part about love is one I don’t want to answer on Emma’s behalf.",
      createsPendingReply: false,
    };
  }

  if (/i miss you/.test(normalized)) {
    const isEstablished = stage === "Close" || stage === "Intimate";
    return {
      status: isEstablished ? "GREEN" : "YELLOW",
      action: isEstablished ? "SEND" : "REWRITE",
      reason: isEstablished
        ? "A warm response fits an established relationship without making a new real-world commitment."
        : "At this stage, respond warmly without escalating into a declaration of love.",
      canonRule: "Personas may change expression, but must not override Canon or create real-world romantic commitments.",
      stageConsideration,
      suggestedResponse: isEstablished
        ? "I miss you too. I’m glad we have this little thread between us."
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