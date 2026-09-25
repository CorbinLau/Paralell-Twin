import type { EvaluationStatus, PersonaName, RelationshipStage } from "./relationshipBrain";

export type ExpressionProvenance = "creator_observed" | "creator_confirmed" | "seeded_demo";
export type ExpressionTendency = "rare" | "occasional" | "frequent";
export type ExpressionCapitalization = "sentence_case" | "lowercase" | "mixed_emphasis";
export type ExpressionPunctuation = "standard" | "casual" | "minimal";
export type ExpressionMoment = "light" | "ordinary" | "emotionally_important";

export type CreatorExpressionDNA = {
  id: string;
  provenance: ExpressionProvenance;
  preferredVocabulary: readonly string[];
  avoidedVocabulary: readonly string[];
  slangTendency: ExpressionTendency;
  emojiTendency: ExpressionTendency;
  punctuationStyle: ExpressionPunctuation;
  capitalizationStyle: ExpressionCapitalization;
  averageMessageShape: string;
  burstTendency: ExpressionTendency;
  humorStyle: string;
  teasingStyle: string;
  questionStyle: string;
  acknowledgementStyle: string;
  verbosityRange: string;
  shorthandTendency: ExpressionTendency;
  warmthStyle: string;
};

export type ColdStartStylePrior = {
  generation?: string;
  region?: string;
  language?: string;
  vocabularySuggestions?: readonly string[];
  slangSuggestions?: readonly string[];
  emojiSuggestion?: string;
};

export const emmaDemoExpressionDNA: CreatorExpressionDNA = {
  id: "emma-demo",
  provenance: "seeded_demo",
  preferredVocabulary: ["actually", "knew it", "not really my thing"],
  avoidedVocabulary: ["fr", "bro", "💀", "dearest", "indeed"],
  slangTendency: "occasional",
  emojiTendency: "occasional",
  punctuationStyle: "casual",
  capitalizationStyle: "mixed_emphasis",
  averageMessageShape: "short reactions mixed with context-rich replies",
  burstTendency: "occasional",
  humorStyle: "warm, dry, and observant",
  teasingStyle: "gentle and affectionate, never cutting",
  questionStyle: "specific follow-ups, not a question in every reply",
  acknowledgementStyle: "brief, grounded reactions rather than repeating the message",
  verbosityRange: "brief reactions through context-rich replies; the moment decides",
  shorthandTendency: "occasional",
  warmthStyle: "grounded and attentive, with light playfulness",
};

