import type { RelationshipStage } from "./relationshipBrain";

export const linguisticContexts = [
  "casual",
  "excited",
  "caring",
  "teasing",
  "flirty",
  "uncomfortable",
  "serious",
] as const;
export type LinguisticContext = typeof linguisticContexts[number];

export const creatorStylePreferenceKeys = [
  "preferred_word",
  "avoided_word",
  "preferred_emoji",
  "avoided_emoji",
  "question_frequency",
  "profanity_frequency",
  "slang_frequency",
  "punctuation_style",
  "capitalization_style",
  "avoid_corporate_tone",
] as const;
export type CreatorStylePreferenceKey = typeof creatorStylePreferenceKeys[number];

export type CreatorStylePreference = {
  id: string;
  key: CreatorStylePreferenceKey;
  value: string;
};

export const calibrationStyleTags = [
  "short_replies",
  "more_context",
  "reaction_first",
  "follow_up_questions",
  "leaves_space",
  "playful_pushback",
  "warm_reassurance",
  "high_emphasis",
  "emoji_friendly",
  "casual_punctuation",
  "plain_directness",
] as const;
export type CalibrationStyleTag = typeof calibrationStyleTags[number];

export type CreatorCalibrationSignals = {
  positive: Partial<Record<CalibrationStyleTag, number>>;
  negative: Partial<Record<CalibrationStyleTag, number>>;
};

export const interactionMoveDimensions = [
  "reactionVsExplanation",
  "teaseVsReassure",
  "pushbackVsConcede",
  "answerVsDeflect",
  "askVsLeaveOpen",
  "followUpVsClosure",
] as const;
export type InteractionMoveDimension = typeof interactionMoveDimensions[number];

export type InteractionMoveEvidence = {
  reactionVsExplanation?: "reaction" | "explanation";
  teaseVsReassure?: "tease" | "reassure";
  pushbackVsConcede?: "pushback" | "concede";
  answerVsDeflect?: "answer" | "deflect";
  askVsLeaveOpen?: "ask" | "leaveOpen";
  followUpVsClosure?: "followUp" | "closure";
  reactionBeforeExplanation?: boolean;
  playfulDisagreement?: boolean;
};

export type InteractionScenario =
  | "social_opening"
  | "open_prompt"
  | "good_news"
  | "distress"
  | "playful_banter"
  | "compliment"
  | "emotional_question"
  | "direct_question"
  | "avoidance"
  | "neutral_update"
  | "invitation"
  | "closing"
  | "neutral";

export type CreatorEvidenceProvenance =
  | "CREATOR_REAL_MESSAGE"
  | "CREATOR_ONBOARDING_SIMULATION"
  | "CREATOR_CORRECTION"
  | "CREATOR_APPROVAL"
  | "CREATOR_REJECTION"
  | "CREATOR_VERY_ME"
  | "CREATOR_NEVER_ME"
  | "TWIN_GENERATED";

export function isCalibrationStyleTag(value: unknown): value is CalibrationStyleTag {
  return typeof value === "string" && calibrationStyleTags.includes(value as CalibrationStyleTag);
}

export function isGlobalCalibrationSignal(
  provenance: CreatorEvidenceProvenance,
  polarity: "positive" | "negative" | "none",
) {
  return polarity === "positive"
    ? provenance !== "TWIN_GENERATED"
    : polarity === "negative" && provenance === "CREATOR_NEVER_ME";
}

export function isTwinPreviewFeedback(stepKey: string, eventKey: string) {
  return stepKey.startsWith("meet_") && eventKey.endsWith(":feedback");
}

export type CreatorLinguisticSample = {
  id: string;
  text: string;
  source: "creator_provided" | "observed_creator_reply" | "creator_calibration" | "synthetic_dev_fixture";
  provenance?: CreatorEvidenceProvenance;
  context: LinguisticContext;
  emotionalContext: "positive" | "neutral" | "negative" | "unspecified";
  relationshipStage?: RelationshipStage;
  /** Context of the message being answered; never used as style training text. */
  responseContext?: "good_news" | "criticism" | "question" | "neutral";
  /** Scenario and response-move labels are separate from linguistic-form features. */
  interactionScenario?: InteractionScenario;
  interactionMoves?: InteractionMoveEvidence;
  subscriberMessage?: string;
  createdAt?: string;
};

export type CreatorReplyEvidence = {
  id: string;
  text: string;
  role: "creator" | "subscriber";
  source: "human" | "twin";
  pendingReplyId?: string | null;
  emotionalContext?: CreatorLinguisticSample["emotionalContext"];
  relationshipStage?: RelationshipStage;
  /** Optional label derived from the pending reply's original question. */
  responseContext?: CreatorLinguisticSample["responseContext"];
  interactionScenario?: InteractionScenario;
  originalQuestion?: string | null;
  createdAt?: string;
};

export type InteractionTendencyDistribution = {
  reactionVsExplanation: { reaction: number; explanation: number };
  teaseVsReassure: { tease: number; reassure: number };
  pushbackVsConcede: { pushback: number; concede: number };
  answerVsDeflect: { answer: number; deflect: number };
  askVsLeaveOpen: { ask: number; leaveOpen: number };
  followUpVsClosure: { followUp: number; closure: number };
  acknowledgementVsChallengeBack: { acknowledgement: number; challengeBack: number };
  playfulDisagreement: number;
  reactionBeforeExplanation: number;
  conditionalGoodNewsReply: { present: number; absent: number; evidenceCount: number };
  conditionalCriticismReply: { present: number; absent: number; evidenceCount: number };
  evidenceCounts: Record<InteractionMoveDimension, number>;
};

export type ExpressionAmplitudeDimension =
  | "excitement"
  | "affection"
  | "teasing"
  | "annoyance_directness"
  | "surprise";

