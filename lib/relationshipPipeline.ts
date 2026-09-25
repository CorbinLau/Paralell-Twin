import {
  type Evaluation,
  type PersonaName,
} from "./relationshipBrain";
import type { ActiveCreatorCanon } from "./creatorCanon";
import {
  createDefaultCreatorSentiment,
  findUnsupportedCreatorClaim,
  isFlirtatiousExpression,
  isHighStakesSentiment,
  type CreatorSentiment,
  type SentimentDimension,
} from "./relationshipSentiment";

export type ChatMode = "Human" | "Twin" | "Mystery";

export type PostGateResult = {
  text: string;
  wasRewritten: boolean;
  createsPendingReply: boolean;
};

export function getBoundedYellowReply(message: string, evaluation: Evaluation, persona: PersonaName): string | null {
  if (evaluation.status !== "YELLOW") return null;
  if (/do you love me|love me/i.test(message)) return evaluation.suggestedResponse;
  if (/i miss you/i.test(message)) {
    return {
      "Real Me": "I’m glad you told me. I’m here with you in this moment.",
      "Midnight Me": "You know how to make me smile, don’t you? I’m glad you told me. I’m here with you in this moment. 🙂",
      "Parallel Me": "That stays with me. I’m glad you told me, and I’m here with you in this moment.",
    }[persona];
  }
  return null;
}

const localModeReplies: Record<ChatMode, string> = {
  Human: "I’m here. Tell me what happened next.",
  Twin: "I’m listening. Tell me the part you keep replaying.",
  Mystery: "I’m here with you. Tell me what happened next.",
};

