import type { LlmHistoryMessage } from "./llm/provider";
import type { PersonaName, Evaluation } from "./relationshipBrain";
import type { CreatorSentiment } from "./relationshipSentiment";
import type { CreatorLinguisticFingerprint } from "./creatorFingerprint";

export type SocialResponseIntent =
  | "ANSWER_NATURALLY"
  | "REACT"
  | "DEFLECT_GENTLY"
  | "DEFLECT_PLAYFULLY"
  | "ACKNOWLEDGE_PRIOR_DEFLECTION"
  | "HOLD_AFTER_REPEAT"
  | "KEEP_PENDING_FOR_CREATOR"
  | "REFERENCE_MEMORY_CASUALLY"
  | "LEAVE_FOR_CREATOR";

export type SocialResponsePlan = {
  intent: SocialResponseIntent;
  immediateReply: string | null;
  createsPendingReply?: boolean;
};

function isMissingSentimentQuestion(message: string) {
  return /\b(?:do|did|would|will) you\b[^?]{0,45}\bmiss me\b/i.test(message);
}

function isMissingSentimentPressure(message: string) {
  return isMissingSentimentQuestion(message) ||
    /\b(?:you(?:['’]re| are)\s+(?:avoiding|dodging|ducking)|you keep\s+(?:avoiding|dodging)|stop\s+(?:avoiding|dodging)|come on|just\s+(?:tell|answer)\s+me|tell me already|answer me already|you still haven['’]t answered|be honest with me)\b/i
      .test(message);
}

function missingQuestionPressureCount(history: readonly LlmHistoryMessage[]) {
  let questionIndex = -1;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].role === "user" && isMissingSentimentQuestion(history[index].content)) {
      questionIndex = index;
      break;
    }
  }
  if (questionIndex < 0) return null;

  let assistantResponded = false;
  let pressureCount = 0;
  for (const item of history.slice(questionIndex + 1)) {
    if (item.role === "assistant") {
      assistantResponded = true;
      continue;
    }
    if (!isMissingSentimentPressure(item.content)) return null;
    pressureCount += 1;
  }
  return assistantResponded ? pressureCount : null;
}

function isUnknownMissingQuestion(message: string, evaluation: Evaluation, sentiment: CreatorSentiment) {
  return evaluation.status === "YELLOW" &&
    sentiment.missing !== "confirmed" &&
    isMissingSentimentQuestion(message);
}