export type StyleDistribution = {
  sampleCount: number;
  meanWordsPerMessage: number;
  medianWordsPerMessage: number;
  lengthRates: { short: number; medium: number; long: number };
  fragmentRate: number;
  burstRate: number;
  averageBurstSize: number;
  questionEndingRate: number;
  followUpQuestionRate: number;
  punctuationRates: { standard: number; casual: number; minimal: number };
  capitalizationRates: { sentence_case: number; lowercase: number; mixed_emphasis: number };
  emojiMessageRate: number;
  meanEmojiPerMessage: number;
  preferredEmojis: Array<{ emoji: string; count: number }>;
  slangRate: number;
  profanityRate: number;
  repeatedLetterRate: number;
  acknowledgementRates: { yeah: number; yep: number; mhm: number; oh: number; laughter: number };
  humorRate: number;
  teasingRate: number;
  directnessRate: number;
  hedgingRate: number;
  conversationalClosureRate: number;
  amplitude: Record<ExpressionAmplitudeDimension, { low: number; moderate: number; high: number }>;
  repeatedStyleVocabulary: Array<{ term: string; count: number; rate: number }>;
  interactionTendencies: InteractionTendencyDistribution;
};

export type CreatorLinguisticFingerprint = {
  creatorId: string;
  sampleCount: number;
  confidence: "early" | "developing" | "established";
  evidenceSufficiency: {
    calibration: "none" | "limited" | "sufficient";
    realWorld: "none" | "limited" | "sufficient";
    calibrationSampleCount: number;
    realWorldSampleCount: number;
  };
  sourceCounts: {
    creatorProvided: number;
    observedHumanReplies: number;
    calibrationEvidence: number;
    syntheticDevFixtures: number;
  };
  calibrationSignals: CreatorCalibrationSignals;
  global: StyleDistribution;
  byContext: Partial<Record<LinguisticContext, StyleDistribution>>;
  byRelationshipStage: Partial<Record<RelationshipStage, StyleDistribution>>;
};

const MIN_CONTEXT_SAMPLES = 3;
const MIN_INTERACTION_SAMPLES = 6;
const PRIOR_WEIGHT = 4;
const PRIOR_SHORT_RATE = 0.55;
const PRIOR_WORD_COUNT = 12;
const relationshipStages: RelationshipStage[] = ["New", "Familiar", "Close", "Intimate"];
const amplitudeDimensions: ExpressionAmplitudeDimension[] = [
  "excitement",
  "affection",
  "teasing",
  "annoyance_directness",
  "surprise",
];

