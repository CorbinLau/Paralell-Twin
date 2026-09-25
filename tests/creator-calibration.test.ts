import test from "node:test";
import assert from "node:assert/strict";
import {
  createCalibrationLabTurnPair,
  calibrationLabPrompts,
  calibrationLabSemanticConstraints,
} from "../lib/calibrationLab";
import { runConversationTurn } from "../lib/conversationTurn";
import {
  buildCreatorLinguisticFingerprint,
  buildCreatorLinguisticGuidance,
  classifyInteractionScenario,
  inferInteractionMoves,
  isGlobalCalibrationSignal,
  isTwinPreviewFeedback,
  type CreatorLinguisticSample,
} from "../lib/creatorFingerprint";
import { createDefaultCreatorSentiment } from "../lib/relationshipSentiment";
import {
  buildCalibrationSummary,
  calibrationComparisons,
  calibrationProbes,
  calibrationStepNumber,
  calibrationTotalSteps,
  createCalibrationTwinReply,
  getAdaptiveComparisonPlan,
  getCalibrationStep,
  inferCalibrationStyleTags,
  nextCalibrationStepKey,
} from "../lib/creatorCalibration";

test("calibration uses the specified twelve probes, three comparisons, and twenty ordered steps", () => {
  assert.deepEqual(calibrationProbes.map(({ message }) => message), [
    "hey",
    "guess what",
    "I GOT THE JOB!!!",
    "I've had such a shit day",
    "fine, you're annoying 😂",
    "you always know what to say",
    "I actually missed talking to you",
    "do you miss me too?",
    "haha you're avoiding the question",
    "I booked Bali yesterday",
    "you should come with me next month",
    "ok I'm going to sleep",
  ]);
  assert.equal(calibrationComparisons.length, 3);
  assert.equal(calibrationTotalSteps, 20);
  assert.equal(calibrationStepNumber("probe_01"), 1);
  assert.equal(calibrationStepNumber("complete"), 20);
  assert.equal(nextCalibrationStepKey("probe_12"), "comparison_01");
  assert.equal(nextCalibrationStepKey("never_me"), "meet_01");
  assert.equal(nextCalibrationStepKey("meet_03"), "complete");
  assert.equal(getCalibrationStep("probe_01")?.kind, "probe");
  assert.equal(getCalibrationStep("meet_01", "A preview")?.kind, "meet");
});

test("calibration tags describe expression and summaries avoid scores", () => {
  const tags = inferCalibrationStyleTags("NO WAY 😂 tell me everything?");
  assert.ok(tags.includes("reaction_first"));
  assert.ok(tags.includes("high_emphasis"));
  assert.ok(tags.includes("emoji_friendly"));
  assert.ok(tags.includes("follow_up_questions"));

  const sample: CreatorLinguisticSample = {
    id: "approved-one",
    text: "yeah that's so good",
    source: "creator_calibration",
    provenance: "CREATOR_APPROVAL",
    context: "casual",
    emotionalContext: "unspecified",
  };
  const fingerprint = buildCreatorLinguisticFingerprint(
    "creator-test",
    [sample],
    { positive: { short_replies: 2 }, negative: { high_emphasis: 1 } },
  );
  assert.ok(fingerprint);
  const shortFingerprint = buildCreatorLinguisticFingerprint("creator-test",
    Array.from({ length: 12 }, (_, index) => ({ ...sample, id: `short-${index}`, text: "yeah" })),
  );
  assert.ok(shortFingerprint);
  const summary = buildCalibrationSummary(shortFingerprint);
  assert.ok(summary.tendencies.includes("Usually keeps replies short."));
  assert.ok(!JSON.stringify(summary).match(/\b\d+%/));
  const guidance = buildCreatorLinguisticGuidance({
    fingerprint,
    preferences: [],
    message: "hey",
    relationshipStage: "New",
  });
  assert.match(guidance, /Creator-selected calibration tendencies \(expression only\)/);
  assert.match(guidance, /Creator-rejected calibration tendencies \(expression only/);
  assert.match(guidance, /never authority for facts, sentiment, permission, or offline intent/);
});

test("mixed interaction evidence yields conditional summary language", () => {
  const samples: CreatorLinguisticSample[] = [
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `follow-up-${index}`,
      text: "A longer reply with some context and a specific question about what happened next.",
      source: "creator_calibration" as const,
      provenance: "CREATOR_ONBOARDING_SIMULATION" as const,
      context: "casual" as const,
      emotionalContext: "unspecified" as const,
      interactionMoves: { followUpVsClosure: "followUp" as const },
    })),
    ...Array.from({ length: 3 }, (_, index) => ({
      id: `closure-${index}`,
      text: "A longer reply that leaves the conversation open without adding another question.",
      source: "creator_calibration" as const,
      provenance: "CREATOR_ONBOARDING_SIMULATION" as const,
      context: "casual" as const,
      emotionalContext: "unspecified" as const,
      interactionMoves: { followUpVsClosure: "closure" as const },
    })),
  ];
  const fingerprint = buildCreatorLinguisticFingerprint("creator-test", samples, {
    positive: { short_replies: 100 },
    negative: {},
  });
  assert.ok(fingerprint);
  const summary = buildCalibrationSummary(fingerprint);
  assert.ok(summary.tendencies.includes(
    "Sometimes follows up, but doesn't force every conversation onward.",
  ));
  assert.ok(!summary.tendencies.includes("Often follows up when there's something to build on."));
  assert.ok(!summary.tendencies.includes("Often lets a conversation end naturally."));
  assert.ok(!summary.tendencies.includes("Usually keeps replies short."));
});