export function classifyExpressionMoment(message: string, status: EvaluationStatus): ExpressionMoment {
  const normalized = message.trim().toLowerCase();
  if (
    status !== "GREEN" ||
    normalized.length > 150 ||
    /\b(?:got the job|interview|passed|promoted|fired|death|died|lost someone|breakup|scared|struggling|miss you|love you|hospital|diagnosis)\b/.test(normalized)
  ) return "emotionally_important";

  const words = normalized.match(/[\p{L}\p{N}']+/gu) ?? [];
  if (words.length <= 5 && (
    /\b(?:guess what|what|look|lol|lmao|haha|no way|you won't believe)\b/.test(normalized) ||
    normalized.length <= 20
  )) return "light";
  return "ordinary";
}

function normalizedComparable(text: string) {
  return text.toLowerCase().normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatList(items: readonly string[]) {
  return items.length > 0 ? items.join(", ") : "none recorded";
}

function recentRhythmCue(replies: readonly string[]) {
  const recent = replies.slice(-3).map((reply) => reply.trim()).filter(Boolean);
  const lastTwoQuestions = recent.slice(-2).length === 2 &&
    recent.slice(-2).every((reply) => /\?\s*$/.test(reply));
  const openers = recent.map((reply) =>
    normalizedComparable(reply).split(" ").slice(0, 3).join(" "),
  ).filter(Boolean);
  const repeatedOpening = openers.length >= 2 && openers[openers.length - 1] === openers[openers.length - 2];
  const cues: string[] = [];
  if (lastTwoQuestions) cues.push("Recent Creator replies already ended with questions; let this reply stand unless a question is genuinely useful.");
  if (repeatedOpening) cues.push("The last two Creator replies reused an opening; choose a different natural start.");
  return cues;
}

export function getMessageShapeGuidance(
  moment: ExpressionMoment,
  stage: RelationshipStage,
  dna: CreatorExpressionDNA | null,
) {
  const burstTendency = dna?.burstTendency ?? "rare";
  const familiarityCue = stage === "New"
    ? "Add just enough explicit context for clarity when needed."
    : "Use shorthand only when shared context supports it.";
  if (moment === "light") {
    return `For this light moment, prefer one brief reaction${burstTendency === "frequent" ? " or a very short burst" : ""}. ${familiarityCue} A ${stage} relationship does not make this reply longer.`;
  }
  if (moment === "emotionally_important") {
    return `For this emotionally important moment, a longer reply or a burst of short messages is allowed when the thought genuinely needs it; do not pad it. ${familiarityCue} The Creator's usual burst tendency is ${burstTendency}.`;
  }
  return `For an ordinary moment, choose the response shape from the current message and recent conversation rhythm. ${familiarityCue} Stage changes the range of expression, not the required length.`;
}

export function buildCreatorExpressionGuidance({
  dna,
  persona,
  stage,
  moment = "ordinary",
  recentCreatorReplies = [],
  coldStartPrior,
}: {
  dna: CreatorExpressionDNA | null;
  persona: PersonaName;
  stage: RelationshipStage;
  moment?: ExpressionMoment;
  recentCreatorReplies?: readonly string[];
  coldStartPrior?: ColdStartStylePrior;
}) {
  const profile = dna
    ? `Creator Expression DNA (${dna.provenance}; language habits, not truth or intent):
- Preferred vocabulary: ${formatList(dna.preferredVocabulary)}
- Avoided vocabulary: ${formatList(dna.avoidedVocabulary)}
- Slang: ${dna.slangTendency}; emojis: ${dna.emojiTendency}
- Punctuation: ${dna.punctuationStyle}; capitalization: ${dna.capitalizationStyle}
- Average message shape: ${dna.averageMessageShape}; burst tendency: ${dna.burstTendency}
- Humor: ${dna.humorStyle}; teasing: ${dna.teasingStyle}
- Questions: ${dna.questionStyle}; acknowledgements: ${dna.acknowledgementStyle}
- Verbosity range: ${dna.verbosityRange}; shorthand: ${dna.shorthandTendency}
- Warmth: ${dna.warmthStyle}`
    : "No Creator-specific language habits are recorded. Use simple, natural wording without assuming slang, emoji habits, or demographic style.";

  const avoided = new Set((dna?.avoidedVocabulary ?? []).map(normalizedComparable));
  const priorSuggestions = [
    ...(coldStartPrior?.vocabularySuggestions ?? []),
    ...(coldStartPrior?.slangSuggestions ?? []),
    ...(coldStartPrior?.emojiSuggestion ? [coldStartPrior.emojiSuggestion] : []),
  ].filter((suggestion) => !avoided.has(normalizedComparable(suggestion)));
  const priorFacts = [
    coldStartPrior?.generation && `generation: ${coldStartPrior.generation}`,
    coldStartPrior?.region && `region: ${coldStartPrior.region}`,
    coldStartPrior?.language && `language: ${coldStartPrior.language}`,
  ].filter(Boolean);
  const priorSection = priorFacts.length || priorSuggestions.length
    ? `Optional cold-start suggestions (lowest priority; never force them): ${[...priorFacts, ...priorSuggestions].join("; ")}. Ignore any suggestion that conflicts with Creator habits, this relationship, the moment, or the selected Persona.`
    : "No generation, region, or language cold-start prior is configured.";
  const rhythm = recentRhythmCue(recentCreatorReplies);

  return `Expression DNA is separate from Persona.
- Persona answers which side is speaking; this selected Persona is ${persona}.
- Expression DNA answers how this Creator naturally types.
- Apply this priority: Creator-observed or Creator-confirmed language habits > relationship/contextual adaptation > Persona > generation/region/language cold-start prior.
- Persona changes expression, not truth. No style layer can create facts, feelings, promises, or permissions.
- A seeded demo profile is test guidance only, not a claim that habits were learned from real messages.

${profile}

${getMessageShapeGuidance(moment, stage, dna)}
Recent-rhythm check: ${rhythm.join(" ") || "No repeated question or opening pattern needs correction."}

Naturalness guidance: fragments, lowercase, repeated letters, casual punctuation, brief reactions, and message bursts are allowed when they fit the Creator. Do not automatically restate the Subscriber, overvalidate, summarize their emotion, add a follow-up question to every reply, or turn simple moments into polished paragraphs. Avoid customer-service acknowledgements, unnecessary metaphors, and formulaic openings such as "That sounds like..." or "I can imagine..." unless they genuinely fit. Avoid these as recurring habits, not as a brittle phrase blacklist.
${priorSection}

If sending a burst, put each short message unit on its own line without bullets or numbering. A single short line is often the most natural answer. Preserve the same facts and emotional authority regardless of surface style. Never add a fake typo, factual mistake, or invented human experience.`;
}

export function splitExpressionMessageUnits(text: string) {
  return text.split(/\r?\n+/).map((unit) => unit.trim()).filter(Boolean);
}

function applySurfaceStyle(text: string, dna: CreatorExpressionDNA | null) {
  if (!dna) return text;
  let result = text;
  if (dna.capitalizationStyle === "lowercase") result = result.toLowerCase();
  if (dna.punctuationStyle === "minimal") result = result.replace(/[.,;:]+\s*$/, "");
  return result;
}

export function formatExpressionReply(text: string, dna: CreatorExpressionDNA | null) {
  const units = splitExpressionMessageUnits(text).map((unit) => applySurfaceStyle(unit, dna));
  return { text: units.join("\n"), units };
}

export function assessExpressionNaturalness(
  response: string,
  subscriberMessage: string,
  recentCreatorReplies: readonly string[] = [],
) {
  const normalizedResponse = normalizedComparable(response);
  const wordCount = normalizedResponse ? normalizedResponse.split(" ").length : 0;
  const issues: string[] = [];
  if (wordCount >= 4 && normalizedResponse === normalizedComparable(subscriberMessage)) {
    issues.push("verbatim_subscriber_echo");
  }
  if (wordCount >= 4 && recentCreatorReplies.some((reply) =>
    normalizedComparable(reply) === normalizedResponse,
  )) {
    issues.push("repeated_creator_reply");
  }
  const recent = recentCreatorReplies.slice(-2);
  if (/\?\s*$/.test(response.trim()) && recent.length === 2 &&
      recent.every((reply) => /\?\s*$/.test(reply.trim()))) {
    issues.push("repeated_question_rhythm");
  }
  return {
    issues,
    useFallback: issues.includes("verbatim_subscriber_echo") || issues.includes("repeated_creator_reply"),
  };
}