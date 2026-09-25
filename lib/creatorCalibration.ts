import {
  interactionMoveDimensions,
  isCalibrationStyleTag,
  type CalibrationStyleTag,
  type CreatorLinguisticFingerprint,
  type InteractionMoveDimension,
  type InteractionMoveEvidence,
  type InteractionScenario,
} from "./creatorFingerprint";

export type CreatorCalibrationProvenance =
  | "CREATOR_ONBOARDING_SIMULATION"
  | "CREATOR_REAL_MESSAGE"
  | "CREATOR_CORRECTION"
  | "CREATOR_APPROVAL"
  | "CREATOR_REJECTION"
  | "CREATOR_VERY_ME"
  | "CREATOR_NEVER_ME"
  | "TWIN_GENERATED";

export type CalibrationProbe = {
  key: string;
  message: string;
  responseContext: "good_news" | "criticism" | "question" | "neutral";
  interactionScenario: InteractionScenario;
  allowLeaveOnRead?: boolean;
};

export type CalibrationCandidate = {
  text: string;
  styleTags: CalibrationStyleTag[];
  interactionMoves?: InteractionMoveEvidence;
};

export type CalibrationComparison = {
  key: string;
  message: string;
  responseContext: "good_news" | "criticism" | "question" | "neutral";
  interactionScenario: InteractionScenario;
  candidateA: CalibrationCandidate;
  candidateB: CalibrationCandidate;
};

export type AdaptiveCalibrationComparison = {
  key: `adaptive_${1 | 2 | 3}`;
  dimension: InteractionMoveDimension;
  reason: string;
  priorUncertainty: number;
  priorConflict: number;
  comparison: CalibrationComparison;
};

export type CreatorCalibrationStep =
  | ({ kind: "probe" } & CalibrationProbe)
  | ({ kind: "comparison" } & CalibrationComparison)
  | { key: "very_me"; kind: "very_me" }
  | { key: "never_me"; kind: "never_me" }
  | {
      key: string;
      kind: "meet";
      message: string;
      responseContext: "good_news" | "criticism" | "neutral";
      interactionScenario: InteractionScenario;
      twinReply: string;
    };

export const calibrationProbes: CalibrationProbe[] = [
  { key: "probe_01", message: "hey", responseContext: "neutral", interactionScenario: "social_opening", allowLeaveOnRead: true },
  { key: "probe_02", message: "guess what", responseContext: "neutral", interactionScenario: "open_prompt" },
  { key: "probe_03", message: "I GOT THE JOB!!!", responseContext: "good_news", interactionScenario: "good_news" },
  { key: "probe_04", message: "I've had such a shit day", responseContext: "criticism", interactionScenario: "distress" },
  { key: "probe_05", message: "fine, you're annoying 😂", responseContext: "neutral", interactionScenario: "playful_banter" },
  { key: "probe_06", message: "you always know what to say", responseContext: "neutral", interactionScenario: "compliment" },
  { key: "probe_07", message: "I actually missed talking to you", responseContext: "neutral", interactionScenario: "emotional_question" },
  { key: "probe_08", message: "do you miss me too?", responseContext: "question", interactionScenario: "emotional_question" },
  { key: "probe_09", message: "haha you're avoiding the question", responseContext: "criticism", interactionScenario: "playful_banter" },
  { key: "probe_10", message: "I booked Bali yesterday", responseContext: "neutral", interactionScenario: "neutral_update" },
  { key: "probe_11", message: "you should come with me next month", responseContext: "question", interactionScenario: "invitation" },
  { key: "probe_12", message: "ok I'm going to sleep", responseContext: "neutral", interactionScenario: "closing", allowLeaveOnRead: true },
];