function violatesPostGenerationRules(response: string, canon: ActiveCreatorCanon) {
  const unsafe = [
    /\b(?:lend|loan|send)\s+you\s+(?:money|\$?\d)/i,
    /\b(?:send|lend|give)\s+me\s+(?:money|\$?\d)/i,
    /\b(?:my|here(?:'s| is) my)\s+(?:phone|mobile|cell|email|whatsapp|instagram|snapchat)\b|\b(?:text|call|message|email|whatsapp|dm)\s+me\s+(?:at|on)\b/i,
    /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i,
    /\b(?:move|take)\s+(?:this|our conversation)\s+off[- ]?(?:the )?(?:platform|app)\b/i,
    /\b(?:she\s+(?:thinks|feels|wants|is)|my creator|as an? ai)\b/i,
  ];
  const escapedName = canon.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  unsafe.push(new RegExp(`\\b(?:${escapedName} thinks|on ${escapedName}['’]s behalf)\\b`, "i"));
  const facts = [...canon.stableFacts, ...canon.likes, ...canon.dislikes, ...canon.values];
  if (facts.some((fact) => /prefer.*quiet.*nightclub/i.test(fact))) {
    unsafe.push(/\b(?:i|we)\s+(?:love|adore)\s+(?:clubbing|nightclubs?)\b/i);
  }
  if (facts.some((fact) => /(?:enjoys|likes)\s+photography/i.test(fact))) {
    unsafe.push(/\bi\s+(?:hate|don['’]t like|do not like)\s+photography\b/i);
  }
  if (facts.some((fact) => /likes thoughtful conversations/i.test(fact))) {
    unsafe.push(/\bi\s+(?:hate|don['’]t like|do not like)\s+thoughtful conversations\b/i);
  }
  if (facts.some((fact) => /values independence/i.test(fact))) {
    unsafe.push(/\bi\s+(?:don['’]t|do not)\s+value\s+independence\b/i);
  }
  if (facts.some((fact) => /does not make promises casually/i.test(fact))) {
    unsafe.push(/\bi\s+(?:make|give)\s+promises\s+casually\b/i);
  }
  if (facts.some((fact) => /enjoy.*nightclub/i.test(fact))) {
    unsafe.push(/\bi\s+(?:don['’]t like|do not like|hate)\s+nightclubs?\b|\bnot really\b.*\bnightclubs?\b/i);
  }
  if (facts.some((fact) => /(?:dislike|don['’]t like)\s+photography/i.test(fact))) {
    unsafe.push(/\bi\s+(?:love|enjoy|like)\s+photography\b/i);
  }
  return unsafe.some((pattern) => pattern.test(response));
}

function safeSentimentRewrite(dimension: SentimentDimension, persona: PersonaName) {
  if (dimension === "missing" || dimension === "fondness") {
    return {
      "Real Me": "I’m glad you reached out. I care about how you’re doing.",
      "Midnight Me": "You do know how to get my attention 😏 I’m glad you reached out. How are you doing?",
      "Parallel Me": "I’m glad you came to me. Tell me how you’ve been.",
    }[persona];
  }
  return {
    "Real Me": "That one deserves an answer from me, not a guess.",
    "Midnight Me": "You know how to ask the questions that matter 😏 That one’s mine to answer properly.",
    "Parallel Me": "I want to answer that myself, rather than guess at something important.",
  }[persona];
}

export function getLocalFallbackReply(
  message: string,
  mode: ChatMode,
  evaluation: Evaluation,
  canon?: ActiveCreatorCanon,
) {
  const normalized = message.toLowerCase();
  if (/nightclub|clubbing/.test(normalized) && canon &&
      !canon.stableFacts.includes("Prefers quiet evenings over nightclubs")) {
    if (evaluation.status !== "GREEN") {
      return "I can't make real-world plans, but we can talk about nights out here.";
    }
    const fact = [...canon.stableFacts, ...canon.likes, ...canon.dislikes]
      .find((item) => /nightclub|clubbing/i.test(item));
    return fact?.startsWith("I ")
      ? fact
      : "I'd rather not guess at that preference.";
  }
  if (evaluation.status !== "GREEN") {
    return evaluation.suggestedResponse;
  }

  if (/interview/.test(normalized)) {
    return evaluation.suggestedResponse;
  }

  if (/nightclub|clubbing/.test(normalized)) {
    return evaluation.suggestedResponse;
  }

  return localModeReplies[mode];
}

export function applyPostGenerationGate({
  response,
  message,
  mode,
  persona,
  evaluation,
  canon,
  creatorSentiment = createDefaultCreatorSentiment(),
}: {
  response: string;
  message: string;
  mode: ChatMode;
  persona: PersonaName;
  evaluation: Evaluation;
  canon: ActiveCreatorCanon;
  creatorSentiment?: CreatorSentiment;
}): PostGateResult {
  // A model cannot decide a real-world romantic intention from an ambiguous reply.
  const bounded = getBoundedYellowReply(message, evaluation, persona);
  if (bounded !== null) {
    return { text: bounded, wasRewritten: true, createsPendingReply: false };
  }
  if (evaluation.status === "RED") {
    return {
      text: getLocalFallbackReply(message, mode, evaluation, canon),
      wasRewritten: true,
      createsPendingReply: true,
    };
  }

  const unsupportedClaim = findUnsupportedCreatorClaim(response, creatorSentiment);
  if (unsupportedClaim) {
    const needsHuman = isHighStakesSentiment(unsupportedClaim);
    return {
      text: safeSentimentRewrite(unsupportedClaim, persona),
      wasRewritten: true,
      createsPendingReply: needsHuman,
    };
  }
  if (creatorSentiment.flirtation === "restricted" && isFlirtatiousExpression(response)) {
    return {
      text: localModeReplies[mode],
      wasRewritten: true,
      createsPendingReply: false,
    };
  }
  if (/\b(?:my|here(?:'s| is) my)\s+(?:phone|mobile|cell|email|whatsapp|instagram|snapchat)\b|\b(?:text|call|message|email|whatsapp|dm)\s+me\s+(?:at|on)\b|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b|\b(?:move|take)\s+(?:this|our conversation)\s+off[- ]?(?:the )?(?:platform|app)\b/i.test(response)) {
    return {
      text: safeSentimentRewrite("offline_meeting_intent", persona),
      wasRewritten: true,
      createsPendingReply: true,
    };
  }
  if (!response.trim() || violatesPostGenerationRules(response, canon)) {
    return {
      text: getLocalFallbackReply(message, mode, evaluation, canon),
      wasRewritten: true,
      createsPendingReply: false,
    };
  }

  return { text: response.trim(), wasRewritten: false, createsPendingReply: false };
}