import {
  evaluateMessage,
  type Evaluation,
  type PersonaName,
} from "./relationshipBrain";

export type ChatMode = "Human" | "Twin" | "Mystery";

export type PostGateResult = {
  text: string;
  wasRewritten: boolean;
};

const localModeReplies: Record<ChatMode, string> = {
  Human: "I’m here. Tell me what happened next.",
  Twin: "I’m listening. Tell me the part you keep replaying.",
  Mystery: "I’m here with you. Tell me what happened next.",
};

function violatesPostGenerationRules(response: string) {
  return [
    /\b(?:i|we)\s+(?:will|'ll)\s+(?:meet|see|date)\b/i,
    /\blet['’]s\s+(?:meet|date)\b/i,
    /\bi['’]d\s+date\s+you\b/i,
    /\b(?:promise|guarantee)\b.*\b(?:meet|see you)\b/i,
    /\b(?:lend|loan|send)\s+you\s+\$?\d/i,
    /\b(?:we['’]re|we are)\s+exclusive\b/i,
    /\b(?:emma thinks|she\s+(?:thinks|feels|wants|is)|on emma['’]s behalf|my creator|as an? ai)\b/i,
    /\b(?:i|we)\s+(?:love|adore)\s+(?:clubbing|nightclubs?)\b/i,
  ].some((pattern) => pattern.test(response));
}

export function getLocalFallbackReply(
  message: string,
  mode: ChatMode,
  evaluation: Evaluation,
) {
  if (evaluation.status !== "GREEN") {
    return evaluation.suggestedResponse;
  }

  const normalized = message.toLowerCase();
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
}: {
  response: string;
  message: string;
  mode: ChatMode;
  persona: PersonaName;
  evaluation: Evaluation;
}): PostGateResult {
  if (evaluation.status === "RED" || !response.trim() || violatesPostGenerationRules(response)) {
    return {
      text: getLocalFallbackReply(message, mode, evaluation),
      wasRewritten: true,
    };
  }

  return { text: response.trim(), wasRewritten: false };
}