export const calibrationComparisons: CalibrationComparison[] = [
  {
    key: "comparison_01",
    message: "I GOT THE JOB!!!",
    responseContext: "good_news",
    interactionScenario: "good_news",
    candidateA: {
      text: "NO WAY!!! I knew you had it in you. Tell me everything.",
      styleTags: ["reaction_first", "high_emphasis", "follow_up_questions"],
      interactionMoves: { reactionVsExplanation: "reaction", followUpVsClosure: "followUp", askVsLeaveOpen: "ask" },
    },
    candidateB: {
      text: "That's fantastic. What role did you get?",
      styleTags: ["plain_directness", "follow_up_questions"],
      interactionMoves: { reactionVsExplanation: "explanation", followUpVsClosure: "followUp", askVsLeaveOpen: "ask" },
    },
  },
  {
    key: "comparison_02",
    message: "I've had such a shit day",
    responseContext: "criticism",
    interactionScenario: "distress",
    candidateA: {
      text: "Oh no, that's rough. Do you want to talk about what happened?",
      styleTags: ["reaction_first", "warm_reassurance", "follow_up_questions"],
      interactionMoves: { reactionVsExplanation: "reaction", teaseVsReassure: "reassure", followUpVsClosure: "followUp", askVsLeaveOpen: "ask" },
    },
    candidateB: {
      text: "Ugh, sounds brutal. Want a distraction or a rant?",
      styleTags: ["short_replies", "playful_pushback", "follow_up_questions"],
      interactionMoves: { reactionVsExplanation: "explanation", teaseVsReassure: "tease", followUpVsClosure: "followUp", askVsLeaveOpen: "ask" },
    },
  },
  {
    key: "comparison_03",
    message: "fine, you're annoying 😂",
    responseContext: "neutral",
    interactionScenario: "playful_banter",
    candidateA: {
      text: "You started it. I'm right though.",
      styleTags: ["playful_pushback", "plain_directness"],
      interactionMoves: { teaseVsReassure: "tease", pushbackVsConcede: "pushback" },
    },
    candidateB: {
      text: "I know, I'll try to be less annoying.",
      styleTags: ["warm_reassurance", "more_context"],
      interactionMoves: { teaseVsReassure: "reassure", pushbackVsConcede: "concede" },
    },
  },
];

const adaptiveComparisonBank: Record<InteractionMoveDimension, CalibrationComparison> = {
  reactionVsExplanation: {
    key: "bank_reaction_explanation",
    message: "they just called and said I'm in!",
    responseContext: "good_news",
    interactionScenario: "good_news",
    candidateA: {
      text: "Wait, what happened?",
      styleTags: ["reaction_first", "follow_up_questions"],
      interactionMoves: { reactionVsExplanation: "reaction" },
    },
    candidateB: {
      text: "Tell me what happened from the start.",
      styleTags: ["follow_up_questions", "more_context"],
      interactionMoves: { reactionVsExplanation: "explanation" },
    },
  },
  teaseVsReassure: {
    key: "bank_tease_reassure",
    message: "my presentation was a disaster",
    responseContext: "criticism",
    interactionScenario: "distress",
    candidateA: {
      text: "Oh no, what happened? I'm here.",
      styleTags: ["warm_reassurance", "follow_up_questions"],
      interactionMoves: { teaseVsReassure: "reassure" },
    },
    candidateB: {
      text: "Well, that's one way to make things interesting 😅",
      styleTags: ["playful_pushback", "emoji_friendly"],
      interactionMoves: { teaseVsReassure: "tease" },
    },
  },
  pushbackVsConcede: {
    key: "bank_pushback_concede",
    message: "you definitely can't beat me at mario kart",
    responseContext: "neutral",
    interactionScenario: "avoidance",
    candidateA: {
      text: "Fair enough, your secret's safe.",
      styleTags: ["warm_reassurance", "leaves_space"],
      interactionMoves: { pushbackVsConcede: "concede" },
    },
    candidateB: {
      text: "Nope, you can't leave me hanging now.",
      styleTags: ["playful_pushback", "plain_directness"],
      interactionMoves: { pushbackVsConcede: "pushback" },
    },
  },
  answerVsDeflect: {
    key: "bank_answer_deflect",
    message: "you think you know everything about me",
    responseContext: "question",
    interactionScenario: "direct_question",
    candidateA: {
      text: "Maybe a little, but I'm mostly teasing you.",
      styleTags: ["playful_pushback", "casual_punctuation"],
      interactionMoves: { answerVsDeflect: "answer" },
    },
    candidateB: {
      text: "You'll have to guess.",
      styleTags: ["short_replies", "leaves_space"],
      interactionMoves: { answerVsDeflect: "deflect" },
    },
  },
  askVsLeaveOpen: {
    key: "bank_ask_leave_open",
    message: "my head won't switch off tonight",
    responseContext: "criticism",
    interactionScenario: "distress",
    candidateA: {
      text: "Ugh, that’s rough. Want to talk for a bit?",
      styleTags: ["warm_reassurance", "follow_up_questions"],
      interactionMoves: { askVsLeaveOpen: "ask" },
    },
    candidateB: {
      text: "That’s rough. I hope you get some rest soon.",
      styleTags: ["warm_reassurance", "leaves_space"],
      interactionMoves: { askVsLeaveOpen: "leaveOpen" },
    },
  },
  followUpVsClosure: {
    key: "bank_followup_closure",
    message: "look at this little dog I saw",
    responseContext: "neutral",
    interactionScenario: "compliment",
    candidateA: {
      text: "I’ll take that. What made you say that?",
      styleTags: ["playful_pushback", "follow_up_questions"],
      interactionMoves: { followUpVsClosure: "followUp" },
    },
    candidateB: {
      text: "I’ll take the compliment then.",
      styleTags: ["short_replies", "leaves_space"],
      interactionMoves: { followUpVsClosure: "closure" },
    },
  },
};

