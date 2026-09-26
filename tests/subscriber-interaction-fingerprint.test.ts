import test from "node:test";
import assert from "node:assert/strict";
import {
  createSubscriberInteractionFingerprint,
  mergeSubscriberInteractionFingerprints,
  updateSubscriberInteractionFingerprint,
} from "../lib/subscriberInteractionFingerprint";

const observation = {
  provenance: "observed_aggregate",
  textLength: "short" as const,
  responseTarget: "question" as const,
  modality: "voice" as const,
};

test("a thin sample stays low-confidence and updates only typed aggregates", () => {
  const result = updateSubscriberInteractionFingerprint(
    createSubscriberInteractionFingerprint(),
    observation,
  );
  assert.equal(result.textLength.evidenceCount, 1);
  assert.equal(result.textLength.confidence, "low");
  assert.equal(result.textLength.values.short, 1);
  assert.equal(result.responseTarget.values.question, 1);
  assert.equal(result.modality.values.voice, 1);
  assert.deepEqual(result.activeHour.values, {});
});

test("repeated evidence increases confidence deterministically", () => {
  let result = createSubscriberInteractionFingerprint();
  for (let i = 0; i < 5; i++) {
    result = updateSubscriberInteractionFingerprint(result, observation);
  }
  assert.equal(result.textLength.evidenceCount, 5);
  assert.equal(result.textLength.confidence, "high");
  assert.equal(result.textLength.values.short, 5);
  let independentlyBuilt = createSubscriberInteractionFingerprint();
  for (let i = 0; i < 5; i++) {
    independentlyBuilt = updateSubscriberInteractionFingerprint(independentlyBuilt, observation);
  }
  assert.deepEqual(result, independentlyBuilt);
});

test("active hour requires an explicit timezone and window", () => {
  let result = updateSubscriberInteractionFingerprint(
    createSubscriberInteractionFingerprint(),
    { provenance: "observed_aggregate", activeHour: { bucket: 8, timezone: "", window: "weekday" } },
  );
  assert.deepEqual(result.activeHour.values, {});
  result = updateSubscriberInteractionFingerprint(result, {
    provenance: "observed_aggregate",
    activeHour: { bucket: 8, timezone: "Europe_London", window: "weekday_morning" },
  });
  assert.equal(result.activeHour.values[8], 1);
});

test("the fingerprint retains no raw content and rejects unsafe provenance", () => {
  const result = updateSubscriberInteractionFingerprint(
    createSubscriberInteractionFingerprint(),
    { ...observation, provenance: "Alex said he is lonely" },
  );
  assert.deepEqual(result, createSubscriberInteractionFingerprint());
  assert.doesNotMatch(JSON.stringify(result), /Alex|lonely|question/i);
});

test("merge is bounded, deterministic, and remains aggregate-only", () => {
  const left = updateSubscriberInteractionFingerprint(
    createSubscriberInteractionFingerprint(), observation,
  );
  const right = updateSubscriberInteractionFingerprint(
    createSubscriberInteractionFingerprint(), { ...observation, provenance: "imported_rollup" },
  );
  const merged = mergeSubscriberInteractionFingerprints(left, right);
  assert.equal(merged.modality.evidenceCount, 2);
  assert.equal(merged.modality.values.voice, 2);
  assert.deepEqual(merged.modality.provenance, ["observed_aggregate", "imported_rollup"]);
  assert.deepEqual(merged, mergeSubscriberInteractionFingerprints(left, right));
});