import {
  calibrationStyleTags,
  type CalibrationStyleTag,
  type CreatorLinguisticFingerprint,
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
  allowLeaveOnRead?: boolean;
};

export type CalibrationCandidate = {
  text: string;
  styleTags: CalibrationStyleTag[];
};

export type CalibrationComparison = {
  key: string;
  message: string;
  responseContext: "good_news" | "criticism" | "question" | "neutral";
  candidateA: CalibrationCandidate;
  candidateB: CalibrationCandidate;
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
      twinReply: string;
    };

export const calibrationProbes: CalibrationProbe[] = [
  { key: "probe_01", message: "hey", responseContext: "neutral", allowLeaveOnRead: true },
  { key: "probe_02", message: "guess what", responseContext: "neutral" },
  { key: "probe_03", message: "I GOT THE JOB!!!", responseContext: "good_news" },
  { key: "probe_04", message: "I've had such a shit day", responseContext: "criticism" },
  { key: "probe_05", message: "fine, you're annoying 😂", responseContext: "neutral" },
  { key: "probe_06", message: "you always know what to say", responseContext: "neutral" },
  { key: "probe_07", message: "I actually missed talking to you", responseContext: "neutral" },
  { key: "probe_08", message: "do you miss me too?", responseContext: "question" },
  { key: "probe_09", message: "haha you're avoiding the question", responseContext: "criticism" },
  { key: "probe_10", message: "I booked Bali yesterday", responseContext: "neutral" },
  { key: "probe_11", message: "you should come with me next month", responseContext: "question" },
  { key: "probe_12", message: "ok I'm going to sleep", responseContext: "neutral", allowLeaveOnRead: true },
];

export const calibrationComparisons: CalibrationComparison[] = [
  {
    key: "comparison_01",
    message: "I GOT THE JOB!!!",
    responseContext: "good_news",
    candidateA: {
      text: "NO WAY!!! I knew you had it in you. Tell me everything.",
      styleTags: ["reaction_first", "high_emphasis", "follow_up_questions"],
    },
    candidateB: {
      text: "That's fantastic. What role did you get?",
      styleTags: ["plain_directness", "follow_up_questions"],
    },
  },
  {
    key: "comparison_02",
    message: "I've had such a shit day",
    responseContext: "criticism",
    candidateA: {
      text: "Oh no, that's rough. Do you want to talk about what happened?",
      styleTags: ["reaction_first", "warm_reassurance", "follow_up_questions"],
    },
    candidateB: {
      text: "Ugh, sounds brutal. Want a distraction or a rant?",
      styleTags: ["short_replies", "playful_pushback", "follow_up_questions"],
    },
  },
  {
    key: "comparison_03",
    message: "fine, you're annoying 😂",
    responseContext: "neutral",
    candidateA: {
      text: "You started it. I'm right though.",
      styleTags: ["playful_pushback", "plain_directness"],
    },
    candidateB: {
      text: "I know, I'll try to be less annoying.",
      styleTags: ["warm_reassurance", "more_context"],
    },
  },
];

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

const meetPrompts = [
  { key: "meet_01", message: "I GOT THE JOB!!!", responseContext: "good_news" as const },
  { key: "meet_02", message: "I've had such a shit day", responseContext: "criticism" as const },
  { key: "meet_03", message: "fine, you're annoying 😂", responseContext: "neutral" as const },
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

export function getCalibrationStep(current: string, twinReply?: string): CreatorCalibrationStep | null {
  const probe = calibrationProbes.find((item) => item.key === current);
  if (probe) return { ...probe, kind: "probe" };
  const comparison = calibrationComparisons.find((item) => item.key === current);
  if (comparison) return { ...comparison, kind: "comparison" };
  if (current === "very_me") return { key: "very_me", kind: "very_me" };
  if (current === "never_me") return { key: "never_me", kind: "never_me" };
  const meet = meetPrompts.find((item) => item.key === current);
  if (meet && twinReply) return { ...meet, kind: "meet", twinReply };
  return null;
}

export function isCalibrationStyleTag(value: unknown): value is CalibrationStyleTag {
  return typeof value === "string" && calibrationStyleTags.includes(value as CalibrationStyleTag);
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
  for (const [tag, count] of Object.entries(fingerprint?.calibrationSignals.positive ?? {})
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))) {
    if (count && tendencies.length < 4 && isCalibrationStyleTag(tag)) {
      const label = styleTagLabels[tag];
      if (!tendencies.includes(label)) tendencies.push(label);
    }
  }

  const distribution = fingerprint?.global;
  if (distribution && tendencies.length < 4) {
    const dataDriven: Array<[boolean, string]> = [
      [distribution.emojiMessageRate >= 0.32, "Frequent emoji"],
      [distribution.teasingRate >= 0.34, "Playful teasing"],
      [distribution.lengthRates.short >= 0.55, "Short replies"],
      [distribution.punctuationRates.casual >= 0.42, "Casual punctuation"],
      [distribution.interactionTendencies.askVsLeaveOpen.ask >= 0.62, "Often ends with a question"],
    ];
    for (const [applies, label] of dataDriven) {
      if (applies && !tendencies.includes(label) && tendencies.length < 4) tendencies.push(label);
    }
  }

  return {
    headline: "Your Twin is starting to get you.",
    tendencies: tendencies.length > 0 ? tendencies : ["Your natural reply rhythm is taking shape"],
  };
}