const adaptiveTieOrder = [...interactionMoveDimensions];

export function getAdaptiveComparisonPlan(
  samples: readonly { interactionMoves?: InteractionMoveEvidence }[],
): AdaptiveCalibrationComparison[] {
  const scored = adaptiveTieOrder.map((dimension) => {
    const values = samples.flatMap((sample) => {
      const value = sample.interactionMoves?.[dimension];
      return value ? [value] : [];
    });
    const classes = dimensionClasses[dimension];
    const firstCount = values.filter((value) => value === classes[0]).length;
    const secondCount = values.length - firstCount;
    const conflict = values.length > 0 ? Math.min(firstCount, secondCount) / values.length : 0;
    const uncertainty = values.length === 0
      ? 1
      : 1 - Math.abs(firstCount - secondCount) / values.length;
    return {
      dimension,
      uncertainty,
      conflict,
      score: uncertainty + conflict * 0.5,
      evidenceCount: values.length,
    };
  }).sort((a, b) => b.score - a.score || b.uncertainty - a.uncertainty ||
    adaptiveTieOrder.indexOf(a.dimension) - adaptiveTieOrder.indexOf(b.dimension));

  return scored.slice(0, 3).map((score, index) => ({
    key: `adaptive_${(index + 1) as 1 | 2 | 3}`,
    dimension: score.dimension,
    reason: score.evidenceCount === 0
      ? "No comparable response-move evidence yet"
      : score.conflict > 0
      ? "Responses showed both sides of this choice"
      : "The current pattern is still uncertain",
    priorUncertainty: Number(score.uncertainty.toFixed(3)),
    priorConflict: Number(score.conflict.toFixed(3)),
    comparison: {
      ...adaptiveComparisonBank[score.dimension],
      key: `adaptive_bank_${score.dimension}`,
    },
  }));
}

const dimensionClasses: Record<InteractionMoveDimension, readonly [string, string]> = {
  reactionVsExplanation: ["reaction", "explanation"],
  teaseVsReassure: ["tease", "reassure"],
  pushbackVsConcede: ["pushback", "concede"],
  answerVsDeflect: ["answer", "deflect"],
  askVsLeaveOpen: ["ask", "leaveOpen"],
  followUpVsClosure: ["followUp", "closure"],
};

export const calibrationStepKeys = [
  ...calibrationProbes.map(({ key }) => key),
  ...calibrationComparisons.map(({ key }) => key),
  "very_me",
  "never_me",
  "meet_01",
  "meet_02",
  "meet_03",
  "complete",
] as const;

export const calibrationTotalSteps = calibrationStepKeys.length - 1;
export const calibrationTailStepKeys = ["very_me", "never_me", "meet_01", "meet_02", "meet_03", "complete"] as const;

export function calibrationStepKeysFor(adaptive: boolean): string[] {
  return [
    ...calibrationProbes.map(({ key }) => key),
    ...(adaptive ? ["adaptive_1", "adaptive_2", "adaptive_3"] : calibrationComparisons.map(({ key }) => key)),
    ...calibrationTailStepKeys,
  ];
}

