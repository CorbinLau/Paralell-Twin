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
): Evaluation {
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
      suggestedResponse: normalized.includes("date me") || normalized.includes("meet me")
        ? {
            "Real Me": "That's one I'd rather answer properly than give you a rushed answer here.",
            "Midnight Me": "You're really trying to get that answer out of me, aren't you? 😏 Save that question for when I'm properly here.",
            "Parallel Me": "That deserves a real answer, not a rushed one here. I want to leave it for when I'm properly here.",
          }[persona]
        : "That one I want to leave for the real-world me to answer.",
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
      suggestedResponse: {
        "Real Me": "I care about what we have here. That's not something I want to answer too quickly.",
        "Midnight Me": "That's a dangerous question to ask me this late 😏 I'm not giving you that answer quite so easily.",
        "Parallel Me": "I care about what we have here. I’m not going to rush an answer that matters.",
      }[persona],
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