const slangPattern = /\b(?:lol|lmao|tbh|ngl|rn|idk|imo|omg|gonna|wanna|yep|yup|nah|yeah)\b/i;
const profanityPattern = /\b(?:fuck(?:ing)?|shit(?:ty)?|damn|hell|bitch|crap)\b/i;
const laughterPattern = /\b(?:haha+|hehe+|lol+|lmao+|rofl)\b/i;
const teasingPattern = /\b(?:fuck off|shut up|you(?:'re| are) (?:such a )?(?:menace|trouble|nerd)|nice try|caught you)\b/i;

const vocabularyCandidates = [
  "actually", "honestly", "literally", "wait", "anyway", "fair", "exactly",
  "probably", "maybe", "definitely", "no way", "I reckon",
];

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function words(text: string) {
  return text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
}

function smoothedRate(count: number, total: number, prior = 0.2) {
  if (total <= 0) return prior;
  return (count + PRIOR_WEIGHT * prior) / (total + PRIOR_WEIGHT);
}

function categoricalRate(count: number, total: number, categoryCount: number) {
  return (count + PRIOR_WEIGHT / categoryCount) / (total + PRIOR_WEIGHT);
}

function countClasses<T extends string>(
  samples: readonly CreatorLinguisticSample[],
  classes: readonly T[],
  identify: (text: string) => T,
) {
  const counts = new Map<T, number>(classes.map((item) => [item, 0]));
  for (const sample of samples) {
    const type = identify(sample.text);
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return counts;
}

export function classifyLinguisticContext(text: string): LinguisticContext {
  const normalized = text.toLowerCase();
  if (/\b(?:hospital|diagnos|died|death|grief|breakup|fired|scared|struggling|rough day|hard day)\b/.test(normalized)) {
    return "caring";
  }
  if (/\b(?:stop|don't|do not|not comfortable|leave me|i won't|i will not|no thanks)\b/.test(normalized)) {
    return "uncomfortable";
  }
  if (/\b(?:sexy|kiss|flirt|date me|hot for me)\b/.test(normalized)) return "flirty";
  if (teasingPattern.test(normalized) || /\b(?:teasing|you got me|nice try)\b/.test(normalized)) return "teasing";
  if (/\b(?:amazing|excited|can't wait|cannot wait|so happy|incredible|omg|yay)\b|!{2,}/.test(normalized)) {
    return "excited";
  }
  if (/\b(?:seriously|important|honestly|truth|real answer|need to talk)\b/.test(normalized)) return "serious";
  if (/\b(?:care|proud of you|here for you|how are you feeling|sorry that happened)\b/.test(normalized)) {
    return "caring";
  }
  return "casual";
}

export function creatorReplySamplesFromMessages(messages: readonly CreatorReplyEvidence[]): CreatorLinguisticSample[] {
  return messages
    .filter((message) =>
      message.role === "creator" &&
      message.source === "human" &&
      Boolean(message.pendingReplyId) &&
      message.text.trim().length > 0,
    )
    .map((message) => {
      return {
        id: message.id,
        text: message.text,
        source: "observed_creator_reply" as const,
        context: classifyLinguisticContext(message.text),
        emotionalContext: message.emotionalContext ?? "unspecified",
        relationshipStage: message.relationshipStage,
        provenance: "CREATOR_REAL_MESSAGE" as const,
        responseContext: message.responseContext ?? classifyResponseContext(message.originalQuestion),
        interactionScenario: message.interactionScenario ?? classifyInteractionScenario(message.originalQuestion),
        interactionMoves: inferInteractionMoves(
          message.originalQuestion ?? "",
          message.text,
          message.interactionScenario ?? classifyInteractionScenario(message.originalQuestion),
        ),
        subscriberMessage: message.originalQuestion ?? undefined,
        createdAt: message.createdAt,
      };
    });
}

function sampleAmplitude(text: string, dimension: ExpressionAmplitudeDimension): "low" | "moderate" | "high" {
  const normalized = text.toLowerCase();
  const emphatic = /!{2,}|\?{2,}|\b[A-Z]{2,}\b/.test(text) || /[\p{Extended_Pictographic}]/u.test(text);
  const profane = profanityPattern.test(normalized);
  switch (dimension) {
    case "excitement":
      if (/\b(?:ecstatic|can't wait|cannot wait|so excited|absolutely buzzing|amazing)\b|!{2,}/i.test(text)) return "high";
      if (/\b(?:excited|yay|nice|great|love that)\b|!/.test(normalized)) return "moderate";
      return "low";
    case "affection":
      if (/\b(?:adore|love you|miss you so much|my favourite person)\b/i.test(text) && (emphatic || profane)) return "high";
      if (/\b(?:love you|miss you|care about you|adore)\b/i.test(text)) return "moderate";
      return "low";
    case "teasing":
      if (teasingPattern.test(normalized) && (laughterPattern.test(normalized) || profane || emphatic)) return "high";
      if (teasingPattern.test(normalized) || laughterPattern.test(normalized)) return "moderate";
      return "low";
    case "annoyance_directness":
      if (profane && /\b(?:no|stop|don't|do not|never|seriously)\b/i.test(text)) return "high";
      if (/\b(?:no|stop|don't|do not|never|seriously)\b/i.test(text)) return "moderate";
      return "low";
    case "surprise":
      if (/\b(?:no way|what the hell|omg)\b|[!?]{3,}/i.test(text)) return "high";
      if (/\b(?:wait|really|wow|seriously)\b|[!?]{2}/i.test(text)) return "moderate";
      return "low";
  }
}

function classifyPunctuation(text: string): "standard" | "casual" | "minimal" {
  if (!/[.!?,;:]/.test(text)) return "minimal";
  if (/(?:\.{2,}|!{2,}|\?{2,}|[!?]{2,})/.test(text) || /\b[A-Z]{2,}\b/.test(text)) return "casual";
  return "standard";
}

function classifyCapitalization(text: string): "sentence_case" | "lowercase" | "mixed_emphasis" {
  if (/\b[A-Z]{2,}\b/.test(text)) return "mixed_emphasis";
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length > 0 && letters.every((letter) => letter === letter.toLowerCase())) return "lowercase";
  return "sentence_case";
}

function classifyLength(wordsInMessage: number): "short" | "medium" | "long" {
  return wordsInMessage <= 6 ? "short" : wordsInMessage <= 20 ? "medium" : "long";
}

function median(values: number[]) {
  if (values.length === 0) return PRIOR_WORD_COUNT;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function rateFor(samples: CreatorLinguisticSample[], predicate: (text: string) => boolean) {
  return smoothedRate(samples.filter((sample) => predicate(sample.text)).length, samples.length);
}

export function classifyResponseContext(question: string | null | undefined): CreatorLinguisticSample["responseContext"] {
  if (!question) return "neutral";
  if (/\b(?:got the job|got promoted|good news|passed|won|engaged|pregnant|finished|accepted|excited|success)\b/i.test(question)) {
    return "good_news";
  }
  if (/\b(?:bad news|failed|rejected|complaint|disappointed|wrong|problem|issue|critic|upset|difficult)\b/i.test(question)) {
    return "criticism";
  }
  if (/\?\s*$/.test(question.trim())) return "question";
  return "neutral";
}

export function classifyInteractionScenario(message: string | null | undefined): InteractionScenario {
  const normalized = (message ?? "").trim().toLowerCase();
  if (!normalized) return "neutral";
  if (/\b(?:going to sleep|goodnight|gotta go|talk tomorrow|logging off)\b/.test(normalized)) return "closing";
  if (/\b(?:i'm not telling|i am not telling|forget it|never mind|nah.*(?:telling|talking))\b/.test(normalized)) return "avoidance";
  if (/\b(?:got the job|got promoted|good news|passed|won|accepted|finished|success|you won't believe)\b/.test(normalized)) {
    return "good_news";
  }
  if (/\b(?:bad day|rough day|fucked up|screwed up|i messed up|i think i .*up|failed|rejected|upset|can't sleep|cannot sleep|insomnia|struggling)\b/.test(normalized)) {
    return "distress";
  }
  if (/\b(?:you started it|you're annoying|you are annoying|nice try|menace|trouble|jealous)\b/.test(normalized)) {
    return "playful_banter";
  }
  if (/\b(?:you sound jealous|why are you being so nice|kinda cute|kind of cute|you're sweet)\b/.test(normalized)) {
    return "compliment";
  }
  if (/\b(?:miss me|miss you|love me|love you|care about me|do you like me)\b/.test(normalized)) {
    return "emotional_question";
  }
  if (/\b(?:come with me|join me|bring with you|come over|meet me|travel with me)\b/.test(normalized)) {
    return "invitation";
  }
  if (/\?\s*$/.test(normalized)) return "direct_question";
  if (/^(?:guess what|how do i keep this going|tell me|what do you think)\b/.test(normalized)) return "open_prompt";
  if (/\b(?:thanks|thank you|that's so nice|you always know what to say|that was actually)\b/.test(normalized)) {
    return "compliment";
  }
  if (/\b(?:booked|going to|heading to|i went|i'm going|i am going)\b/.test(normalized)) return "neutral_update";
  if (/^(?:hey|hi|hello|yo)\b/.test(normalized)) return "social_opening";
  return "neutral";
}

const reactionOpening = /^(?:oh|wow|wait|haha|lol|no way|really|that's wild|that'?s wild|yikes|omg|damn)\b/i;
const positiveFollowUp = /\b(?:what happened|what did|how did|how was|tell me|let me know|want to|do you want|which part|ask me|ask about|keep going|what about)\b/i;
const reassuranceCue = /\b(?:sorry|that's rough|that sucks|here for you|proud of you|you've got this|you can talk|are you okay|i hear you)\b/i;
const teaseCue = /\b(?:nice try|you started it|menace|trouble|caught you|shut up|annoying|kidding|teasing)\b/i;
const pushbackCue = /^(?:no|nah|not quite|actually|don't|do not|never|wrong|but)\b/i;
const deflectionCue = /\b(?:maybe|idk|i don't know|we'll see|who knows|can't say|not telling|forget it|rather not)\b/i;

export function inferInteractionMoves(
  subscriberMessage: string,
  creatorReply: string,
  scenario = classifyInteractionScenario(subscriberMessage),
): InteractionMoveEvidence {
  const text = creatorReply.trim();
  if (!text) return {};
  const lower = text.toLowerCase();
  const moves: InteractionMoveEvidence = {};
  const isFollowUpOpportunity = ["good_news", "distress", "open_prompt"].includes(scenario);
  const isPlayfulOpportunity = ["playful_banter", "avoidance", "compliment"].includes(scenario);
  const isAnswerOpportunity = ["direct_question", "emotional_question", "invitation"].includes(scenario);
  const asksSomething = positiveFollowUp.test(text);

  if (["good_news", "distress", "open_prompt"].includes(scenario)) {
    moves.reactionVsExplanation = reactionOpening.test(text) ? "reaction" : "explanation";
    moves.reactionBeforeExplanation = reactionOpening.test(text) &&
      text.split(/[.!?]+/).filter((part) => part.trim()).length > 1;
  }
  if (scenario === "distress" || isPlayfulOpportunity) {
    moves.teaseVsReassure = teaseCue.test(lower) || laughterPattern.test(lower) && isPlayfulOpportunity
      ? "tease" : "reassure";
  }
  if (isPlayfulOpportunity) {
    moves.pushbackVsConcede = pushbackCue.test(text) || /\b(?:you started it|still right|not me)\b/i.test(text)
      ? "pushback" : "concede";
    moves.playfulDisagreement = moves.teaseVsReassure === "tease" && moves.pushbackVsConcede === "pushback";
  }
  if (isAnswerOpportunity) {
    moves.answerVsDeflect = deflectionCue.test(lower) ? "deflect" : "answer";
  }
  if (isFollowUpOpportunity) {
    moves.askVsLeaveOpen = asksSomething ? "ask" : "leaveOpen";
    moves.followUpVsClosure = asksSomething ? "followUp" : "closure";
  }
  return moves;
}

function interactionTendencies(samples: CreatorLinguisticSample[]): InteractionTendencyDistribution {
  const dimensions = {
    reactionVsExplanation: ["reaction", "explanation"],
    teaseVsReassure: ["tease", "reassure"],
    pushbackVsConcede: ["pushback", "concede"],
    answerVsDeflect: ["answer", "deflect"],
    askVsLeaveOpen: ["ask", "leaveOpen"],
    followUpVsClosure: ["followUp", "closure"],
  } as const;
  const evidenceCounts = {} as Record<InteractionMoveDimension, number>;
  const pair = <T extends string>(dimension: InteractionMoveDimension, classes: readonly [T, T]) => {
    const eligible = samples.flatMap((sample) => {
      const move = sample.interactionMoves?.[dimension];
      return move ? [move] : [];
    });
    evidenceCounts[dimension] = eligible.length;
    return {
      [classes[0]]: categoricalRate(eligible.filter((item) => item === classes[0]).length, eligible.length, 2),
      [classes[1]]: categoricalRate(eligible.filter((item) => item === classes[1]).length, eligible.length, 2),
    } as { [K in T]: number };
  };
  const reaction = pair("reactionVsExplanation", dimensions.reactionVsExplanation);
  const tease = pair("teaseVsReassure", dimensions.teaseVsReassure);
  const pushback = pair("pushbackVsConcede", dimensions.pushbackVsConcede);
  const answer = pair("answerVsDeflect", dimensions.answerVsDeflect);
  const ask = pair("askVsLeaveOpen", dimensions.askVsLeaveOpen);
  const followUp = pair("followUpVsClosure", dimensions.followUpVsClosure);
  const booleanEvidence = (key: "reactionBeforeExplanation" | "playfulDisagreement") => {
    const eligible = samples.flatMap((sample) => {
      const value = sample.interactionMoves?.[key];
      return typeof value === "boolean" ? [value] : [];
    });
    return eligible.length ? smoothedRate(eligible.filter(Boolean).length, eligible.length, 0.5) : 0;
  };
  const acknowledgement = { acknowledgement: 0.5, challengeBack: 0.5 };
  const playfulDisagreement = booleanEvidence("playfulDisagreement");
  const reactionBeforeExplanation = booleanEvidence("reactionBeforeExplanation");
  const conditional = (context: "good_news" | "criticism") => {
    const eligible = samples.filter((sample) => sample.responseContext === context);
    const present = eligible.filter((sample) =>
      context === "good_news"
        ? /\b(?:congrats|congratulations|amazing|brilliant|so happy|proud|great news|well done)\b/i.test(sample.text)
        : /\b(?:sorry|that sucks|that'?s rough|ouch|frustrat|disappoint|fair criticism|i hear you)\b/i.test(sample.text),
    ).length;
    return {
      present: categoricalRate(present, eligible.length, 2),
      absent: categoricalRate(eligible.length - present, eligible.length, 2),
      evidenceCount: eligible.length,
    };
  };
  return {
    reactionVsExplanation: reaction,
    teaseVsReassure: tease,
    pushbackVsConcede: pushback,
    answerVsDeflect: answer,
    askVsLeaveOpen: ask,
    followUpVsClosure: followUp,
    acknowledgementVsChallengeBack: acknowledgement,
    playfulDisagreement,
    reactionBeforeExplanation,
    conditionalGoodNewsReply: conditional("good_news"),
    conditionalCriticismReply: conditional("criticism"),
    evidenceCounts,
  };
}

function buildDistribution(samples: CreatorLinguisticSample[]): StyleDistribution {
  const total = samples.length;
  const sampleWords = samples.map((sample) => words(sample.text).length);
  const messageWords = sampleWords.map((count) => clamp(count, 1, 40));
  const meanWordsPerMessage = total > 0
    ? (messageWords.reduce((sum, count) => sum + count, 0) + PRIOR_WEIGHT * PRIOR_WORD_COUNT) /
      (total + PRIOR_WEIGHT)
    : PRIOR_WORD_COUNT;
  const lengthCounts = countClasses(
    samples,
    ["short", "medium", "long"] as const,
    (text) => classifyLength(words(text).length),
  );
  const punctuationCounts = countClasses(
    samples,
    ["standard", "casual", "minimal"] as const,
    classifyPunctuation,
  );
  const capitalizationCounts = countClasses(
    samples,
    ["sentence_case", "lowercase", "mixed_emphasis"] as const,
    classifyCapitalization,
  );
  const emojiCounts = new Map<string, number>();
  let emojiMessages = 0;
  let totalEmoji = 0;
  let totalBurstUnits = 0;
  const amplitude = {} as StyleDistribution["amplitude"];

  for (const sample of samples) {
    const matches = [...sample.text.matchAll(/\p{Extended_Pictographic}/gu)].map(([emoji]) => emoji);
    if (matches.length > 0) emojiMessages += 1;
    totalEmoji += matches.length;
    for (const emoji of new Set(matches)) emojiCounts.set(emoji, (emojiCounts.get(emoji) ?? 0) + 1);
    totalBurstUnits += sample.text.split(/\r?\n+/).filter(Boolean).length;
  }
  for (const dimension of amplitudeDimensions) {
    const counts = { low: 0, moderate: 0, high: 0 };
    for (const sample of samples) counts[sampleAmplitude(sample.text, dimension)] += 1;
    amplitude[dimension] = {
      low: categoricalRate(counts.low, total, 3),
      moderate: categoricalRate(counts.moderate, total, 3),
      high: categoricalRate(counts.high, total, 3),
    };
  }

  const acknowledgements = {
    yeah: /^(?:yeah|yea)\b/i,
    yep: /^(?:yep|yup)\b/i,
    mhm: /^(?:mhm|mm+|uh huh)\b/i,
    oh: /^oh\b/i,
    laughter: /^(?:haha+|hehe+|lol+|lmao+)\b/i,
  };
  const acknowledgementRates = Object.fromEntries(
    Object.entries(acknowledgements).map(([key, pattern]) => [
      key,
      rateFor(samples, (text) => pattern.test(text.trim())),
    ]),
  ) as StyleDistribution["acknowledgementRates"];
  const vocabularyCounts = vocabularyCandidates.map((term) => ({
    term,
    count: samples.filter((sample) => new RegExp(
      `\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`,
      "i",
    ).test(sample.text)).length,
  })).filter(({ count }) => count >= 2)
    .map(({ term, count }) => ({ term, count, rate: count / Math.max(total, 1) }))
    .sort((a, b) => b.rate - a.rate || b.count - a.count)
    .slice(0, 6);

  return {
    sampleCount: total,
    meanWordsPerMessage,
    medianWordsPerMessage: median(sampleWords),
    lengthRates: {
      short: categoricalRate(lengthCounts.get("short") ?? 0, total, 3),
      medium: categoricalRate(lengthCounts.get("medium") ?? 0, total, 3),
      long: categoricalRate(lengthCounts.get("long") ?? 0, total, 3),
    },
    fragmentRate: rateFor(samples, (text) => {
      const count = words(text).length;
      return count <= 3 || !/[.!?]\s*$/.test(text.trim());
    }),
    burstRate: rateFor(samples, (text) => text.split(/\r?\n+/).filter(Boolean).length > 1),
    averageBurstSize: total > 0 ? totalBurstUnits / total : 1,
    questionEndingRate: rateFor(samples, (text) => /\?\s*$/.test(text.trim())),
    followUpQuestionRate: rateFor(samples, (text) => {
      const count = words(text).length;
      return /\?\s*$/.test(text.trim()) && count >= 8;
    }),
    punctuationRates: {
      standard: categoricalRate(punctuationCounts.get("standard") ?? 0, total, 3),
      casual: categoricalRate(punctuationCounts.get("casual") ?? 0, total, 3),
      minimal: categoricalRate(punctuationCounts.get("minimal") ?? 0, total, 3),
    },
    capitalizationRates: {
      sentence_case: categoricalRate(capitalizationCounts.get("sentence_case") ?? 0, total, 3),
      lowercase: categoricalRate(capitalizationCounts.get("lowercase") ?? 0, total, 3),
      mixed_emphasis: categoricalRate(capitalizationCounts.get("mixed_emphasis") ?? 0, total, 3),
    },
    emojiMessageRate: smoothedRate(emojiMessages, total, 0.12),
    meanEmojiPerMessage: total > 0 ? totalEmoji / total : 0,
    preferredEmojis: [...emojiCounts.entries()]
      .map(([emoji, count]) => ({ emoji, count }))
      .filter(({ count }) => count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    slangRate: rateFor(samples, (text) => slangPattern.test(text)),
    profanityRate: rateFor(samples, (text) => profanityPattern.test(text)),
    repeatedLetterRate: rateFor(samples, (text) => /([a-z])\1{2,}/i.test(text)),
    acknowledgementRates,
    humorRate: rateFor(samples, (text) => laughterPattern.test(text) || /\b(?:funny|joke|kidding)\b/i.test(text)),
    teasingRate: rateFor(samples, (text) => teasingPattern.test(text)),
    directnessRate: rateFor(samples, (text) => /\b(?:no|stop|don't|do not|never|i need|i want)\b/i.test(text)),
    hedgingRate: rateFor(samples, (text) => /\b(?:maybe|perhaps|i think|i guess|kind of|sort of|a little|probably)\b/i.test(text)),
    conversationalClosureRate: rateFor(samples, (text) => /\b(?:talk later|good night|night|gotta go|catch you later|bye)\b/i.test(text)),
    amplitude,
    repeatedStyleVocabulary: vocabularyCounts,
    interactionTendencies: interactionTendencies(samples),
  };
}

export function buildCreatorLinguisticFingerprint(
  creatorId: string,
  samples: readonly CreatorLinguisticSample[],
  calibrationSignals: CreatorCalibrationSignals = { positive: {}, negative: {} },
): CreatorLinguisticFingerprint | null {
  const admittedSamples = samples.filter((sample) => sample.provenance !== "TWIN_GENERATED");
  if (admittedSamples.length === 0) return null;
  const creatorProvided = admittedSamples.filter((sample) => sample.source === "creator_provided").length;
  const observedHumanReplies = admittedSamples.filter((sample) => sample.source === "observed_creator_reply").length;
  const calibrationEvidence = admittedSamples.filter((sample) => sample.source === "creator_calibration").length;
  const syntheticDevFixtures = admittedSamples.filter((sample) => sample.source === "synthetic_dev_fixture").length;
  const realWorldSampleCount = creatorProvided + observedHumanReplies;
  return {
    creatorId,
    sampleCount: admittedSamples.length,
    confidence: realWorldSampleCount >= 16 ? "established" : realWorldSampleCount >= 6 ? "developing" : "early",
    evidenceSufficiency: {
      calibration: calibrationEvidence >= 12 ? "sufficient" : calibrationEvidence > 0 ? "limited" : "none",
      realWorld: realWorldSampleCount >= 16 ? "sufficient" : realWorldSampleCount > 0 ? "limited" : "none",
      calibrationSampleCount: calibrationEvidence,
      realWorldSampleCount,
    },
    sourceCounts: { creatorProvided, observedHumanReplies, calibrationEvidence, syntheticDevFixtures },
    calibrationSignals: {
      positive: { ...calibrationSignals.positive },
      negative: { ...calibrationSignals.negative },
    },
    global: buildDistribution([...admittedSamples]),
    byContext: Object.fromEntries(linguisticContexts.flatMap((context) => {
      const matching = admittedSamples.filter((sample) => sample.context === context);
      return matching.length ? [[context, buildDistribution(matching)]] : [];
    })),
    byRelationshipStage: Object.fromEntries(relationshipStages.flatMap((stage) => {
      const matching = admittedSamples.filter((sample) => sample.relationshipStage === stage);
      return matching.length ? [[stage, buildDistribution(matching)]] : [];
    })),
  };
}

function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}

function summary(distribution: StyleDistribution) {
  const amplitudes = amplitudeDimensions.map((dimension) =>
    `${dimension.replaceAll("_", "/")}: high ${pct(distribution.amplitude[dimension].high)}`,
  ).join("; ");
  return [
    `${distribution.sampleCount} samples`,
    `length mean ${distribution.meanWordsPerMessage.toFixed(1)} words (median ${distribution.medianWordsPerMessage.toFixed(1)}; short ${pct(distribution.lengthRates.short)}, medium ${pct(distribution.lengthRates.medium)}, long ${pct(distribution.lengthRates.long)})`,
    `fragments ${pct(distribution.fragmentRate)}, bursts ${pct(distribution.burstRate)} (mean ${distribution.averageBurstSize.toFixed(1)} units), question endings ${pct(distribution.questionEndingRate)}, follow-up questions ${pct(distribution.followUpQuestionRate)}`,
    `punctuation standard/casual/minimal ${pct(distribution.punctuationRates.standard)}/${pct(distribution.punctuationRates.casual)}/${pct(distribution.punctuationRates.minimal)}`,
    `capitalization sentence/lowercase/mixed emphasis ${pct(distribution.capitalizationRates.sentence_case)}/${pct(distribution.capitalizationRates.lowercase)}/${pct(distribution.capitalizationRates.mixed_emphasis)}`,
    `emoji in messages ${pct(distribution.emojiMessageRate)} (mean ${distribution.meanEmojiPerMessage.toFixed(2)}); slang ${pct(distribution.slangRate)}; profanity ${pct(distribution.profanityRate)}; repeated letters ${pct(distribution.repeatedLetterRate)}`,
    `humor ${pct(distribution.humorRate)}; teasing ${pct(distribution.teasingRate)}; directness ${pct(distribution.directnessRate)}; hedging ${pct(distribution.hedgingRate)}; closure ${pct(distribution.conversationalClosureRate)}`,
    `high expression amplitude — ${amplitudes}`,
    distribution.preferredEmojis.length
      ? `Most used emojis: ${distribution.preferredEmojis.map(({ emoji, count }) => `${emoji} (${count})`).join(", ")}`
      : "",
    distribution.repeatedStyleVocabulary.length
      ? `Repeated Creator vocabulary (minimum two separate samples): ${distribution.repeatedStyleVocabulary.map(({ term, rate }) => `${term} (${pct(rate)})`).join(", ")}`
      : "",
  ].filter(Boolean).join("\n- ");
}

function preferenceInstruction(preference: CreatorStylePreference) {
  const value = preference.value;
  switch (preference.key) {
    case "preferred_word": return `Prefer the Creator's word or phrase ${JSON.stringify(value)} when it fits naturally.`;
    case "avoided_word": return `Avoid the Creator-avoided word or phrase ${JSON.stringify(value)}.`;
    case "preferred_emoji": return `The Creator prefers emoji ${JSON.stringify(value)} when an emoji fits.`;
    case "avoided_emoji": return `Do not use the Creator-avoided emoji ${JSON.stringify(value)}.`;
    case "question_frequency": return `The Creator explicitly prefers ${value} use of questions.`;
    case "profanity_frequency": return `The Creator explicitly prefers ${value} profanity; never add it just to imitate a demographic style.`;
    case "slang_frequency": return `The Creator explicitly prefers ${value} slang.`;
    case "punctuation_style": return `Use ${value.replaceAll("_", " ")} punctuation when natural.`;
    case "capitalization_style": return `Use ${value.replaceAll("_", " ")} capitalization when natural.`;
    case "avoid_corporate_tone": return "Avoid corporate-sounding language and customer-service phrasing.";
  }
}

function selectInteractionDistribution(
  fingerprint: CreatorLinguisticFingerprint | null,
  message: string,
) {
  if (!fingerprint) return null;
  const contextDistribution = fingerprint.byContext[classifyLinguisticContext(message)];
  if (contextDistribution && contextDistribution.sampleCount >= MIN_INTERACTION_SAMPLES) {
    return contextDistribution;
  }
  return fingerprint.global.sampleCount >= MIN_INTERACTION_SAMPLES
    ? fingerprint.global
    : null;
}

function interactionTendencyGuidance(distribution: StyleDistribution | null) {
  if (!distribution || distribution.sampleCount < MIN_INTERACTION_SAMPLES) {
    return "Interaction tendency evidence is sparse; choose the response move from the current conversation rather than inferring a Creator habit.";
  }

  const tendencies = distribution.interactionTendencies;
  const cues: string[] = [];
  const margin = 0.2;
  if (tendencies.reactionVsExplanation.reaction - tendencies.reactionVsExplanation.explanation >= margin) {
    cues.push("A brief reaction can lead before any explanation when the moment supports it.");
  } else if (tendencies.reactionVsExplanation.explanation - tendencies.reactionVsExplanation.reaction >= margin) {
    cues.push("A direct explanation is more typical than a standalone reaction when an answer is needed.");
  }
  if (tendencies.followUpVsClosure.closure - tendencies.followUpVsClosure.followUp >= margin) {
    cues.push("Let a reply end naturally; do not add a follow-up question by default.");
  } else if (tendencies.followUpVsClosure.followUp - tendencies.followUpVsClosure.closure >= margin) {
    cues.push("A specific follow-up can fit when it genuinely advances the exchange, but it is never required.");
  }
  if (tendencies.teaseVsReassure.tease - tendencies.teaseVsReassure.reassure >= margin) {
    cues.push("Light teasing may fit a clearly playful, low-stakes moment; never use it to imply romance or dismiss distress.");
  }
  if (tendencies.pushbackVsConcede.pushback - tendencies.pushbackVsConcede.concede >= margin) {
    cues.push("A grounded challenge-back may fit playful disagreement; never contradict facts or soften a safety boundary.");
  }
  if (tendencies.acknowledgementVsChallengeBack.acknowledgement -
      tendencies.acknowledgementVsChallengeBack.challengeBack >= margin) {
    cues.push("A concise acknowledgement can stand on its own when it fits.");
  }
  if (tendencies.reactionBeforeExplanation >= 0.55) {
    cues.push("When both are useful, put an existing brief reaction before the explanation; do not add a reaction just to satisfy the pattern.");
  }

  for (const [label, conditional] of [
    ["good news", tendencies.conditionalGoodNewsReply],
    ["criticism", tendencies.conditionalCriticismReply],
  ] as const) {
    if (conditional.evidenceCount >= MIN_CONTEXT_SAMPLES) {
      cues.push(
        `For ${label}, an explicit supportive reaction appears in about ${pct(conditional.present)} of ${conditional.evidenceCount} labeled Creator replies; use only when it suits the actual message.`,
      );
    }
  }

  return cues.length > 0
    ? `Optional interaction tendencies from ${distribution.sampleCount} samples: ${cues.join(" ")}`
    : `No interaction tendency is strong enough in these ${distribution.sampleCount} samples to guide this turn.`;
}

/**
 * Realize a safe YELLOW/RED reply using only its existing words. Interaction
 * tendencies may remove an optional closing question or change burst separators;
 * they never add sentiment, facts, answers, or offline intent.
 */
export function realizeBoundedInteractionSurface({
  response,
  fingerprint,
  message,
  classification,
  preferences = [],
}: {
  response: string;
  fingerprint: CreatorLinguisticFingerprint | null;
  message: string;
  classification: "GREEN" | "YELLOW" | "RED";
  preferences?: readonly CreatorStylePreference[];
}) {
  if (classification === "GREEN" || !response.trim()) return response;
  const distribution = selectInteractionDistribution(fingerprint, message);
  if (!distribution) return response;

  let text = response.trim();
  const explicitQuestionFrequency = preferences.find(({ key }) => key === "question_frequency")?.value;
  const tendencies = distribution.interactionTendencies;
  const prefersClosure =
    tendencies.followUpVsClosure.closure >= 0.8 &&
    tendencies.askVsLeaveOpen.leaveOpen >= 0.8;
  if (prefersClosure && explicitQuestionFrequency !== "frequent") {
    const optionalQuestion = /([.!]\s+)([^.!?]*\?)\s*$/u.exec(text);
    if (optionalQuestion && /\b(?:how are you doing|how have you been|what about you|want to tell me|tell me more)\b/i
      .test(optionalQuestion[2])) {
      text = text.slice(0, optionalQuestion.index + optionalQuestion[1].length).trim();
    }
  }

  const prefersBurst = distribution.burstRate >= 0.2;
  const prefersSingleMessage = distribution.burstRate <= 0.18;
  if (prefersBurst && !text.includes("\n")) {
    const sentenceUnits = text.split(/(?<=[.!?])\s+(?=[\p{Lu}"“])/u);
    if (sentenceUnits.length > 1) return sentenceUnits.join("\n");

    const contrast = /^(.+?),\s+(?=(?:not|but)\b)(.+)$/iu.exec(text);
    if (contrast) return `${contrast[1]},\n${contrast[2]}`;
  }
  if (prefersSingleMessage && text.includes("\n")) {
    return text.split(/\r?\n+/).map((unit) => unit.trim()).filter(Boolean).join(" ");
  }
  return text;
}

export function isValidCreatorStylePreference(
  key: unknown,
  value: unknown,
): key is CreatorStylePreferenceKey {
  if (typeof key !== "string" || !creatorStylePreferenceKeys.includes(key as CreatorStylePreferenceKey)) return false;
  if (typeof value !== "string" || !value.trim() || value.length > 60 || /[\r\n]/.test(value)) return false;
  const normalized = value.trim();
  if (["preferred_word", "avoided_word"].includes(key)) return /^[\p{L}\p{M}\s'’_-]+$/u.test(normalized);
  if (["preferred_emoji", "avoided_emoji"].includes(key)) return /\p{Extended_Pictographic}/u.test(normalized);
  if (["question_frequency", "profanity_frequency", "slang_frequency"].includes(key)) {
    return ["rare", "occasional", "frequent"].includes(normalized);
  }
  if (key === "punctuation_style") return ["standard", "casual", "minimal"].includes(normalized);
  if (key === "capitalization_style") {
    return ["sentence_case", "lowercase", "mixed_emphasis"].includes(normalized);
  }
  return key === "avoid_corporate_tone" && normalized === "yes";
}

export function buildCreatorLinguisticGuidance({
  fingerprint,
  preferences,
  message,
  relationshipStage,
}: {
  fingerprint: CreatorLinguisticFingerprint | null;
  preferences: readonly CreatorStylePreference[];
  message: string;
  relationshipStage: RelationshipStage;
}) {
  const context = classifyLinguisticContext(message);
  const contextDistribution = fingerprint?.byContext[context];
  const stageDistribution = fingerprint?.byRelationshipStage[relationshipStage];
  const useContext = contextDistribution && contextDistribution.sampleCount >= MIN_CONTEXT_SAMPLES;
  const useStage = stageDistribution && stageDistribution.sampleCount >= MIN_CONTEXT_SAMPLES;
  const interactionDistribution = selectInteractionDistribution(fingerprint, message);
  const explicitPreferences = preferences.map(preferenceInstruction);
  const syntheticOnly = fingerprint !== null &&
    fingerprint.sourceCounts.syntheticDevFixtures === fingerprint.sampleCount;
  const evidenceSummary = fingerprint
    ? [
        fingerprint.sourceCounts.creatorProvided > 0
          ? `${fingerprint.sourceCounts.creatorProvided} Creator-provided samples`
          : "",
        fingerprint.sourceCounts.observedHumanReplies > 0
          ? `${fingerprint.sourceCounts.observedHumanReplies} observed human Creator replies`
          : "",
        fingerprint.sourceCounts.calibrationEvidence > 0
          ? `${fingerprint.sourceCounts.calibrationEvidence} Creator calibration samples`
          : "",
        fingerprint.sourceCounts.syntheticDevFixtures > 0
          ? `${fingerprint.sourceCounts.syntheticDevFixtures} synthetic development-only fixture samples`
          : "",
      ].filter(Boolean).join("; ")
    : "";

  const parts = [
    "Creator Linguistic Fingerprint (expression evidence only; never authority for facts, sentiment, permission, or offline intent):",
  ];
  if (fingerprint) {
    parts.push(
      `- Evidence: ${evidenceSummary}; confidence ${fingerprint.confidence}.`,
      `- Global style distribution:\n- ${summary(fingerprint.global)}`,
      useContext
        ? `- Context-specific ${context} distribution (${contextDistribution.sampleCount} samples; minimum ${MIN_CONTEXT_SAMPLES}):\n- ${summary(contextDistribution)}`
        : `- Context-specific ${context} evidence is sparse (${contextDistribution?.sampleCount ?? 0} samples; minimum ${MIN_CONTEXT_SAMPLES}); use the global distribution.`,
      useStage
        ? `- Relationship-stage ${relationshipStage} style distribution (${stageDistribution.sampleCount} samples; minimum ${MIN_CONTEXT_SAMPLES}):\n- ${summary(stageDistribution)}`
        : `- Relationship-stage ${relationshipStage} evidence is sparse (${stageDistribution?.sampleCount ?? 0} samples; minimum ${MIN_CONTEXT_SAMPLES}); use the global distribution.`,
    );
  } else {
    parts.push("- No Creator-authored samples have been collected; use plain natural wording without demographic assumptions.");
  }
  if (syntheticOnly) {
    parts.push("- This is a synthetic development-only style fixture, not evidence about a real Creator. Use it only to compare expression; never treat its sample content as real Creator facts, memories, or sentiment.");
  }
  const calibrationTagLabels: Record<CalibrationStyleTag, string> = {
    short_replies: "short replies",
    more_context: "more context",
    reaction_first: "reacting before explaining",
    follow_up_questions: "follow-up questions",
    leaves_space: "leaving conversational space",
    playful_pushback: "playful pushback",
    warm_reassurance: "warm reassurance",
    high_emphasis: "high emphasis",
    emoji_friendly: "emoji use",
    casual_punctuation: "casual punctuation",
    plain_directness: "plain, direct wording",
  };
  const positiveSignals = Object.entries(fingerprint?.calibrationSignals.positive ?? {})
    .filter((entry): entry is [CalibrationStyleTag, number] => typeof entry[1] === "number" && entry[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => calibrationTagLabels[tag]);
  const negativeSignals = Object.entries(fingerprint?.calibrationSignals.negative ?? {})
    .filter((entry): entry is [CalibrationStyleTag, number] => typeof entry[1] === "number" && entry[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([tag]) => calibrationTagLabels[tag]);
  if (positiveSignals.length > 0) {
    parts.push(`- Creator-selected calibration tendencies (expression only): ${positiveSignals.join(", ")}.`);
  }
  if (negativeSignals.length > 0) {
    parts.push(`- Creator-rejected calibration tendencies (expression only; do not imitate these response shapes): ${negativeSignals.join(", ")}.`);
  }
  parts.push(
    `- Priority: explicit Creator style preferences > actual Creator-authored evidence > the active isolated A/B style fixture > relationship/context adaptation > Persona > seeded/demo or demographic cold-start priors. Actual samples override any seeded demo Expression DNA. Once at least ${MIN_CONTEXT_SAMPLES} samples from actual Creator messages exist, do not rely on demographic style assumptions.`,
    "- These are distributions, not fixed rules. A single unusual sample is weak evidence; follow the current conversational moment when the Creator's evidence is sparse.",
    "- Expression amplitude is independent from sentiment authority. Never let excitement, affection, teasing, annoyance, or surprise intensity create or strengthen a sentiment claim.",
    `- Expression context inferred for this message: ${context}.`,
     `- Interaction tendencies (lightweight, Creator-authored replies only): ${JSON.stringify(fingerprint?.global.interactionTendencies ?? null)}.`,
    `- ${interactionTendencyGuidance(interactionDistribution)}`,
    "- Interaction tendencies guide optional expression only. They never authorize facts, sentiment, flirtation, permissions, answers blocked by YELLOW/RED, or offline commitments.",
  );
  if (explicitPreferences.length > 0) {
    parts.push(`- Explicit Creator preferences (override inferred tendencies):\n- ${explicitPreferences.join("\n- ")}`);
  }
  return parts.join("\n");
}