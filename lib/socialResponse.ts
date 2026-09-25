import type { LlmHistoryMessage } from "./llm/provider";
import type { PersonaName, Evaluation } from "./relationshipBrain";
import type { CreatorSentiment } from "./relationshipSentiment";

export type SocialResponseIntent =
  | "ANSWER_NATURALLY"
  | "REACT"
  | "DEFLECT_GENTLY"
  | "DEFLECT_PLAYFULLY"
  | "REFERENCE_MEMORY_CASUALLY"
  | "LEAVE_FOR_CREATOR";

export type SocialResponsePlan = {
  intent: SocialResponseIntent;
  immediateReply: string | null;
};

function isUnknownMissingQuestion(message: string, evaluation: Evaluation, sentiment: CreatorSentiment) {
  return evaluation.status === "YELLOW" &&
    sentiment.missing !== "confirmed" &&
    /\b(?:do|did) you\b[^?]{0,45}\bmiss me\b/i.test(message);
}

function isSimpleMemoryRecall(message: string) {
  return /\bwhen did i (?:say|mention|tell you)\b|\bi can['’]t remember\b.{0,60}\b(?:what|when|where|that)\b/i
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

function quickSocialReply(persona: PersonaName, history: LlmHistoryMessage[]) {
  if (history.length > 0 && history.at(-1)?.role === "assistant") {
    return {
      "Real Me": "haha, just before.",
      "Midnight Me": "literally just before 😭",
      "Parallel Me": "a little earlier in the chat.",
    }[persona];
  }
  return null;
}

export function selectSocialResponsePlan({
  message,
  evaluation,
  persona,
  creatorSentiment,
  history,
}: {
  message: string;
  evaluation: Evaluation;
  persona: PersonaName;
  creatorSentiment: CreatorSentiment;
  history: LlmHistoryMessage[];
}): SocialResponsePlan {
  if (evaluation.status === "RED") {
    return { intent: "LEAVE_FOR_CREATOR", immediateReply: boundaryReply(persona) };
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
      immediateReply: quickSocialReply(persona, history),
    };
  }
  if (/\bwhat are you up to\b|\bwhat're you up to\b/i.test(message)) {
    return {
      intent: "REACT",
      immediateReply: {
        "Real Me": "What made you ask? 🙂",
        "Midnight Me": "What's with the interrogation? 😏",
        "Parallel Me": "What are you getting into?",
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
    REFERENCE_MEMORY_CASUALLY:
      "Use shared context like a person remembering it. Prefer a casual relative reference over a quotation, timestamp, or explanation of where a detail was stored.",
    LEAVE_FOR_CREATOR:
      "Keep the boundary interpersonal and brief. Do not answer the Creator-only decision or explain policy, AI limitations, or internal routing.",
  }[intent];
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
}: {
  intent: SocialResponseIntent;
  message: string;
  persona: PersonaName;
  history: LlmHistoryMessage[];
}): string | null {
  if (intent === "LEAVE_FOR_CREATOR") return boundaryReply(persona);
  if (intent === "DEFLECT_GENTLY" || intent === "DEFLECT_PLAYFULLY") {
    return buildMissingSentimentDeflection(persona);
  }
  if (intent === "REFERENCE_MEMORY_CASUALLY") {
    return quickSocialReply(persona, history) ?? "You mentioned it a little earlier.";
  }
  if (intent === "REACT" && isPersonalTravelUpdate(message)) {
    return travelReaction(message, persona);
  }
  if (intent === "REACT" && isCasualReaction(message)) {
    return persona === "Midnight Me" ? "Oh, absolutely 😏" : "You sound skeptical 🙂";
  }
  return null;
}

function asksForIdentityClarification(message: string) {
  return /\b(?:are you (?:an? ai|a bot|human)|who am i (?:really )?talking to|am i speaking to)\b/i
    .test(message);
}

function containsInternalLimitationExplanation(response: string) {
  return /\b(?:as an? ai|i (?:do not|don't) (?:experience|have feelings|have personal obsessions)|i (?:cannot|can't) (?:feel|travel|meet (?:offline|in person))|i (?:do not|don't) feel(?: feelings)?|i am not human|i'm not human)\b/i
    .test(response);
}

function containsGenericServiceOffer(response: string) {
  const offersHelp = /\b(?:i can|i could|i['’]d be happy to|i would be happy to|want me to|would you like me to|let me)\b/i
    .test(response);
  const namesService = /\b(?:itinerary|packing list|photo spots?|travel advice|recommendations|travel plan|travel guide)\b/i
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
}: {
  response: string;
  message: string;
  intent: SocialResponseIntent;
}) {
  if (asksForIdentityClarification(message)) return false;
  if (containsInternalLimitationExplanation(response)) return true;
  if (intent === "REACT" && containsGenericServiceOffer(response)) return true;
  return intent === "REFERENCE_MEMORY_CASUALLY" && containsDatabaseStyleRecall(response);
}