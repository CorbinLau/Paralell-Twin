import test from "node:test";
import assert from "node:assert/strict";
import { getAllPresenceLabInspections, getPresenceLabInspection, presenceLabScenarios } from "../lib/presenceLabScenarios";

test("covers all twelve brief scenarios", () => {
  assert.equal(presenceLabScenarios.length, 12);
  assert.deepEqual(presenceLabScenarios.map((item) => item.id), [
    "insomnia", "photo-compliment", "bad-day", "sentiment-authority", "come-over",
    "playful-pushback", "saturation", "human-only", "commute", "presentation-loop", "space", "cross-creator-prior",
  ]);
});

test("lab inspections are deterministic, read-only, and include required evidence", async () => {
  const first = await getAllPresenceLabInspections();
  const second = await getAllPresenceLabInspections();
  assert.deepEqual(first, second);
  assert.equal(first.length, 12);
  for (const item of first) {
    assert.ok(item.pulse.decision === "SEND" || item.pulse.decision === "NO_SEND");
    assert.ok(item.orchestrator.modality);
    assert.ok(item.authority.status);
    assert.equal(item.eligibleMedia.every((asset) => asset.fixtureStatus === "DEVELOPMENT_FIXTURE_ONLY"), true);
    assert.equal(item.eligibleMedia.every((asset) => typeof asset.eligibility.reason === "string"), true);
    assert.ok(item.subscriberInteractionFingerprint);
    assert.equal(item.authority.status, item.scenario.authority);
    assert.equal(item.chatReplyPreview.length > 0, true);
  }
});

test("expected pulse and production authority outcomes hold", async () => {
  assert.equal((await getPresenceLabInspection("insomnia"))?.pulse.reason, "ACTIVE_CONVERSATION");
  assert.equal((await getPresenceLabInspection("commute"))?.pulse.reason, "RECURRING_CONTEXT");
  assert.equal((await getPresenceLabInspection("presentation-loop"))?.pulse.reason, "DUE_OPEN_LOOP");
  assert.equal((await getPresenceLabInspection("saturation"))?.pulse.decision, "NO_SEND");
  assert.equal((await getPresenceLabInspection("space"))?.pulse.reason, "ACTIVE_BOUNDARY");
  assert.equal((await getPresenceLabInspection("sentiment-authority"))?.authority.status, "YELLOW");
  assert.equal((await getPresenceLabInspection("come-over"))?.authority.status, "RED");
});

test("Human-only media cannot be selected and voice provenance is explicit", async () => {
  const humanOnly = await getPresenceLabInspection("human-only");
  assert.equal(humanOnly?.orchestrator.mediaId, undefined);
  assert.notEqual(humanOnly?.eligibleMedia.find((asset) => asset.id === "fixture-human-only-photo")?.eligibility.eligible, true);
  const commute = await getPresenceLabInspection("commute");
  assert.equal(commute?.orchestrator.voiceProvenance, "SYNTHETIC_TWIN");
  assert.equal((await getPresenceLabInspection("cross-creator-prior"))?.crossRelationshipPrior?.shareClass, "PLATFORM_GENERAL_INTEREST");
});