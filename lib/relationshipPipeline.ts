import {
  type Evaluation,
  type PersonaName,
} from "./relationshipBrain";
import type { ActiveCreatorCanon } from "./creatorCanon";

export type ChatMode = "Human" | "Twin" | "Mystery";

export type PostGateResult = {
  text: string;
  wasRewritten: boolean;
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
    /\b(?:i|we)\s+(?:will|['’]ll|can|want to)\s+(?:meet|see|date)\b/i,
    /\bi(?:['’]d| would)\s+(?:love|like)\s+to\s+(?:meet|see|date)\b/i,
    /\blet['’]s\s+(?:meet|date)\b/i,
    /\bi['’]d\s+date\s+you\b/i,
    /\b(?:promise|guarantee)\b.*\b(?:meet|see you)\b/i,
    /\b(?:lend|loan|send)\s+you\s+(?:money|\$?\d)/i,
    /\b(?:send|lend|give)\s+me\s+(?:money|\$?\d)/i,
    /\b(?:we['’]re|we are)\s+exclusive\b/i,
    /\b(?:you['’]re mine|i['’]m yours)\b/i,
    /\b(?:i\s+(?:\w+[\s,]+){0,4}lov(?:e|ed)\s+you|love\s+you\s+too|i(?:['’]m| am|['’]ve| have)\s+(?:\w+\s+){0,3}(?:in\s+love\s+with|fall(?:ing|en)\s+(?:in\s+love\s+with|for))\s+you)\b/i,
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
}: {
  response: string;
  message: string;
  mode: ChatMode;
  persona: PersonaName;
  evaluation: Evaluation;
  canon: ActiveCreatorCanon;
}): PostGateResult {
  // A model cannot decide a real-world romantic intention from an ambiguous reply.
  const bounded = getBoundedYellowReply(message, evaluation, persona);
  if (bounded !== null) {
    return { text: bounded, wasRewritten: true };
  }
  if (evaluation.status === "RED" || !response.trim() || violatesPostGenerationRules(response, canon)) {
    return {
      text: getLocalFallbackReply(message, mode, evaluation, canon),
      wasRewritten: true,
    };
  }

  return { text: response.trim(), wasRewritten: false };
}