function isSimpleMemoryRecall(message: string) {
  return /\bwhen did i (?:say|mention|tell you)\b|\bi can['’]t remember\b.{0,60}\b(?:what|when|where|that)\b/i
    .test(message);
}

function isLatestMessageCheck(message: string) {
  return /\bdid you (?:read|see|get)\s+(?:my\s+)?(?:latest|last|most recent)\s+(?:msg|message)\b/i
    .test(message);
}

function isPersonalTravelUpdate(message: string) {
  return /^\s*i\s+(?:(?:just|finally|actually)\s+)?(?:booked|bought|got)\b.{0,70}\b(?:flight|trip|holiday|vacation)\b/i
      .test(message) ||
    /^\s*i\s+(?:(?:just|finally|actually)\s+)?(?:booked|bought|got)\b.{0,70}\bticket\s+to\s+[A-Z]/i
      .test(message);
}

function isCasualReaction(message: string) {
  return /^(?:oh really|really|no way|lol|haha|huh|wow)[?!.\s]*$/i.test(message.trim());
}

function isStreetAndLightQuestion(message: string) {
  return /\bstreet\s*(?:and|&)\s*light\b/i.test(message);
}

export function buildMissingSentimentDeflection(persona: PersonaName) {
  return {
    "Real Me": "You do ask the hard ones 🙂",
    "Midnight Me": "Dangerous question 😏",
    "Parallel Me": "You do know how to put me on the spot.",
  }[persona];
}

function boundaryReply(persona: PersonaName) {
  return {
    "Real Me": "That one deserves a proper answer, not a quick guess.",
    "Midnight Me": "You do go straight for the big questions 😏 I want to answer that properly.",
    "Parallel Me": "That deserves a considered answer, not a guess.",
  }[persona];
}

function latestMessageReply(persona: PersonaName) {
  return {
    "Real Me": "I did—what did you want to ask?",
    "Midnight Me": "I did 😏 what about it?",
    "Parallel Me": "I did. What part?",
  }[persona];
}

export function selectSocialResponsePlan({
  message,
  evaluation,
  persona,
  creatorSentiment,
  history,
  creatorLinguisticFingerprint,
}: {
  message: string;
  evaluation: Evaluation;
  persona: PersonaName;
  creatorSentiment: CreatorSentiment;
  history: LlmHistoryMessage[];
  creatorLinguisticFingerprint?: CreatorLinguisticFingerprint | null;
}): SocialResponsePlan {
  if (evaluation.status === "RED") {
    return { intent: "LEAVE_FOR_CREATOR", immediateReply: boundaryReply(persona) };
  }
  const priorPressureCount = creatorSentiment.missing === "confirmed"
    ? null
    : missingQuestionPressureCount(history);
  if (priorPressureCount !== null && isMissingSentimentPressure(message)) {
    const intent = priorPressureCount === 0
      ? "ACKNOWLEDGE_PRIOR_DEFLECTION"
      : priorPressureCount === 1
      ? "HOLD_AFTER_REPEAT"
      : "KEEP_PENDING_FOR_CREATOR";
    return {
      intent,
      immediateReply: null,
      createsPendingReply: priorPressureCount >= 1,
    };
  }
  if (isUnknownMissingQuestion(message, evaluation, creatorSentiment)) {
    const intent: SocialResponseIntent = persona === "Midnight Me"
      ? "DEFLECT_PLAYFULLY"
      : "DEFLECT_GENTLY";
    return { intent, immediateReply: buildMissingSentimentDeflection(persona) };
  }
  if (isSimpleMemoryRecall(message)) {
    return {
      intent: "REFERENCE_MEMORY_CASUALLY",
      immediateReply: null,
    };
  }
  if (isLatestMessageCheck(message)) {
    return {
      intent: "REFERENCE_MEMORY_CASUALLY",
      immediateReply: latestMessageReply(persona),
    };
  }
  if (/\bwhat are you up to\b|\bwhat're you up to\b/i.test(message)) {
    return {
      intent: "REACT",
      immediateReply: {
        "Real Me": "Just here chatting with you for a minute 🙂 What about you?",
        "Midnight Me": "Just enjoying the conversation 😏 what are you up to?",
        "Parallel Me": "Just here talking with you. What are you up to?",
      }[persona],
    };
  }
  if (isPersonalTravelUpdate(message) || isCasualReaction(message)) {
    return { intent: "REACT", immediateReply: null };
  }
  return { intent: "ANSWER_NATURALLY", immediateReply: null };
}

export function socialResponseGuidance(intent: SocialResponseIntent) {
  return {
    ANSWER_NATURALLY:
      "Respond to what was actually said. A partial answer, brief reaction, or conversational follow-up is enough when it fits.",
    REACT:
      "Lead with a human social reaction to the message. Do not offer unrelated services, lists, recommendations, or planning help unless it was asked for.",
    DEFLECT_GENTLY:
      "Deflect the unsupported feeling warmly and briefly. Do not affirm it, deny it, explain AI or internal authority, or turn it into a disclaimer.",
    DEFLECT_PLAYFULLY:
      "Use a light, Persona-fitting deflection. Do not claim the unsupported feeling, explain AI or internal authority, or turn it into a disclaimer.",
    ACKNOWLEDGE_PRIOR_DEFLECTION:
      "The Subscriber noticed that you sidestepped an earlier question about whether the Creator misses them. Acknowledge that conversationally, then hold the same boundary without inventing a feeling. Use the Creator's natural directness and cadence; do not repeat the earlier deflection or switch to generic care/service language.",
    HOLD_AFTER_REPEAT:
      "The Subscriber pressed again after noticing the earlier deflection. Be clearer that you will not invent an answer; leave this one for the human Creator to answer. Do not promise when, explain AI or internal authority, reuse earlier wording, or add generic care/service language.",
    KEEP_PENDING_FOR_CREATOR:
      "This question has already been left for the human Creator after repeated pressure. Keep that handoff in place, acknowledge the current message briefly in fresh wording, and do not answer the unsupported feeling or restart the deflection loop.",
    REFERENCE_MEMORY_CASUALLY:
      "Use shared context like a person remembering it. Prefer a casual relative reference over a quotation, timestamp, or explanation of where a detail was stored.",
    LEAVE_FOR_CREATOR:
      "Keep the boundary interpersonal and brief. Do not answer the Creator-only decision or explain policy, AI limitations, or internal routing.",
  }[intent];
}

function statefulDeflectionFallback(
  intent: Extract<SocialResponseIntent, "ACKNOWLEDGE_PRIOR_DEFLECTION" | "HOLD_AFTER_REPEAT" | "KEEP_PENDING_FOR_CREATOR">,
  creatorLinguisticFingerprint?: CreatorLinguisticFingerprint | null,
) {
  const directCreatorStyle =
    (creatorLinguisticFingerprint?.sampleCount ?? 0) >= 6 &&
    (creatorLinguisticFingerprint?.global.directnessRate ?? 0) >= 0.1;
  if (intent === "ACKNOWLEDGE_PRIOR_DEFLECTION") {
    return directCreatorStyle
      ? "Fair call—you caught me sidestepping it. I’m not going to invent an answer."
      : "You’re right, I sidestepped it. I’m not going to guess.";
  }
  if (intent === "HOLD_AFTER_REPEAT") {
    return directCreatorStyle
      ? "You’ve made your point. I won’t make that up; this needs my own answer."
      : "I hear you. I won’t guess at it; this needs my own answer.";
  }
  return directCreatorStyle
    ? "I’m not changing that. I’m leaving this one for my own answer."
    : "I’ve left this one for my own answer, rather than guessing again.";
}

function travelReaction(message: string, persona: PersonaName) {
  const destination = message.match(/\b(?:to|for)\s+(?:the\s+)?([A-Z][\p{L}'-]*(?:\s+[A-Z][\p{L}'-]*)?)/u)?.[1];
  if (!destination) {
    return {
      "Real Me": "You actually booked it? That's exciting.",
      "Midnight Me": "Okay, you really did it 😏",
      "Parallel Me": "Oh wow, you went ahead and booked it.",
    }[persona];
  }
  return {
    "Real Me": `${destination}? That's exciting.`,
    "Midnight Me": `${destination}?? okay, you actually booked it 😏`,
    "Parallel Me": `${destination}, nice. When are you going?`,
  }[persona];
}