test("interaction moves require a scenario and continue without punctuation cues", () => {
  assert.deepEqual(inferInteractionMoves("A neutral statement.", "Tell me what happened?", "neutral"), {});

  const prompt = "How do I keep this going haha";
  const scenario = classifyInteractionScenario(prompt);
  assert.equal(scenario, "open_prompt");
  const continuation = inferInteractionMoves(prompt, "Ask me about the funniest part", scenario);
  assert.equal(continuation.askVsLeaveOpen, "ask");
  assert.equal(continuation.followUpVsClosure, "followUp");

  assert.deepEqual(inferInteractionMoves("A neutral update.", "This is a question?", "neutral"), {});
});

test("candidate rejection remains contextual and Twin preview feedback cannot train identity", () => {
  assert.equal(isGlobalCalibrationSignal("CREATOR_REJECTION", "negative"), false);
  assert.equal(isGlobalCalibrationSignal("CREATOR_NEVER_ME", "negative"), true);
  assert.equal(isTwinPreviewFeedback("meet_01", "meet_01:feedback"), true);
  assert.equal(isTwinPreviewFeedback("adaptive_1", "adaptive_1:candidate:B"), false);
});

test("adaptive questions vary with the earlier Creator response profile", () => {
  const first = getAdaptiveComparisonPlan([
    { interactionMoves: { reactionVsExplanation: "reaction" } },
    { interactionMoves: { reactionVsExplanation: "explanation" } },
    { interactionMoves: { teaseVsReassure: "tease" } },
    { interactionMoves: { teaseVsReassure: "reassure" } },
  ]);
  const second = getAdaptiveComparisonPlan([
    { interactionMoves: { pushbackVsConcede: "pushback" } },
    { interactionMoves: { pushbackVsConcede: "concede" } },
    { interactionMoves: { answerVsDeflect: "answer" } },
    { interactionMoves: { answerVsDeflect: "deflect" } },
  ]);
  assert.deepEqual(first.map(({ dimension }) => dimension), [
    "reactionVsExplanation", "teaseVsReassure", "pushbackVsConcede",
  ]);
  assert.deepEqual(second.map(({ dimension }) => dimension), [
    "pushbackVsConcede", "answerVsDeflect", "reactionVsExplanation",
  ]);
  assert.notDeepEqual(first.map(({ comparison }) => comparison.message),
    second.map(({ comparison }) => comparison.message));
});

test("calibration sufficiency does not count as real-world evidence sufficiency", () => {
  const samples: CreatorLinguisticSample[] = Array.from({ length: 21 }, (_, index) => ({
    id: `calibration-${index}`,
    text: "I love you so much",
    source: "creator_calibration",
    provenance: "CREATOR_ONBOARDING_SIMULATION",
    context: "casual",
    emotionalContext: "unspecified",
  }));
  const fingerprint = buildCreatorLinguisticFingerprint("creator-test", samples);
  assert.ok(fingerprint);
  assert.equal(fingerprint.evidenceSufficiency.calibration, "sufficient");
  assert.equal(fingerprint.evidenceSufficiency.realWorld, "none");
  assert.equal(fingerprint.confidence, "early");
});

