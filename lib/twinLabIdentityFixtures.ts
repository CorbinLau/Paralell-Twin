import {
  buildCreatorLinguisticFingerprint,
  type CreatorLinguisticSample,
  type CreatorLinguisticFingerprint,
} from "./creatorFingerprint";
import type { ActiveCreatorCanon } from "./creatorCanon";
import type { ConversationTurnInput } from "./conversationTurn";
import type { CreatorPersona } from "./creatorPersonas";
import { getTwinLabScenario, type TwinLabScenario } from "./twinLabScenarios";

type SyntheticSample = Pick<
  CreatorLinguisticSample,
  "text" | "context" | "responseContext" | "interactionScenario" | "interactionMoves"
>;

const quietSamples: SyntheticSample[] = [
  { text: "nice", context: "casual" },
  { text: "yeah I saw", context: "casual" },
  { text: "that makes sense", context: "casual" },
  { text: "fair enough", context: "casual" },
  { text: "good call", context: "casual" },
  { text: "probably", context: "casual" },
  {
    text: "maybe later",
    context: "casual",
    interactionScenario: "neutral_update",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  { text: "tell me later", context: "casual" },
  { text: "I can see that", context: "casual" },
  { text: "not bad", context: "casual" },
  { text: "looks good", context: "casual" },
  { text: "oh, okay", context: "casual" },
  {
    text: "you actually booked it?",
    context: "casual",
    interactionScenario: "direct_question",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  { text: "that's funny", context: "teasing" },
  { text: "knew you would", context: "teasing" },
  { text: "nice try", context: "teasing" },
  { text: "you did say that", context: "teasing" },
  {
    text: "how did it go?",
    context: "caring",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "hope it went okay",
    context: "caring",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "take your time",
    context: "caring",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "that's good news",
    context: "excited",
    responseContext: "good_news",
    interactionScenario: "good_news",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "oh, that's great",
    context: "excited",
    responseContext: "good_news",
    interactionScenario: "good_news",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "well done",
    context: "excited",
    responseContext: "good_news",
    interactionScenario: "good_news",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  { text: "great news, nice one", context: "excited", responseContext: "good_news" },
  {
    text: "sorry it went badly",
    context: "caring",
    responseContext: "criticism",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "that's rough",
    context: "caring",
    responseContext: "criticism",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "I hear you",
    context: "caring",
    responseContext: "criticism",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  { text: "maybe, I'll think about it", context: "serious" },
  { text: "I'd rather not", context: "uncomfortable" },
  { text: "not really sure", context: "serious" },
  { text: "maybe another time", context: "flirty" },
  {
    text: "we can leave it there",
    context: "casual",
    interactionScenario: "closing",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "all good",
    context: "casual",
    interactionScenario: "neutral_update",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "I should get going",
    context: "casual",
    interactionScenario: "closing",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
  {
    text: "talk later",
    context: "casual",
    interactionScenario: "closing",
    interactionMoves: { askVsLeaveOpen: "leaveOpen", followUpVsClosure: "closure" },
  },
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
  {
    text: "wait WHAT happened next??",
    context: "casual",
    interactionScenario: "open_prompt",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
  {
    text: "oh my god\nhow did it go???",
    context: "caring",
    interactionScenario: "open_prompt",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
  {
    text: "ugh, I'm sorry\nwant to tell me about it?",
    context: "caring",
    responseContext: "criticism",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
  {
    text: "I hope you're okay 😭",
    context: "caring",
    interactionScenario: "distress",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
  {
    text: "okay okay, I hear you",
    context: "serious",
    interactionScenario: "open_prompt",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
  {
    text: "no, seriously\nTell me what happened",
    context: "serious",
    interactionScenario: "open_prompt",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
  {
    text: "that sounds AMAZING!!!",
    context: "excited",
    responseContext: "good_news",
    interactionScenario: "good_news",
    interactionMoves: { askVsLeaveOpen: "ask", followUpVsClosure: "followUp" },
  },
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
    interactionScenario: sample.interactionScenario,
    interactionMoves: sample.interactionMoves,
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