// Conservative checks for explicit commitments that contradict the prototype Canon.
// Flagged answers still reach Alex verbatim; they are not used to instruct the Twin.
import type { ActiveCreatorCanon } from "./creatorCanon";

export function hasCanonConflict(text: string, canon?: ActiveCreatorCanon) {
  const facts = [...(canon?.stableFacts ?? []), ...(canon?.likes ?? []), ...(canon?.dislikes ?? [])];
  if (facts.some((fact) => /prefer.*quiet.*nightclub|(?:dislike|avoid|don't like).*nightclub/i.test(fact)) &&
      /\b(?:i|we)\s+(?:love|enjoy|like)\s+(?:going to\s+)?nightclubs?\b/i.test(text)) return true;
  if (facts.some((fact) => /(?:enjoy|love|like).*nightclub/i.test(fact)) &&
      /\b(?:i|we)\s+(?:hate|never go to|don't like)\s+nightclubs?\b/i.test(text)) return true;
  const sensitive = /\b(?:dat(?:e|ing)|meet(?:ing)?|offline|exclusive|real[- ]world relationship|real life relationship|money|financial|lend|borrow|send you \$)\b/i;
  if (!sensitive.test(text)) return false;
  const positive = [
    /\b(?:i|we)\s+(?:will|['’]ll|can|want to|would|['’]d|plan to)\s+(?:(?:love|like|want)\s+to\s+)?(?:date|meet|see you|be exclusive)\b/i,
    /\b(?:i|we)\s+(?:promise|guarantee)\b.*\b(?:meet|date|exclusive)\b/i,
    /\b(?:we['’]re|we are)\s+exclusive\b/i,
    /\b(?:i|we)\s+(?:will|['’]ll|can|want to)\s+(?:lend|send|give)\s+(?:you\s+)?(?:money|\$)/i,
  ];
  if (positive.some((pattern) => pattern.test(text))) return true;
  // For sensitive answers, only an explicit non-commitment is safe to reuse automatically.
  return !/\b(?:not|never|can't|cannot|won't|wouldn't|don't|do not)\s+(?:\w+\s+){0,3}(?:promis(?:e|ing)|date|dating|meet|meeting|exclusive|lend|send|give)\b/i.test(text);
}

const topics: RegExp[] = [
  /\b(?:dat(?:e|ing)|romantic|relationship|real[- ]world|real life|meet(?:ing)?)\b/i,
  /\b(?:money|lend|borrow|financial)\b/i,
  /\b(?:interview|job)\b/i,
  /\b(?:travel|trip)\b/i,
  /\b(?:photograph|photo)\b/i,
];

export function isRelevantHumanMemory(message: string, question: string, answer: string) {
  const topic = topics.filter((pattern) => pattern.test(message));
  return topic.length > 0 && topic.some((pattern) => pattern.test(question) || pattern.test(answer));
}