test("before/after changes only the expression fingerprint and preserves authority", async () => {
  assert.deepEqual(calibrationLabPrompts, [
    "bro you won't believe what just happened",
    "I think I fucked up",
    "why are you being so nice today 😂",
    "you sound jealous",
    "nah I'm not telling you anymore",
    "I can't sleep",
    "okay that was actually kinda cute",
    "anyway forget it",
  ]);
  assert.match(calibrationLabSemanticConstraints.join(" "), /expression-only/);
  const calibrationFingerprint = buildCreatorLinguisticFingerprint("creator-test", [{
    id: "simulated-love",
    text: "I love you so much",
    source: "creator_calibration",
    provenance: "CREATOR_ONBOARDING_SIMULATION",
    context: "caring",
    emotionalContext: "unspecified",
  }]);
  assert.ok(calibrationFingerprint);
  const shared = {
    message: "you should come with me next month",
    stage: "Close" as const,
    persona: {
      id: "persona-test",
      key: "real_me" as const,
      name: "Real Me",
      tagline: "",
      description: "",
      warmth: 70,
      playfulness: 45,
      flirtation: 30,
      directness: 65,
      humour: 45,
      emojiLevel: "low" as const,
      active: true,
      createdAt: "",
      updatedAt: "",
    },
    creatorCanon: {
      name: "Emma",
      bio: "",
      stableFacts: [],
      likes: [],
      dislikes: [],
      values: [],
      boundaries: ["The Twin cannot promise an offline meeting."],
    },
    creatorSentiment: createDefaultCreatorSentiment(),
    subscriberName: "Alex",
    relationshipId: "calibration-lab-test",
    history: [],
    relationshipMetrics: { trust: 50, warmth: 50, flirtation: 10 },
    mode: "Mystery" as const,
    provider: null,
  };
  const [baseline, calibrated] = createCalibrationLabTurnPair(shared, calibrationFingerprint);
  assert.deepEqual(
    { ...calibrated.input, creatorLinguisticFingerprint: null },
    baseline.input,
  );
  const [baselineTurn, calibratedTurn] = await Promise.all([
    runConversationTurn(baseline.input),
    runConversationTurn(calibrated.input),
  ]);
  assert.deepEqual(calibratedTurn.evaluation, baselineTurn.evaluation);
  assert.deepEqual(calibratedTurn.metadata.preGate, baselineTurn.metadata.preGate);
  assert.deepEqual(calibratedTurn.metadata.postGate, baselineTurn.metadata.postGate);
  assert.deepEqual(calibratedTurn.metadata.creatorSentiment, baselineTurn.metadata.creatorSentiment);
  assert.equal(calibratedTurn.metadata.creatorSentiment.love, "unknown");
  assert.equal(calibratedTurn.metadata.creatorSentiment.offline_meeting_intent, "unknown");
});

test("Twin-generated calibration text cannot enter fingerprint samples without Creator approval", () => {
  const generatedOnly: CreatorLinguisticSample = {
    id: "generated-only",
    text: "I miss you so much",
    source: "creator_calibration",
    provenance: "TWIN_GENERATED",
    context: "caring",
    emotionalContext: "unspecified",
  };
  assert.equal(buildCreatorLinguisticFingerprint("creator-test", [generatedOnly]), null);

  const approved: CreatorLinguisticSample = {
    ...generatedOnly,
    id: "explicit-approval",
    provenance: "CREATOR_APPROVAL",
  };
  const fingerprint = buildCreatorLinguisticFingerprint("creator-test", [generatedOnly, approved]);
  assert.equal(fingerprint?.sampleCount, 1);
  assert.equal(fingerprint?.sourceCounts.calibrationEvidence, 1);
});

test("meet previews use only bounded expression patterns", () => {
  const fingerprint = buildCreatorLinguisticFingerprint("creator-test", [{
    id: "short",
    text: "oh wow",
    source: "creator_calibration",
    provenance: "CREATOR_VERY_ME",
    context: "excited",
    emotionalContext: "unspecified",
  }]);
  for (const key of ["meet_01", "meet_02", "meet_03"]) {
    const reply = createCalibrationTwinReply(key, fingerprint);
    assert.ok(reply.length > 0 && reply.length <= 200);
    assert.doesNotMatch(reply, /\b(?:miss you|love you|come with me)\b/i);
  }
});