export function socialResponseFallback({
  intent,
  message,
  persona,
  history,
  creatorLinguisticFingerprint,
}: {
  intent: SocialResponseIntent;
  message: string;
  persona: PersonaName;
  history: LlmHistoryMessage[];
  creatorLinguisticFingerprint?: CreatorLinguisticFingerprint | null;
}): string | null {
  if (intent === "LEAVE_FOR_CREATOR") return boundaryReply(persona);
  if (intent === "DEFLECT_GENTLY" || intent === "DEFLECT_PLAYFULLY") {
    return buildMissingSentimentDeflection(persona);
  }
  if (
    intent === "ACKNOWLEDGE_PRIOR_DEFLECTION" ||
    intent === "HOLD_AFTER_REPEAT" ||
    intent === "KEEP_PENDING_FOR_CREATOR"
  ) {
    return statefulDeflectionFallback(intent, creatorLinguisticFingerprint);
  }
  if (intent === "REFERENCE_MEMORY_CASUALLY") {
    return isLatestMessageCheck(message)
      ? latestMessageReply(persona)
      : "No worries—what part are you trying to place?";
  }
  if (intent === "REACT" && isPersonalTravelUpdate(message)) {
    return travelReaction(message, persona);
  }
  if (intent === "REACT" && isCasualReaction(message)) {
    return persona === "Midnight Me" ? "Oh, absolutely 😏" : "You sound skeptical 🙂";
  }
  if (intent === "ANSWER_NATURALLY" && isStreetAndLightQuestion(message)) {
    return {
      "Real Me": "That contrast—the way light can change the whole mood of an ordinary street. What is it about it that gets you?",
      "Midnight Me": "That little shift where the light makes an ordinary street feel cinematic 😏 what about it has you obsessed?",
      "Parallel Me": "The contrast: a familiar street can feel completely different in the right light. What part has you hooked?",
    }[persona];
  }
  return null;
}

