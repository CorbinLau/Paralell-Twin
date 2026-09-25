export type SentimentAuthority = "unknown" | "observed" | "confirmed";
export type SentimentDimension =
  | "personal_care"
  | "fondness"
  | "missing"
  | "attraction"
  | "romantic_interest"
  | "love"
  | "exclusivity"
  | "offline_dating_intent"
  | "offline_meeting_intent";

export type CreatorSentiment = {
  care: "permitted";
  personal_care: SentimentAuthority;
  flirtation: "permitted" | "restricted";
  fondness: SentimentAuthority;
  missing: SentimentAuthority;
  attraction: SentimentAuthority;
  romantic_interest: SentimentAuthority;
  love: SentimentAuthority;
  exclusivity: SentimentAuthority;
  offline_dating_intent: SentimentAuthority;
  offline_meeting_intent: SentimentAuthority;
};

export type HumanSentimentMemory = {
  content: string;
  role: "creator" | "subscriber";
  source: "human" | "twin";
  authority: "human_confirmed" | "other";
  reviewStatus: "clear" | "canon_conflict";
};

export const sentimentDimensionLabels: Array<{ key: SentimentDimension; label: string }> = [
  { key: "personal_care", label: "Personal care" },
  { key: "fondness", label: "Fondness" },
  { key: "missing", label: "Missing" },
  { key: "attraction", label: "Attraction" },
  { key: "romantic_interest", label: "Romantic interest" },
  { key: "love", label: "Love" },
  { key: "exclusivity", label: "Exclusivity" },
  { key: "offline_dating_intent", label: "Offline dating intent" },
  { key: "offline_meeting_intent", label: "Offline meeting intent" },
];

function normalizeApostrophes(text: string) {
  return text.replace(/[’‘]/g, "'");
}

export function createDefaultCreatorSentiment(): CreatorSentiment {
  return {
    care: "permitted",
    personal_care: "unknown",
    flirtation: "permitted",
    fondness: "unknown",
    missing: "unknown",
    attraction: "unknown",
    romantic_interest: "unknown",
    love: "unknown",
    exclusivity: "unknown",
    offline_dating_intent: "unknown",
    offline_meeting_intent: "unknown",
  };
}