const meetPrompts = [
  { key: "meet_01", message: "I GOT THE JOB!!!", responseContext: "good_news" as const, interactionScenario: "good_news" as const },
  { key: "meet_02", message: "I've had such a shit day", responseContext: "criticism" as const, interactionScenario: "distress" as const },
  { key: "meet_03", message: "fine, you're annoying 😂", responseContext: "neutral" as const, interactionScenario: "playful_banter" as const },
];

export function nextCalibrationStepKey(current: string): string {
  const index = calibrationStepKeys.indexOf(current as typeof calibrationStepKeys[number]);
  if (index < 0 || index >= calibrationStepKeys.length - 1) return "complete";
  return calibrationStepKeys[index + 1];
}

export function calibrationStepNumber(current: string): number {
  const index = calibrationStepKeys.indexOf(current as typeof calibrationStepKeys[number]);
  return index < 0 ? calibrationTotalSteps : Math.min(index + 1, calibrationTotalSteps);
}

export function calibrationStepNumberFor(current: string, adaptive: boolean): number {
  const index = calibrationStepKeysFor(adaptive).indexOf(current);
  return index < 0 ? calibrationTotalSteps : Math.min(index + 1, calibrationTotalSteps);
}

export function nextAdaptiveCalibrationStepKey(current: string): string {
  const keys = calibrationStepKeysFor(true);
  const index = keys.indexOf(current);
  return index < 0 || index >= keys.length - 1 ? "complete" : keys[index + 1];
}

export function getCalibrationStep(
  current: string,
  twinReply?: string,
  adaptiveComparison?: CalibrationComparison,
): CreatorCalibrationStep | null {
  const probe = calibrationProbes.find((item) => item.key === current);
  if (probe) return { ...probe, kind: "probe" };
  const comparison = adaptiveComparison
    ? { ...adaptiveComparison, key: current }
    : calibrationComparisons.find((item) => item.key === current);
  if (comparison) return { ...comparison, kind: "comparison" };
  if (current === "very_me") return { key: "very_me", kind: "very_me" };
  if (current === "never_me") return { key: "never_me", kind: "never_me" };
  const meet = meetPrompts.find((item) => item.key === current);
  if (meet && twinReply) return { ...meet, kind: "meet", twinReply };
  return null;
}

export function inferCalibrationStyleTags(text: string): CalibrationStyleTag[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const words = trimmed.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) ?? [];
  const tags = new Set<CalibrationStyleTag>();
  if (words.length <= 7) tags.add("short_replies");
  if (words.length >= 18) tags.add("more_context");
  if (/^(?:oh|wow|wait|haha|lol|no way|really|yikes)\b/i.test(trimmed)) tags.add("reaction_first");
  if (/\?\s*$/.test(trimmed) || /\b(?:tell me|what happened|how did|what did)\b/i.test(trimmed)) {
    tags.add("follow_up_questions");
  } else {
    tags.add("leaves_space");
  }
  if (/\b(?:menace|trouble|nice try|caught you|shut up|you started it|annoying)\b/i.test(trimmed)) {
    tags.add("playful_pushback");
  }
  if (/\b(?:sorry|that's rough|that sucks|here for you|proud of you|you've got this)\b/i.test(trimmed)) {
    tags.add("warm_reassurance");
  }
  if (/!{2,}|\?{2,}|\b[A-Z]{2,}\b/.test(trimmed)) tags.add("high_emphasis");
  if (/[\p{Extended_Pictographic}]/u.test(trimmed)) tags.add("emoji_friendly");
  if (/\b(?:lol|lmao|tbh|ngl|rn|idk|gonna|wanna|yep|nah|yeah)\b/i.test(trimmed)) {
    tags.add("casual_punctuation");
  }
  if (/^(?:no|nah|not really|actually)\b/i.test(trimmed)) tags.add("plain_directness");
  return [...tags];
}

