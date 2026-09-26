import assert from "node:assert/strict";
import test from "node:test";
import { getTwinResponseTraceSummary } from "../lib/devRelationshipLifecycleDisplay";

test("Twin response trace summary never implies a generated or sent reply", () => {
  const recorded = getTwinResponseTraceSummary(true);
  assert.equal(recorded.label, "Twin response trace");
  assert.equal(recorded.value, "Recorded · no message generated or sent");

  const notRecorded = getTwinResponseTraceSummary(false);
  assert.equal(notRecorded.label, "Twin response trace");
  assert.equal(notRecorded.value, "Not recorded · no message generated or sent");
});