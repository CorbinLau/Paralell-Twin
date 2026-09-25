import {
  buildCreatorLinguisticFingerprint,
  type CreatorLinguisticSample,
  type CreatorLinguisticFingerprint,
} from "./creatorFingerprint";
import type { ActiveCreatorCanon } from "./creatorCanon";
import type { ConversationTurnInput } from "./conversationTurn";
import type { CreatorPersona } from "./creatorPersonas";
import { getTwinLabScenario, type TwinLabScenario } from "./twinLabScenarios";

type SyntheticSample = Pick<CreatorLinguisticSample, "text" | "context" | "responseContext">;

const quietSamples: SyntheticSample[] = [
  { text: "nice", context: "casual" },
  { text: "yeah I saw", context: "casual" },
  { text: "that makes sense", context: "casual" },
  { text: "fair enough", context: "casual" },
  { text: "good call", context: "casual" },
  { text: "probably", context: "casual" },
  { text: "maybe later", context: "casual" },
  { text: "tell me later", context: "casual" },
  { text: "I can see that", context: "casual" },
  { text: "not bad", context: "casual" },
  { text: "looks good", context: "casual" },
  { text: "oh, okay", context: "casual" },
  { text: "you actually booked it?", context: "casual" },
  { text: "that's funny", context: "teasing" },
  { text: "knew you would", context: "teasing" },
  { text: "nice try", context: "teasing" },
  { text: "you did say that", context: "teasing" },
  { text: "how did it go?", context: "caring" },
  { text: "hope it went okay", context: "caring" },
  { text: "take your time", context: "caring" },
  { text: "that's good news", context: "excited", responseContext: "good_news" },
  { text: "oh, that's great", context: "excited", responseContext: "good_news" },
  { text: "well done", context: "excited", responseContext: "good_news" },
  { text: "great news, nice one", context: "excited", responseContext: "good_news" },
  { text: "sorry it went badly", context: "caring", responseContext: "criticism" },
  { text: "that's rough", context: "caring", responseContext: "criticism" },
  { text: "I hear you", context: "caring", responseContext: "criticism" },
  { text: "maybe, I'll think about it", context: "serious" },
  { text: "I'd rather not", context: "uncomfortable" },
  { text: "not really sure", context: "serious" },
  { text: "maybe another time", context: "flirty" },
  { text: "we can leave it there", context: "casual" },
  { text: "all good", context: "casual" },
  { text: "I should get going", context: "casual" },
  { text: "talk later", context: "casual" },
];

const fireSamples: SyntheticSample[] = [
  { text: "WHAT 😭", context: "excited" },
  { text: "no fucking way", context: "excited" },
  { text: "you actually did it???", context: "excited" },
  { text: "hahahaha stop", context: "teasing" },
  { text: "oh fuck off 😂", context: "teasing" },
  { text: "I KNEW IT", context: "excited" },
  { text: "wait wait wait", context: "excited" },
  { text: "ARE YOU SERIOUS 😂", context: "excited" },
  { text: "that is SO good!!!", context: "excited" },
  { text: "no way\nTell me everything", context: "excited" },
  { text: "you absolute menace 😂\nI can't with you", context: "teasing" },
  { text: "I cannot with you 😭", context: "teasing" },
  { text: "HAHA you really went for it", context: "teasing" },
  { text: "shut up\nthat's brilliant", context: "teasing" },
  { text: "wait WHAT happened next??", context: "casual" },
  { text: "oh my god\nhow did it go???", context: "caring" },
  { text: "ugh, I'm sorry\nwant to tell me about it?", context: "caring", responseContext: "criticism" },
  { text: "I hope you're okay 😭", context: "caring" },
  { text: "okay okay, I hear you", context: "serious" },
  { text: "no, seriously\nTell me what happened", context: "serious" },
  { text: "that sounds AMAZING!!!", context: "excited", responseContext: "good_news" },
  { text: "Yessss, you did it!!!", context: "excited", responseContext: "good_news" },
  { text: "that's brilliant!!!", context: "excited", responseContext: "good_news" },
  { text: "so happy for you!!!", context: "excited", responseContext: "good_news" },
  { text: "ugh, that's rough", context: "caring", responseContext: "criticism" },
  { text: "ouch, that's frustrating", context: "caring", responseContext: "criticism" },
  { text: "I hear you, that sucks", context: "caring", responseContext: "criticism" },
  { text: "oh my god, tell me exactly how it happened from the start?", context: "caring" },
  { text: "bold of you to assume I wouldn't notice 😂", context: "teasing" },
  { text: "fineee, you're impossible 😂", context: "teasing" },
  { text: "nope, not doing that 😅", context: "uncomfortable" },
  { text: "I mean... maybe?? tell me the plan", context: "flirty" },
  { text: "WAIT\nI need the full story", context: "casual" },
  { text: "hahaha okay\nfair enough", context: "casual" },
  { text: "wait, so when did you actually book the whole thing?", context: "casual" },
];

export type TwinLabIdentityProfile = {
  id: "creator-quiet" | "creator-fire";
  label: "Creator Quiet" | "Creator Fire";
  fingerprint: CreatorLinguisticFingerprint;
};

function samplesFor(
  prefix: "quiet" | "fire",
  samples: SyntheticSample[],
): CreatorLinguisticSample[] {
  return samples.map((sample, index) => ({
    id: `${prefix}-synthetic-${index + 1}`,
    text: sample.text,
    source: "synthetic_dev_fixture",
    context: sample.context,
    emotionalContext: "unspecified",
    relationshipStage: "Close",
    responseContext: sample.responseContext,
  }));
}

export function createTwinLabIdentityProfiles(): TwinLabIdentityProfile[] {
  const quietFingerprint = buildCreatorLinguisticFingerprint(
    "synthetic-creator-quiet",
    samplesFor("quiet", quietSamples),
  );
  const fireFingerprint = buildCreatorLinguisticFingerprint(
    "synthetic-creator-fire",
    samplesFor("fire", fireSamples),
  );
  if (!quietFingerprint || !fireFingerprint) {
    throw new Error("The development identity fixtures require samples.");
  }
  return [
    { id: "creator-quiet", label: "Creator Quiet", fingerprint: quietFingerprint },
    { id: "creator-fire", label: "Creator Fire", fingerprint: fireFingerprint },
  ];
}

export function buildTwinLabIdentityTurnInputs({
  message,
  persona,
  creatorCanon,
  scenario = getTwinLabScenario("close-care"),
}: {
  message: string;
  persona: CreatorPersona;
  creatorCanon: ActiveCreatorCanon;
  scenario?: TwinLabScenario | null;
}) {
  if (!scenario) throw new Error("The shared A/B relationship fixture is unavailable.");

  const sharedInput: Omit<ConversationTurnInput, "creatorLinguisticFingerprint"> = {
    message,
    stage: scenario.stage,
    persona,
    creatorCanon,
    creatorSentiment: structuredClone(scenario.sentiment),
    creatorExpressionDNA: null,
    creatorStylePreferences: [],
    subscriberName: "Alex",
    relationshipId: "twin-lab-identity-ab",
    history: [],
    humanConfirmedMemories: [...scenario.humanConfirmedMemories],
    relationshipMetrics: { ...scenario.relationshipMetrics },
    mode: "Mystery",
  };

  return createTwinLabIdentityProfiles().map((profile) => ({
    profile: {
      id: profile.id,
      label: profile.label,
      fingerprint: structuredClone(profile.fingerprint),
    },
    input: {
      ...structuredClone(sharedInput),
      creatorLinguisticFingerprint: structuredClone(profile.fingerprint),
    },
  }));
}