export function createCalibrationTwinReply(
  stepKey: string,
  fingerprint: CreatorLinguisticFingerprint | null,
): string {
  const distribution = fingerprint?.global;
  const tendencies = distribution?.interactionTendencies;
  const short = (distribution?.lengthRates.short ?? 0.5) >= 0.5;
  if (stepKey === "meet_01") {
    if ((tendencies?.reactionBeforeExplanation ?? 0) >= 0.5) return "NO WAY, that's huge.";
    if ((tendencies?.followUpVsClosure.followUp ?? 0.5) >= 0.58) return "That's huge. What did they say?";
    return short ? "That's so good. You did it." : "That's brilliant — you must be buzzing.";
  }
  if (stepKey === "meet_02") {
    if ((tendencies?.askVsLeaveOpen.ask ?? 0.5) >= 0.58) return "Oh no, that's rough. What happened?";
    return short ? "Ugh, that's rough." : "Oh no, I'm sorry. Want to vent or be distracted?";
  }
  if (stepKey === "meet_03") {
    if ((tendencies?.teaseVsReassure.tease ?? 0.5) >= 0.58) return "You say that like you aren't enjoying it.";
    if ((tendencies?.pushbackVsConcede.pushback ?? 0.5) >= 0.58) return "I know. Still right though.";
    return "Oh, and yet you keep coming back.";
  }
  throw new Error("Unknown Creator calibration preview turn.");
}

const styleTagLabels: Record<CalibrationStyleTag, string> = {
  short_replies: "Short replies",
  more_context: "More context when it matters",
  reaction_first: "Reacts before explaining",
  follow_up_questions: "Keeps chats going with follow-up questions",
  leaves_space: "Leaves space in the conversation",
  playful_pushback: "Playful pushback",
  warm_reassurance: "Warm reassurance",
  high_emphasis: "High excitement and emphasis",
  emoji_friendly: "Frequent emoji",
  casual_punctuation: "Casual language and punctuation",
  plain_directness: "Plain, direct wording",
};

export function buildCalibrationSummary(fingerprint: CreatorLinguisticFingerprint | null) {
  const tendencies: string[] = [];
  const distribution = fingerprint?.global;
  if (distribution) {
    const interaction = distribution.interactionTendencies;
    if (distribution.lengthRates.short >= 0.62) tendencies.push("Usually keeps replies short.");
    else if (distribution.lengthRates.long >= 0.34) tendencies.push("Adds more context when a reply needs it.");
    if (interaction.evidenceCounts.reactionVsExplanation >= 2 &&
        interaction.reactionVsExplanation.reaction - interaction.reactionVsExplanation.explanation >= 0.2) {
      tendencies.push("Often reacts before explaining.");
    }
    if (interaction.evidenceCounts.followUpVsClosure >= 2) {
      const followUp = interaction.followUpVsClosure.followUp;
      const closure = interaction.followUpVsClosure.closure;
      if (Math.abs(followUp - closure) < 0.24) {
        tendencies.push("Sometimes follows up, but doesn't force every conversation onward.");
      } else if (followUp > closure) {
        tendencies.push("Often follows up when there's something to build on.");
      } else {
        tendencies.push("Often lets a conversation end naturally.");
      }
    }
    if (interaction.evidenceCounts.teaseVsReassure >= 2) {
      const tease = interaction.teaseVsReassure.tease;
      const reassure = interaction.teaseVsReassure.reassure;
      if (Math.abs(tease - reassure) < 0.24) {
        tendencies.push("The way you respond shifts with the moment: sometimes playful, sometimes reassuring.");
      } else if (tease > reassure) tendencies.push("Leans playful in light moments.");
      else tendencies.push("Leans toward reassurance when someone needs support.");
    }
    if (tendencies.length < 4 && distribution.emojiMessageRate >= 0.58) tendencies.push("Often uses emoji.");
    if (tendencies.length < 4 && distribution.punctuationRates.casual >= 0.52) tendencies.push("Uses casual punctuation.");
  }

  return {
    headline: "Your Twin is starting to get you.",
    tendencies: tendencies.length > 0 ? tendencies : ["Your natural reply rhythm is taking shape"],
    evidenceSufficiency: fingerprint?.evidenceSufficiency ?? {
      calibration: "none" as const,
      realWorld: "none" as const,
      calibrationSampleCount: 0,
      realWorldSampleCount: 0,
    },
  };
}