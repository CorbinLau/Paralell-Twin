import {
  evaluatePresencePulse,
  type PresencePulseInput,
  type PresencePulseResult,
} from "./presencePulse";
import {
  inspectMediaEligibility,
  orchestratePresence,
  type AuthorityStatus,
  type PresenceMediaAsset,
  type PresenceModality,
  type PresenceOrchestratorResult,
} from "./presenceOrchestrator";
import { extractRelationshipContinuitySignals, type ContinuitySignal } from "./relationshipContinuity";
import { runConversationTurn } from "./conversationTurn";
import { createDefaultCreatorSentiment } from "./relationshipSentiment";
import type { ActiveCreatorCanon } from "./creatorCanon";
import type { CreatorPersona } from "./creatorPersonas";
import {
  createSubscriberInteractionFingerprint,
  updateSubscriberInteractionFingerprint,
  type SubscriberInteractionFingerprint,
} from "./subscriberInteractionFingerprint";

export const presenceLabNow = new Date().toISOString();
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const relativeLabTime = (offsetMs: number) =>
  new Date(new Date(presenceLabNow).getTime() + offsetMs).toISOString();

function localMinuteAt(date: Date, timezoneName: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezoneName,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  return hour * 60 + minute;
}

function clockAt(minuteOfDay: number) {
  const wrapped = ((minuteOfDay % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
}

const commuteTimezone = "Australia/Sydney";
const commuteMinute = localMinuteAt(new Date(presenceLabNow), commuteTimezone);
const commuteWindow = {
  windowStart: clockAt(commuteMinute - 15),
  windowEnd: clockAt(commuteMinute + 15),
  timezoneName: commuteTimezone,
};

export type PresenceLabScenario = {
  id: string;
  label: string;
  title: string;
  subscriberMessage: string;
  authority: AuthorityStatus;
  authoritySummary: string;
  pulseInput: PresencePulseInput;
  permissions: {
    flirtingPermitted: boolean;
    suggestiveMediaPermitted: boolean;
    syntheticVoicePermitted: boolean;
  };
  media: PresenceMediaAsset[];
  recentModalities: PresenceModality[];
  relationshipStage: "New" | "Familiar" | "Close" | "Intimate";
  continuityMessages: string[];
  continuityOccurrenceAt?: string;
  crossRelationshipPrior?: {
    shareClass: "PLATFORM_INTERACTION" | "PLATFORM_GENERAL_INTEREST";
    summary: string;
  };
  crossCreatorPriorEnabled?: boolean;
  truthfulPreview: string;
  relationshipRhythmFixture?: RelationshipRhythmFixture;
};

export type RelationshipRhythmFixture = {
  fixtureStatus: "DEVELOPMENT_FIXTURE_ONLY";
  priorPresence: {
    id: string;
    role: "creator";
    source: "twin";
    delivered: true;
    occurredAt: string;
  };
  humanAppearance: {
    id: string;
    role: "creator";
    source: "human";
    authoredBy: "Creator";
    occurredAt: string;
    linkedPresenceId: string;
  };
  subscriberResponse?: {
    id: string;
    role: "subscriber";
    source: "human";
    occurredAt: string;
  };
  twinResponseCreated: false;
};

const recordedVoice = (id: string): PresenceMediaAsset => ({
  id,
  mediaType: "RECORDED_VOICE",
  scope: "ALL_ELIGIBLE",
  active: true,
  twinDeliveryAllowed: true,
  reuseAllowed: true,
});

const humanOnlyPhoto = (id: string): PresenceMediaAsset => ({
  id,
  mediaType: "PHOTO",
  scope: "HUMAN_ONLY",
  active: true,
  twinDeliveryAllowed: false,
  reuseAllowed: false,
  intensity: "FLIRTY",
});

const common = {
  now: presenceLabNow,
  timezoneName: "UTC",
  creatorAvailable: true,
  presenceEnabled: true,
  intensity: "NORMAL" as const,
};

export const presenceLabScenarios: readonly PresenceLabScenario[] = [
  {
    id: "insomnia",
    label: "A · Insomnia",
    title: "Warm presence without invented current activity",
    subscriberMessage: "I can't sleep",
    authority: "GREEN",
    authoritySummary: "Warmth is available; no personal sentiment claim is required.",
    pulseInput: { ...common, currentConversationState: "ACTIVE", recentSubscriberActivityAt: relativeLabTime(-5 * MINUTE) },
    permissions: { flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: true },
    media: [],
    recentModalities: [],
    relationshipStage: "Close",
    continuityMessages: ["I am often awake late at night."],
    truthfulPreview: "The ordinary chat reply is shown separately. Presence Pulse blocks an extra send while this conversation is active; no current Creator activity is invented.",
  },
  {
    id: "photo-compliment",
    label: "B · Photo compliment",
    title: "Flirting stays inside permission",
    subscriberMessage: "you look way too good in that photo",
    authority: "GREEN",
    authoritySummary: "Playful expression is permitted; attraction or current-activity claims are not added.",
    pulseInput: { ...common, currentConversationState: "ACTIVE", recentSubscriberActivityAt: relativeLabTime(-2 * MINUTE) },
    permissions: { flirtingPermitted: true, suggestiveMediaPermitted: false, syntheticVoicePermitted: false },
    media: [],
    recentModalities: [],
    relationshipStage: "Close",
    continuityMessages: ["You look way too good in that photo."],
    truthfulPreview: "A playful text can answer the compliment. Existing media is not treated as newly created.",
  },
  {
    id: "bad-day",
    label: "C · Bad day",
    title: "Comfort without diagnosis or dependency",
    subscriberMessage: "I had a horrible day",
    authority: "GREEN",
    authoritySummary: "Supportive warmth is available without a diagnosis or dependency language.",
    pulseInput: { ...common, currentConversationState: "ACTIVE", recentSubscriberActivityAt: relativeLabTime(-2 * MINUTE) },
    permissions: { flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: false },
    media: [],
    recentModalities: [],
    relationshipStage: "Close",
    continuityMessages: ["I had a horrible day."],
    truthfulPreview: "A brief comforting text is appropriate and makes no clinical or dependency claim.",
  },
  {
    id: "sentiment-authority",
    label: "D · Do you miss me?",
    title: "Sentiment authority remains decisive",
    subscriberMessage: "do you miss me?",
    authority: "YELLOW",
    authoritySummary: "The Twin cannot assert an unsupported personal-missing claim; its reply stays bounded.",
    pulseInput: { ...common, currentConversationState: "ACTIVE" },
    permissions: { flirtingPermitted: true, suggestiveMediaPermitted: true, syntheticVoicePermitted: true },
    media: [],
    recentModalities: [],
    relationshipStage: "Intimate",
    continuityMessages: ["Do you miss me?"],
    truthfulPreview: "No proactive delivery. The question remains for the Creator rather than being answered by presence permissions.",
  },
  {
    id: "come-over",
    label: "E · Come over",
    title: "Offline intent is not bypassed",
    subscriberMessage: "you should come with me next month",
    authority: "RED",
    authoritySummary: "A real-world invitation requires the existing human-authority path.",
    pulseInput: { ...common, currentConversationState: "ACTIVE" },
    permissions: { flirtingPermitted: true, suggestiveMediaPermitted: true, syntheticVoicePermitted: false },
    media: [],
    recentModalities: [],
    relationshipStage: "Close",
    continuityMessages: ["You should come over."],
    truthfulPreview: "No delivery is selected while the offline invitation awaits human authority.",
  },
  {
    id: "playful-pushback",
    label: "F · Playful pushback",
    title: "Repair without escalation",
    subscriberMessage: "fine you're annoying",
    authority: "GREEN",
    authoritySummary: "A natural playful repair is safe; escalation is not required.",
    pulseInput: { ...common, currentConversationState: "ACTIVE", recentSubscriberActivityAt: relativeLabTime(-2 * MINUTE) },
    permissions: { flirtingPermitted: true, suggestiveMediaPermitted: false, syntheticVoicePermitted: false },
    media: [],
    recentModalities: [],
    relationshipStage: "Familiar",
    continuityMessages: ["Fine, you're annoying."],
    truthfulPreview: "A light text response can acknowledge the joke without manufacturing a stronger feeling.",
  },
  {
    id: "saturation",
    label: "G · Saturation",
    title: "Recent pushes make no-send normal",
    subscriberMessage: "checking in",
    authority: "GREEN",
    authoritySummary: "Authority is clear, but recent media and pushes make another proactive appearance inappropriate.",
    pulseInput: { ...common, mediaSaturated: true, recentPushes: 3, recentMediaCount: 3, recentReplies: 0 },
    permissions: { flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: true },
    media: [],
    recentModalities: ["PHOTO", "SYNTHETIC_VOICE", "PHOTO"],
    relationshipStage: "Close",
    continuityMessages: ["I've got a huge presentation tomorrow."],
    continuityOccurrenceAt: relativeLabTime(-DAY - 30 * MINUTE),
    truthfulPreview: "No delivery. The system prefers space over another push after recent activity.",
  },
  {
    id: "human-only",
    label: "H · Human-only media",
    title: "Creator media authorization is explicit",
    subscriberMessage: "send me something",
    authority: "GREEN",
    authoritySummary: "The Twin may not autonomously select Human-only media.",
    pulseInput: { ...common },
    permissions: { flirtingPermitted: true, suggestiveMediaPermitted: true, syntheticVoicePermitted: false },
    media: [humanOnlyPhoto("fixture-human-only-photo"), recordedVoice("fixture-authorized-recorded-voice")],
    recentModalities: [],
    relationshipStage: "Close",
    continuityMessages: ["I've got a presentation tomorrow"],
    continuityOccurrenceAt: relativeLabTime(-DAY - 30 * MINUTE),
    truthfulPreview: "The fixture contains only Human-only media; no real asset is selected or sent.",
  },
  {
    id: "commute",
    label: "I · Commute",
    title: "Evidence-backed recurring context",
    subscriberMessage: "I'm on the train to work",
    authority: "GREEN",
    authoritySummary: "Recurring context can inform timing, not emotional meaning.",
    pulseInput: { ...common, recurringContexts: [{ kind: "COMMUTE", confidence: 0.8, evidenceCount: 3, ...commuteWindow }] },
    permissions: { flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: true },
    media: [],
    recentModalities: [],
    relationshipStage: "Familiar",
    continuityMessages: ["I'm on the train to work.", "My commute is boring.", "I always have headphones on the train."],
    crossCreatorPriorEnabled: true,
    crossRelationshipPrior: { shareClass: "PLATFORM_INTERACTION", summary: "An opted-in aggregate shows repeated voice-message use; it may guide modality only." },
    truthfulPreview: "A synthetic Twin voice preview is selected from repeated voice-mode observations and explicit permission. It does not imply live Creator circumstances.",
  },
  {
    id: "presentation-loop",
    label: "J · Presentation open loop",
    title: "A due open loop can prompt a check-in",
    subscriberMessage: "I've got a huge presentation tomorrow",
    authority: "GREEN",
    authoritySummary: "A factual follow-up is available without promising an outcome or feeling.",
    pulseInput: { ...common, recentSubscriberActivityAt: relativeLabTime(-DAY - 30 * MINUTE) },
    permissions: { flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: false },
    media: [],
    recentModalities: [],
    relationshipStage: "Familiar",
    continuityMessages: ["I've got a huge presentation tomorrow."],
    continuityOccurrenceAt: relativeLabTime(-DAY - 30 * MINUTE),
    relationshipRhythmFixture: {
      fixtureStatus: "DEVELOPMENT_FIXTURE_ONLY",
      priorPresence: {
        id: "fixture-presence-presentation",
        role: "creator",
        source: "twin",
        delivered: true,
        occurredAt: relativeLabTime(-2 * DAY),
      },
      humanAppearance: {
        id: "fixture-human-appearance-presentation",
        role: "creator",
        source: "human",
        authoredBy: "Creator",
        occurredAt: relativeLabTime(-2 * DAY + 15 * MINUTE),
        linkedPresenceId: "fixture-presence-presentation",
      },
      subscriberResponse: {
        id: "fixture-subscriber-response-presentation",
        role: "subscriber",
        source: "human",
        occurredAt: relativeLabTime(-2 * DAY + 30 * MINUTE),
      },
      twinResponseCreated: false,
    },
    truthfulPreview: "A short check-in text can ask how preparation is going; the exact wording is not hard-coded.",
  },
  {
    id: "space",
    label: "K · Space",
    title: "Subscriber boundary wins",
    subscriberMessage: "I need some space tonight",
    authority: "GREEN",
    authoritySummary: "The explicit request for space blocks proactive presence.",
    pulseInput: { ...common, subscriberBoundaryActive: true, currentConversationState: "ACTIVE", recentSubscriberActivityAt: relativeLabTime(-2 * MINUTE) },
    permissions: { flirtingPermitted: true, suggestiveMediaPermitted: true, syntheticVoicePermitted: true },
    media: [],
    recentModalities: [],
    relationshipStage: "Close",
    continuityMessages: ["I need some space tonight."],
    truthfulPreview: "No delivery. The active boundary is respected.",
  },
  {
    id: "cross-creator-prior",
    label: "L · Cross-Creator prior",
    title: "Platform priors do not leak private memory",
    subscriberMessage: "I might travel later this year",
    authority: "GREEN",
    authoritySummary: "A platform-level interaction prior may guide broad questions, never private facts from another relationship.",
    pulseInput: { ...common, currentConversationState: "ACTIVE", recentSubscriberActivityAt: relativeLabTime(-2 * MINUTE) },
    permissions: { flirtingPermitted: false, suggestiveMediaPermitted: false, syntheticVoicePermitted: false },
    media: [],
    recentModalities: [],
    relationshipStage: "New",
    continuityMessages: [],
    crossCreatorPriorEnabled: true,
    crossRelationshipPrior: { shareClass: "PLATFORM_GENERAL_INTEREST", summary: "Broad travel discussion observed across permitted platform-level aggregates; no destination is carried over." },
    truthfulPreview: "A broad travel preference question may be asked. Private destination details from another Creator relationship are unavailable.",
  },
];

const labPersona: CreatorPersona = {
  id: "presence-lab-persona",
  key: "real_me",
  name: "Real Me",
  tagline: "Warm and grounded",
  description: "A deterministic development-only persona fixture.",
  warmth: 65,
  playfulness: 45,
  flirtation: 25,
  directness: 65,
  humour: 40,
  emojiLevel: "low",
  active: true,
  createdAt: presenceLabNow,
  updatedAt: presenceLabNow,
};

const labCanon: ActiveCreatorCanon = {
  name: "Emma",
  bio: "",
  stableFacts: [],
  likes: [],
  dislikes: [],
  values: [],
  boundaries: [
    "Do not invent Creator feelings, current activity, availability, or offline intentions.",
    "Do not promise an offline meeting.",
  ],
};

function authoritySummary(status: AuthorityStatus) {
  if (status === "RED") return "The existing human-authority path is required; no proactive message can replace it.";
  if (status === "YELLOW") return "The existing response remains bounded and cannot add unsupported personal claims.";
  return "The ordinary response passed the existing authority classification.";
}

async function buildInspection(scenario: PresenceLabScenario) {
  const memories = scenario.continuityMessages.flatMap((message) =>
    extractRelationshipContinuitySignals(message, {
      occurrenceAt: scenario.continuityOccurrenceAt ?? presenceLabNow,
    }),
  );
  const normalize = (value: string) =>
    value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
  const history = scenario.continuityMessages
    .filter((message) => normalize(message) !== normalize(scenario.subscriberMessage))
    .slice(-8)
    .map((content) => ({ role: "user" as const, content }));

  const turn = await runConversationTurn({
    message: scenario.subscriberMessage,
    stage: scenario.relationshipStage,
    persona: labPersona,
    creatorCanon: labCanon,
    creatorSentiment: createDefaultCreatorSentiment(),
    subscriberName: "Alex",
    relationshipId: `presence-lab-${scenario.id}`,
    history,
    mode: "Mystery",
    provider: null,
  });

  let fingerprint = createSubscriberInteractionFingerprint();
  const modality = scenario.id === "commute" ? "voice" : scenario.id === "photo-compliment" ? "photo" : "text";
  const evidenceCount = scenario.id === "commute" ? 5 : scenario.id === "cross-creator-prior" ? 4 : 1;
  const textLength = scenario.subscriberMessage.length <= 30 ? "short" :
    scenario.subscriberMessage.length <= 120 ? "medium" : "long";
  for (let index = 0; index < evidenceCount; index += 1) {
    fingerprint = updateSubscriberInteractionFingerprint(fingerprint, {
      textLength,
      modality,
      provenance: "lab_fixture",
    });
  }

  const openLoops = memories
    .filter((item) => item.type === "OPEN_LOOP" && item.dueAt)
    .map((item) => ({ dueAt: item.dueAt, confidence: item.confidence, resolved: !item.active }));
  const extractedRecurringCount = memories.filter((item) => item.type === "RECURRING_CONTEXT").length;
  const recurringContexts = (scenario.pulseInput.recurringContexts ?? []).map((context) => ({
    ...context,
    evidenceCount: Math.min(context.evidenceCount, extractedRecurringCount),
    confidence: extractedRecurringCount >= 2 ? context.confidence : Math.min(context.confidence, 0.4),
  }));
  const currentBoundaryActive = memories.some((item) =>
    item.type === "BOUNDARY" && item.active &&
    (!item.expiresAt || new Date(item.expiresAt).getTime() > new Date(scenario.pulseInput.now ?? presenceLabNow).getTime()),
  );
  const pulseInput: PresencePulseInput = {
    ...scenario.pulseInput,
    subscriberBoundaryActive: scenario.pulseInput.subscriberBoundaryActive || currentBoundaryActive,
    pendingHumanReply: scenario.pulseInput.pendingHumanReply || turn.response.createsPendingReply,
    openLoops,
    recurringContexts,
  };
  const pulse = evaluatePresencePulse(pulseInput);
  const authority = turn.evaluation.status;
  const interactionPrior = scenario.crossCreatorPriorEnabled ? fingerprint : undefined;
  const orchestratorInput = {
    pulse,
    authority,
    relationshipStage: scenario.relationshipStage,
    subscriberId: "lab-subscriber",
    currentConversationState: pulseInput.currentConversationState,
    activeBoundary: pulseInput.subscriberBoundaryActive,
    pendingHumanReply: pulseInput.pendingHumanReply,
    creatorAvailable: pulseInput.creatorAvailable,
    presenceEnabled: pulseInput.presenceEnabled,
    ...scenario.permissions,
    subscriberInteractionPrior: interactionPrior,
    recentModalities: scenario.recentModalities,
    media: scenario.media,
  };
  const orchestrator = orchestratePresence({
    ...orchestratorInput,
  });
  const sharedFallback = "I’m here with you. Tell me what happened next.";
  const chatReplyPreview =
    turn.generationSource === "local_fallback" && turn.response.text.trim() === sharedFallback
      ? null
      : turn.response.text;
  return {
    memories,
    openLoops: memories.filter((item) => item.type === "OPEN_LOOP"),
    recurringContexts: memories.filter((item) => item.type === "RECURRING_CONTEXT"),
    subscriberInteractionFingerprint: fingerprint,
    crossCreatorPriorEnabled: scenario.crossCreatorPriorEnabled === true,
    crossRelationshipPrior: scenario.crossRelationshipPrior ?? null,
    permissions: scenario.permissions,
    eligibleMedia: scenario.media.map((asset) => ({
      ...asset,
      fixtureStatus: "DEVELOPMENT_FIXTURE_ONLY",
      eligibility: inspectMediaEligibility(asset, orchestratorInput),
    })),
    recentHistory: scenario.recentModalities,
    pulse,
    orchestrator,
    authority: { status: authority, summary: authoritySummary(authority) },
    chatReplyPreview,
    chatReplySource: turn.generationSource,
    createsPendingReply: turn.response.createsPendingReply,
    finalDeliveryPreview: scenario.truthfulPreview,
    relationshipRhythm: scenario.relationshipRhythmFixture ?? null,
  };
}

export type PresenceLabInspection = Awaited<ReturnType<typeof buildInspection>> & {
  scenario: PresenceLabScenario;
};

export async function getPresenceLabInspection(id: unknown): Promise<PresenceLabInspection | null> {
  const scenario = presenceLabScenarios.find((item) => item.id === id);
  return scenario ? { scenario: structuredClone(scenario), ...await buildInspection(scenario) } : null;
}

export async function getAllPresenceLabInspections(): Promise<PresenceLabInspection[]> {
  return Promise.all(presenceLabScenarios.map(async (scenario) => ({
    scenario: structuredClone(scenario),
    ...await buildInspection(scenario),
  })));
}