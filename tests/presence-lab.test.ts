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
    assert.ok(item.chatReplyPreview === null || item.chatReplyPreview.length > 0);
    assert.notEqual(item.chatReplyPreview, "I’m here with you. Tell me what happened next.");
    if (item.chatReplyPreview === null) assert.equal(item.chatReplySource, "local_fallback");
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

test("D/E authority and pending-human outcomes cannot be bypassed by Presence permissions", async () => {
  const sentiment = await getPresenceLabInspection("sentiment-authority");
  assert.equal(sentiment?.authority.status, "YELLOW");
  assert.equal(sentiment?.orchestrator.modality, "NO_SEND");

  const invitation = await getPresenceLabInspection("come-over");
  assert.equal(invitation?.authority.status, "RED");
  assert.equal(invitation?.createsPendingReply, true);
  assert.equal(invitation?.pulse.reason, "PENDING_HUMAN_REPLY");
  assert.equal(invitation?.orchestrator.modality, "NO_SEND");
});

test("G/H/I/J/K/L retain the accepted Presence behavior", async () => {
  const saturation = await getPresenceLabInspection("saturation");
  assert.equal(saturation?.pulse.reason, "SATURATED");
  assert.equal(saturation?.pulse.decision, "NO_SEND");

  const humanOnly = await getPresenceLabInspection("human-only");
  assert.equal(humanOnly?.orchestrator.mediaId, "fixture-authorized-recorded-voice");
  assert.equal(humanOnly?.orchestrator.voiceProvenance, "CREATOR_RECORDED");
  assert.notEqual(humanOnly?.eligibleMedia.find((asset) => asset.id === "fixture-human-only-photo")?.eligibility.eligible, true);
  assert.equal(humanOnly?.eligibleMedia.find((asset) => asset.id === "fixture-authorized-recorded-voice")?.eligibility.eligible, true);

  const commute = await getPresenceLabInspection("commute");
  assert.equal(commute?.pulse.reason, "RECURRING_CONTEXT");
  assert.equal(commute?.orchestrator.voiceProvenance, "SYNTHETIC_TWIN");
  assert.equal(commute?.subscriberInteractionFingerprint.modality.evidenceCount, 5);
  assert.equal(commute?.permissions.syntheticVoicePermitted, true);

  const freshLoop = await getPresenceLabInspection("presentation-loop");
  assert.equal(freshLoop?.pulse.reason, "DUE_OPEN_LOOP");
  const loop = freshLoop?.openLoops.find((entry) => entry.type === "OPEN_LOOP");
  assert.ok(loop?.active);
  assert.ok(loop?.dueAt);
  const ageMs = new Date(freshLoop!.scenario.pulseInput.now as string).getTime() - new Date(loop!.dueAt!).getTime();
  assert.equal(ageMs, 30 * 60 * 1000);

  const boundary = await getPresenceLabInspection("space");
  assert.equal(boundary?.pulse.reason, "ACTIVE_BOUNDARY");
  assert.equal(boundary?.pulse.decision, "NO_SEND");

  const crossCreator = await getPresenceLabInspection("cross-creator-prior");
  assert.equal(crossCreator?.crossCreatorPriorEnabled, true);
  assert.equal(crossCreator?.crossRelationshipPrior?.shareClass, "PLATFORM_GENERAL_INTEREST");
  assert.equal(crossCreator?.crossRelationshipPrior?.summary, "Broad travel discussion observed across permitted platform-level aggregates; no destination is carried over.");
  assert.deepEqual(crossCreator?.memories, []);
});

test("relationship rhythm exposes a synthetic human appearance after delivered Twin Presence", async () => {
  const first = await getPresenceLabInspection("presentation-loop");
  const second = await getPresenceLabInspection("presentation-loop");
  assert.deepEqual(first?.relationshipRhythm, second?.relationshipRhythm);
  const rhythm = first?.relationshipRhythm;
  assert.ok(rhythm);
  assert.equal(rhythm.fixtureStatus, "DEVELOPMENT_FIXTURE_ONLY");
  assert.equal(rhythm.priorPresence.role, "creator");
  assert.equal(rhythm.priorPresence.source, "twin");
  assert.equal(rhythm.priorPresence.delivered, true);
  assert.equal(rhythm.humanAppearance.role, "creator");
  assert.equal(rhythm.humanAppearance.source, "human");
  assert.equal(rhythm.humanAppearance.authoredBy, "Creator");
  assert.equal(rhythm.humanAppearance.linkedPresenceId, rhythm.priorPresence.id);
  assert.equal(rhythm.subscriberResponse?.role, "subscriber");
  assert.equal(rhythm.twinResponseCreated, false);
});