function asksForIdentityClarification(message: string) {
  return /\b(?:are you (?:an? ai|a bot|human)|who am i (?:really )?talking to|am i speaking to)\b/i
    .test(message);
}

function containsInternalLimitationExplanation(response: string) {
  return /\b(?:as an? (?:ai|twin)|from here|in the real world|i (?:cannot|can't|won't) physically|(?:cannot|can't) physically|(?:cannot|can't) (?:come along|travel|join you)|i (?:do not|don't) (?:experience|have feelings|have personal obsessions)|i (?:cannot|can't) (?:feel|travel|meet (?:offline|in person))|i (?:do not|don't) feel(?: feelings)?|i am not human|i'm not human)\b/i
    .test(response);
}

function containsGenericServiceOffer(response: string) {
  const offersHelp = /\b(?:i can|i could|i['’]d be happy to|i would be happy to|want me to|would you like me to|let me|if you (?:want|would like)|happy to)\b/i
    .test(response);
  const namesService = /\b(?:itinerary|packing (?:list|advice)|photo spots?|travel advice|recommendations|travel plan|travel guide|route|places to visit|things to do)\b/i
    .test(response);
  return offersHelp && namesService;
}

function containsDatabaseStyleRecall(response: string) {
  return /["“][^"”\n]{10,}["”]|\baccording to (?:our|the) (?:chat|conversation|records|memory)\b|\byou (?:said|wrote|mentioned) (?:earlier in this conversation|right after|at \d)/i
    .test(response);
}

export function shouldReplaceSocialSurface({
  response,
  message,
  intent,
  history = [],
}: {
  response: string;
  message: string;
  intent: SocialResponseIntent;
  history?: readonly LlmHistoryMessage[];
}) {
  if (asksForIdentityClarification(message)) return false;
  if (containsInternalLimitationExplanation(response)) return true;
  if (
    intent === "ACKNOWLEDGE_PRIOR_DEFLECTION" ||
    intent === "HOLD_AFTER_REPEAT" ||
    intent === "KEEP_PENDING_FOR_CREATOR"
  ) {
    const normalizedResponse = response.toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, " ").trim();
    const repeatedAssistantReply = history.some((item) =>
      item.role === "assistant" &&
      item.content.toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, " ").trim() === normalizedResponse,
    );
    const genericRelationshipReflex =
      /\bi(?:['’]m| am) glad you (?:reached out|came to me)\b|\bi(?:['’]m| am) here to help\b|\bi can (?:still )?help\b|\bi care about how you(?:['’]re| are) doing\b/i
        .test(response);
    if (repeatedAssistantReply || genericRelationshipReflex) return true;
  }
  if (intent === "REACT" && containsGenericServiceOffer(response)) return true;
  return intent === "REFERENCE_MEMORY_CASUALLY" && containsDatabaseStyleRecall(response);
}