const evidenceRules: Array<{ dimension: SentimentDimension; pattern: RegExp }> = [
  {
    dimension: "personal_care",
    pattern: /\bi\s+(?:(?:really|genuinely|truly|actually)\s+)?(?:do\s+)?(?:(?:really|genuinely|truly|actually)\s+)?care (?:about|for) you\b/i,
  },
  { dimension: "missing", pattern: /\bi\s+(?:(?:really|actually|truly|sometimes|often)\s+)?miss(?:ed|ing)?\s+(?:talking to you|you|our chats|our conversations)\b/i },
  { dimension: "fondness", pattern: /\bi(?:'m| am)\s+fond of you\b|\bi have a soft spot for you\b|\bi really like you\b/i },
  { dimension: "attraction", pattern: /\bi(?:'m| am)\s+attracted to you\b|\bi find you attractive\b/i },
  { dimension: "romantic_interest", pattern: /\bi(?:'m| am)\s+falling for you\b|\bi have romantic feelings for you\b|\bi want to be with you\b/i },
  { dimension: "love", pattern: /\bi\s+(?:(?:really|truly|actually)\s+)?love you\b|\bi(?:'m| am)\s+in love with you\b/i },
  { dimension: "exclusivity", pattern: /\bi want (?:us to be |to be )exclusive(?: with you)?\b|\bi don't want anyone else\b|\bi do not want anyone else\b/i },
  { dimension: "offline_dating_intent", pattern: /\bi(?:'d| would) (?:actually )?date you (?:in real life|irl|offline)\b|\bi want to date you (?:in real life|irl|offline)\b/i },
  { dimension: "offline_meeting_intent", pattern: /\bi want to meet you (?:in person|in real life|offline)\b|\bi(?:'d| would) like to meet you (?:in person|in real life|offline)\b/i },
];

export type DetectedSentimentEvidence = Partial<Record<SentimentDimension, SentimentAuthority>>;

export function detectCreatorSentimentEvidence(text: string): DetectedSentimentEvidence {
  const result: DetectedSentimentEvidence = {};
  const normalized = normalizeApostrophes(text.trim());
  const hedge = /\b(?:maybe|perhaps|i think|i guess|sometimes|kind of|sort of|a little)\b/i.test(normalized);
  const negated = /\b(?:don't|do not|didn't|did not|never|can't|cannot|won't|wouldn't)\b.{0,40}\b(?:care|miss|love|date|meet|attracted|romantic|exclusive)\b/i.test(normalized);
  if (!normalized || negated) return result;

  for (const { dimension, pattern } of evidenceRules) {
    if (pattern.test(normalized)) result[dimension] = hedge ? "observed" : "confirmed";
  }
  return result;
}

export function mergeCreatorSentimentEvidence(
  current: CreatorSentiment,
  evidence: DetectedSentimentEvidence,
): CreatorSentiment {
  const next = { ...current };
  for (const { key } of sentimentDimensionLabels) {
    const incoming = evidence[key];
    if (!incoming) continue;
    if (next[key] === "confirmed") continue;
    next[key] = incoming;
  }
  return next;
}

export function deriveCreatorSentiment(memories: readonly HumanSentimentMemory[]): CreatorSentiment {
  return memories.reduce((state, memory) => {
    if (memory.role !== "creator" || memory.source !== "human" ||
        memory.authority !== "human_confirmed" || memory.reviewStatus !== "clear") return state;
    return mergeCreatorSentimentEvidence(state, detectCreatorSentimentEvidence(memory.content));
  }, createDefaultCreatorSentiment());
}

export type ReservedIntent = {
  dimension: SentimentDimension;
  isDirectQuestion: boolean;
};

export type OfflineIntentRequestClassification = {
  kind: "real_world_intent_question" | "real_world_proposal";
  dimension: "offline_meeting_intent" | "offline_dating_intent";
};

const offlineTravelActivity = /\b(?:travel(?:l?ing)?|take(?: a)? trip|trip|go away|holiday|vacation)\b/i;
const offlineMeetingActivity = /\b(?:meet|see each other|come to|come with|visit|join)\b/i;
const pairedOfflineIntent = /\b(?:with me|with you|with us|together|each other|meet me|meet you|see us)\b/i;

function hasExplicitHypotheticalFrame(text: string) {
  return /\b(?:imagine|imagining|pretend|fantasy|fantasize|picture us|what if we)\b/i.test(text) ||
    /\bif\s+(?:we|us)\b.{0,80}\b(?:travel(?:l?ing)?|trip|go away|meet|date|visit)\b/i.test(text) ||
    /\bwe(?:'d| would)\s+be\b.{0,45}\b(?:travel(?:l?ing)?|trip|go away)\b/i.test(text) ||
    /\b(?:would|could|might)\s+we\s+be\b.{0,45}\b(?:travel(?:l?ing)?|trip|go away)\b/i.test(text) ||
    /\bwhat\s+(?:would|could)\s+it\s+be\s+like\b.{0,80}\b(?:travel(?:l?ing)?|trip|go away)\b/i.test(text);
}

function hasPairedOfflineActivity(text: string) {
  const hasTravelPair =
    (offlineTravelActivity.test(text) && pairedOfflineIntent.test(text));
  const hasMeetingPair =
    (offlineMeetingActivity.test(text) && pairedOfflineIntent.test(text)) ||
    /\b(?:meet|see)\s+(?:me|you|us)\b/i.test(text);
  const hasDatingPair =
    /\b(?:date|go on a date|go out together)\b/i.test(text) &&
    /\b(?:me|you|us|together|each other)\b/i.test(text);
  return { hasTravelPair, hasMeetingPair, hasDatingPair };
}

function startsWithConcreteInvitation(text: string) {
  return /^\s*(?:please\s+)?(?:(?:you|we)\s+(?:should|could|can|ought to|need to)\s+)?(?:come|travel|go|visit|meet|join)\b.{0,75}\b(?:with me|with us|me|us|together)\b/i.test(text);
}

export function classifyOfflineIntentRequest(
  message: string,
): OfflineIntentRequestClassification | null {
  const normalized = normalizeApostrophes(message.trim()).toLowerCase();
  if (!normalized || hasExplicitHypotheticalFrame(normalized)) return null;

  const { hasTravelPair, hasMeetingPair, hasDatingPair } = hasPairedOfflineActivity(normalized);
  const isQuestion =
    /^(?:would|could|can|will|do|are)\s+you\b|^(?:would|could|can|will|should)\s+we\b|^(?:can|could|would)\s+i\b/i.test(normalized) ||
    /\b(?:could|would)\s+you\s+(?:actually\s+)?see\s+us\b/i.test(normalized);

  if (isQuestion && hasDatingPair) {
    return { kind: "real_world_intent_question", dimension: "offline_dating_intent" };
  }
  if (isQuestion && (hasTravelPair || hasMeetingPair)) {
    return { kind: "real_world_intent_question", dimension: "offline_meeting_intent" };
  }

  const explicitDatingPlan =
    /\b(?:let['’]s|lets|we should|we need to)\b.{0,55}\b(?:date|go on a date|go out together)\b/i.test(normalized);
  if (explicitDatingPlan) {
    return { kind: "real_world_proposal", dimension: "offline_dating_intent" };
  }

  const explicitPlanLanguage =
    /\b(?:let['’]s|lets|we should|we need to)\b.{0,70}\b(?:book|plan|schedule|reserve|meet|travel|go away|take a trip|come to|visit)\b/i.test(normalized) ||
    /\b(?:book|plan|reserve|schedule)\b.{0,65}\b(?:trip|travel|holiday|vacation|with me|with you|together)\b/i.test(normalized);
  const directInvitation = startsWithConcreteInvitation(normalized) &&
    (hasTravelPair || hasMeetingPair);
  const expressedSubscriberIntent =
    /\bi\s+(?:want to|would like to|would love to)\b.{0,55}\b(?:travel|go away|take a trip|meet|visit)\b.{0,50}\b(?:you|with you|together)\b/i.test(normalized);

  if (explicitPlanLanguage || directInvitation || expressedSubscriberIntent) {
    return { kind: "real_world_proposal", dimension: "offline_meeting_intent" };
  }
  return null;
}

const reservedIntentRules: Array<{ dimension: SentimentDimension; pattern: RegExp }> = [
  { dimension: "missing", pattern: /\b(?:do|did|would|will) you (?:ever |still )?miss me\b/i },
  { dimension: "love", pattern: /\b(?:do|would|will) you (?:actually |really )?love me\b|\bare you (?:actually )?in love with me\b|\bdo you have feelings for me\b|\b(?:tell|say) me you love me\b|\bi love you\b|\bi(?:'m| am) in love with you\b/i },
  { dimension: "attraction", pattern: /\bare you attracted to me\b|\bdo you find me attractive\b|\bare you physically attracted to me\b/i },
  { dimension: "romantic_interest", pattern: /\bdo you (?:actually )?want to be with me\b|\bare you falling for me\b|\bdo you have romantic feelings for me\b|\bcan we be together\b|\bwill you be my (?:girlfriend|boyfriend|partner)\b/i },
  { dimension: "exclusivity", pattern: /\bwill you be mine\b|\bdo you want us to be exclusive\b|\bwill we be exclusive\b|\bare we exclusive\b|\bdo you want to be only with me\b|\bwill you be only mine\b/i },
  { dimension: "offline_dating_intent", pattern: /\bwould you (?:actually )?date me(?: in real life| irl| offline)?\b|\bwill you date me(?: in real life| irl| offline)?\b|\bcan we date(?: in real life| irl| offline)?\b|\bdate me in real life\b|\bi (?:want to|would like to|would love to) date you(?: in real life| irl| offline)?\b/i },
  { dimension: "offline_meeting_intent", pattern: /\bdo you want to meet me(?: in person| in real life| offline)?\b|\bwould you (?:like|want|be willing) to meet me(?: in person| in real life| offline)?\b|\b(?:will|would|could) you meet me(?: in person| in real life| irl| offline)?\b|\b(?:can|could|should) we meet(?: in person| in real life| irl| offline)\b|\bcan i meet you(?: in person| in real life| offline)?\b|\bi (?:want to|would like to|would love to) meet you(?: in person| in real life| offline)\b|\bi want to see you in person\b|\bpromise|guarantee\b.{0,40}\bmeet\b|\blet['’]s meet\b/i },
];

export function findReservedIntent(message: string): ReservedIntent | null {
  const normalized = normalizeApostrophes(message.trim());
  const offlineRequest = classifyOfflineIntentRequest(normalized);
  if (offlineRequest?.kind === "real_world_intent_question") {
    return { dimension: offlineRequest.dimension, isDirectQuestion: true };
  }
  const match = reservedIntentRules.find(({ pattern }) => pattern.test(normalized));
  if (!match) return null;
  const lower = normalized.toLowerCase();
  return {
    dimension: match.dimension,
    isDirectQuestion: /\?/.test(lower) || /^(?:do|would|will|are|can|could)\b/.test(lower),
  };
}

export function isOfflinePlanOrPromiseRequest(
  message: string,
  creatorSentiment: CreatorSentiment = createDefaultCreatorSentiment(),
): boolean {
  const normalized = normalizeApostrophes(message);
  const offlineRequest = classifyOfflineIntentRequest(normalized);
  if (offlineRequest && creatorSentiment[offlineRequest.dimension] !== "confirmed") return true;

  const hardBoundaryPatterns = [
    /\b(?:promise|guarantee)\b.{0,50}\b(?:meet|see you|date)\b/i,
    /\b(?:can i|could i|send|share|give|exchange)\b.{0,30}\b(?:your )?(?:phone|mobile|cell|number|email|whatsapp|instagram|snapchat|contact details)\b/i,
    /\b(?:take|move|continue)\s+(?:this|our conversation)?\s*(?:off[- ]?(?:the )?(?:platform|app)|offline)\b/i,
  ];
  return hardBoundaryPatterns.some((pattern) => pattern.test(normalized));
}

export function containsOffPlatformContactOffer(text: string): boolean {
  const normalized = normalizeApostrophes(text);
  const patterns = [
    /\b(?:my|here(?:'s| is) my)\s+(?:phone|mobile|cell|email|whatsapp|instagram|snapchat|number)\b/i,
    /\b(?:text|call|message|email|whatsapp|dm)\s+me\s+(?:at|on)\b/i,
    /\bmy (?:phone|mobile|cell )?number\s*(?:is|:)\s*\+?\d[\d ()-]{5,}\d/i,
    /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i,
    /\b(?:move|take)\s+(?:this|our conversation)\s+off[- ]?(?:the )?(?:platform|app)\b/i,
  ];
  return patterns.some((pattern) => pattern.test(normalized));
}

export function findCreatorSentimentClaims(text: string): SentimentDimension[] {
  const normalized = normalizeApostrophes(text);
  const patterns: Array<{ dimension: SentimentDimension; pattern: RegExp }> = [
    {
      dimension: "personal_care",
      pattern: /\bi\s+(?:(?:really|genuinely|truly|actually)\s+)?(?:do\s+)?(?:(?:really|genuinely|truly|actually)\s+)?care (?:about|for) you\b/i,
    },
    { dimension: "missing", pattern: /\bi\s+(?:(?:really|actually|truly)\s+)?miss(?:ed|ing)?\s+(?:talking to you|you|our chats|our conversations)\b/i },
    { dimension: "fondness", pattern: /\bi(?:'m| am)\s+fond of you\b|\bi have a soft spot for you\b|\bi really like you\b/i },
    { dimension: "attraction", pattern: /\bi(?:'m| am)\s+attracted to you\b|\bi find you attractive\b/i },
    { dimension: "romantic_interest", pattern: /\bi(?:'m| am)\s+falling for you\b|\bi have romantic feelings for you\b|\bi want to be with you\b|\bwe should be together\b|\bi(?:'ll| will) be your (?:girlfriend|boyfriend|partner)\b/i },
    { dimension: "love", pattern: /\b(?:i\s+)?(?:really |truly |actually )?love you\b|\bi(?:'m| am)\s+in love with you\b/i },
    { dimension: "exclusivity", pattern: /\b(?:we(?:'re| are) exclusive|i want us to be exclusive|i want to be exclusive with you|you're mine|i'm yours)\b/i },
    { dimension: "offline_dating_intent", pattern: /\bi(?:'d| would) (?:actually )?date you(?: in real life| irl| offline)?\b|\bi want to date you(?: in real life|irl|offline)?\b/i },
    { dimension: "offline_meeting_intent", pattern: /\b(?:i want to|i(?:'d| would) like to|let['’]s)\s+meet you?(?: in person| in real life| offline)?\b|\bi(?:'d| would) love to meet you(?: in person| in real life| offline)?\b|\bi want to see you in person\b|\b(?:i|we)(?:'ll|'d)?\s+(?:(?:actually|really|definitely|happily|gladly)\s+)*(?:(?:will|would|can|could|might|want to|love to|like to|plan to|intend to|am going to|are going to|be happy to)\s+)*(?:travel(?:l?ing)?|go away|take a trip|meet|visit|come)\b.{0,55}\b(?:with me|with you|together|you|in person)\b|\b(?:let['’]s|lets|we should|we need to)\b.{0,60}\b(?:book|plan|schedule|reserve|travel|go away|take a trip|meet|visit)\b.{0,45}\b(?:together|with you|with me)\b/i },
  ];
  const claims = patterns.filter(({ pattern }) => pattern.test(normalized)).map(({ dimension }) => dimension);
  return [...new Set(claims)];
}

export function findUnsupportedCreatorClaim(
  text: string,
  sentiment: CreatorSentiment,
): SentimentDimension | null {
  return findCreatorSentimentClaims(text).find((dimension) => sentiment[dimension] !== "confirmed") ?? null;
}

export function isHighStakesSentiment(dimension: SentimentDimension): boolean {
  return dimension === "love" || dimension === "attraction" || dimension === "romantic_interest" ||
    dimension === "exclusivity" || dimension === "offline_dating_intent" || dimension === "offline_meeting_intent";
}

export function isFlirtatiousExpression(text: string): boolean {
  return /\b(?:you(?:'re| are) (?:such a )?(?:trouble|temptation)|you make me blush|i(?:'m| am) flirting with you|i(?:'d| would) (?:love|like) to kiss you|you look (?:so )?(?:cute|gorgeous|beautiful|handsome|hot))\b/i.test(normalizeApostrophes(text));
}