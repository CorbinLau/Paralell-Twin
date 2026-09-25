import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCreatorLinguisticFingerprint,
  buildCreatorLinguisticGuidance,
  type CreatorLinguisticSample,
} from "../lib/creatorFingerprint";
import {
  buildCalibrationSummary,
  calibrationComparisons,
  calibrationProbes,
  calibrationStepNumber,
  calibrationTotalSteps,
  createCalibrationTwinReply,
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
  const summary = buildCalibrationSummary(fingerprint);
  assert.ok(summary.tendencies.includes("Short replies"));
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