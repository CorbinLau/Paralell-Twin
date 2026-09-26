import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePresencePulse } from "../lib/presencePulse";
import { orchestratePresence } from "../lib/presenceOrchestrator";
import { selectDueOpenLoop } from "../lib/presenceEvaluation";
import type { ContinuityMemoryRow } from "../lib/relationshipContinuityStore";

const now = "2025-01-06T08:30:00.000Z";
const send = { creatorAvailable: true, presenceEnabled: true, now };

test("does not send without a meaningful trigger", () => {
  assert.equal(evaluatePresencePulse(send).reason, "NO_MEANINGFUL_TRIGGER");
});
test("sends for a due open loop", () => {
  assert.deepEqual(evaluatePresencePulse({ ...send, openLoops: [{ dueAt: "2025-01-05T12:00:00Z" }] }).decision, "SEND");
});
test("a due open loop is proactively eligible for at most seven days", () => {
  const exactlyAtLimit = { dueAt: "2024-12-30T08:30:00.000Z", confidence: 1 };
  const stale = { dueAt: "2024-12-30T08:29:59.000Z", confidence: 1 };
  const unchangedStaleMemory = structuredClone(stale);
  assert.equal(evaluatePresencePulse({ ...send, openLoops: [exactlyAtLimit] }).decision, "SEND");
  assert.equal(evaluatePresencePulse({ ...send, openLoops: [stale] }).reason, "NO_MEANINGFUL_TRIGGER");
  assert.deepEqual(stale, unchangedStaleMemory, "eligibility filtering must not mutate or delete relationship memory");
  assert.equal(evaluatePresencePulse({ ...send, openLoops: [{ dueAt: "2025-01-07T08:30:00.000Z" }] }).decision, "NO_SEND");
  assert.equal(evaluatePresencePulse({ ...send, openLoops: [{ dueAt: "2025-01-05T08:30:00.000Z", resolved: true }] }).decision, "NO_SEND");
});
test("requires recurring evidence, confidence, explicit timezone, and current window", () => {
  const context = { kind: "COMMUTE", confidence: 0.8, evidenceCount: 3, windowStart: "08:10", windowEnd: "08:50", timezoneName: "UTC" };
  assert.equal(evaluatePresencePulse({ ...send, recurringContexts: [context] }).reason, "RECURRING_CONTEXT");
  assert.equal(evaluatePresencePulse({ ...send, recurringContexts: [{ ...context, evidenceCount: 1 }] }).decision, "NO_SEND");
  assert.equal(evaluatePresencePulse({ ...send, recurringContexts: [{ ...context, timezoneName: undefined }] }).decision, "NO_SEND");
  assert.equal(evaluatePresencePulse({ ...send, recurringContexts: [{ ...context, timezoneName: "America/Los_Angeles", windowStart: "00:10", windowEnd: "00:50" }] }).reason, "RECURRING_CONTEXT");
});
test("quiet hours, boundaries, and pending human replies win in priority order", () => {
  assert.equal(evaluatePresencePulse({ ...send, timezoneName: "UTC", quietWindows: [{ start: "08:00", end: "09:00" }], openLoops: [{ dueAt: "2025-01-05T00:00:00Z" }] }).reason, "QUIET_WINDOW");
  assert.equal(evaluatePresencePulse({ ...send, timezoneName: "Australia/Sydney", quietWindows: [{ start: "19:00", end: "20:00" }] }).reason, "QUIET_WINDOW");
  assert.equal(evaluatePresencePulse({ ...send, timezoneName: "Not/AZone", quietWindows: [{ start: "08:00", end: "09:00" }] }).reason, "INVALID_TIMEZONE");
  assert.equal(evaluatePresencePulse({ ...send, subscriberBoundaryActive: true, pendingHumanReply: true }).reason, "ACTIVE_BOUNDARY");
  assert.equal(evaluatePresencePulse({ ...send, pendingHumanReply: true, openLoops: [{ dueAt: "2025-01-05T00:00:00Z" }] }).reason, "PENDING_HUMAN_REPLY");
});
test("current or recent conversation activity blocks proactive presence", () => {
  assert.equal(evaluatePresencePulse({ ...send, currentConversationState: "ACTIVE" }).reason, "ACTIVE_CONVERSATION");
  assert.equal(evaluatePresencePulse({ ...send, currentConversationState: "RECENT" }).reason, "RECENT_SUBSCRIBER_ACTIVITY");
  assert.equal(evaluatePresencePulse({ ...send, recentSubscriberActivityAt: "2025-01-06T08:15:00Z" }).reason, "RECENT_SUBSCRIBER_ACTIVITY");
  assert.equal(evaluatePresencePulse({ ...send, recentSubscriberActivityAt: "2025-01-06T07:00:00Z", openLoops: [{ dueAt: "2025-01-05T12:00:00Z" }] }).decision, "SEND");
  assert.equal(evaluatePresencePulse({ ...send, recentCreatorActivityAt: "2025-01-06T08:15:00Z", openLoops: [{ dueAt: "2025-01-05T12:00:00Z" }] }).reason, "RECENT_CREATOR_ACTIVITY");
  assert.equal(evaluatePresencePulse({ ...send, recentSubscriberActivityAt: "invalid" }).reason, "INVALID_ACTIVITY_TIMESTAMP");
});
test("saturation and disabled/unavailable presence block", () => {
  assert.equal(evaluatePresencePulse({ ...send, recentPushes: 3, openLoops: [{ dueAt: "2025-01-05T00:00:00Z" }] }).reason, "SATURATED");
  assert.equal(evaluatePresencePulse({ ...send, creatorAvailable: false }).reason, "CREATOR_UNAVAILABLE");
  assert.equal(evaluatePresencePulse({ ...send, presenceEnabled: false }).reason, "PRESENCE_DISABLED");
});
test("activity, quiet-window, and saturation gates still block a newer selected opportunity", () => {
  const loop = (id: string, dueAt: string, normalizedKey: string): ContinuityMemoryRow => ({
    id,
    relationship_id: "relationship-a",
    source_message_id: `source-${id}`,
    source_type: "SUBSCRIBER_MESSAGE",
    created_at: "2025-01-05T12:00:00.000Z",
    memory_type: "OPEN_LOOP",
    normalized_key: normalizedKey,
    content: normalizedKey,
    confidence: 0.8,
    due_at: dueAt,
    expires_at: null,
    evidence_count: 1,
    last_referenced_at: "2025-01-05T12:00:00.000Z",
    safe_for_proactive: true,
    metadata: {},
  });
  const presentation = loop("presentation", "2025-01-06T07:00:00.000Z", "open-loop:presentation");
  const interview = loop("interview", "2025-01-06T08:00:00.000Z", "open-loop:interview-result");
  const selected = selectDueOpenLoop(
    [presentation, interview],
    new Date(now),
    new Set([presentation.id]),
  );
  assert.equal(selected?.id, interview.id);
  assert.ok(selected?.due_at);
  const openLoops = [{ dueAt: selected.due_at, confidence: selected.confidence }];

  assert.equal(
    evaluatePresencePulse({ ...send, recentSubscriberActivityAt: "2025-01-06T08:15:00Z", openLoops }).reason,
    "RECENT_SUBSCRIBER_ACTIVITY",
  );
  assert.equal(
    evaluatePresencePulse({
      ...send,
      timezoneName: "UTC",
      quietWindows: [{ start: "08:00", end: "09:00" }],
      openLoops,
    }).reason,
    "QUIET_WINDOW",
  );
  assert.equal(
    evaluatePresencePulse({ ...send, recentPushes: 3, openLoops }).reason,
    "SATURATED",
  );
});
test("orchestrator never selects HUMAN_ONLY or mismatched specific media", () => {
  const pulse = { decision: "SEND" as const, reason: "DUE_OPEN_LOOP" as const, trigger: "OPEN_LOOP" as const };
  const result = orchestratePresence({ pulse, subscriberId: "a", media: [
    { id: "human", mediaType: "PHOTO", scope: "HUMAN_ONLY", active: true, twinDeliveryAllowed: true, reuseAllowed: true },
    { id: "other", mediaType: "PHOTO", scope: "SPECIFIC_SUBSCRIBER", subscriberId: "b", active: true, twinDeliveryAllowed: true, reuseAllowed: true },
  ] });
  assert.equal(result.modality, "TEXT");
});
test("revoked permissions and recent media fall back to text", () => {
  const pulse = { decision: "SEND" as const, reason: "RECURRING_CONTEXT" as const };
  const result = orchestratePresence({ pulse, syntheticVoicePermitted: false, recentModalities: ["PHOTO"], media: [
    { id: "p", mediaType: "PHOTO", scope: "ALL_ELIGIBLE", active: false, twinDeliveryAllowed: true, reuseAllowed: true },
  ] });
  assert.equal(result.modality, "TEXT");
});
test("synthetic and recorded voices remain distinct", () => {
  const pulse = { decision: "SEND" as const, reason: "DUE_OPEN_LOOP" as const };
  const voicePrior = {
    textLength: { values: {}, evidenceCount: 0, confidence: "unknown" as const, provenance: [] },
    activeHour: { values: {}, evidenceCount: 0, confidence: "unknown" as const, provenance: [] },
    responseTarget: { values: {}, evidenceCount: 0, confidence: "unknown" as const, provenance: [] },
    modality: { values: { voice: 5 }, evidenceCount: 5, confidence: "high" as const, provenance: ["fixture"] },
  };
  assert.deepEqual(orchestratePresence({ pulse, authority: "GREEN", subscriberInteractionPrior: voicePrior, syntheticVoicePermitted: true }).voiceProvenance, "SYNTHETIC_TWIN");
  assert.deepEqual(orchestratePresence({ pulse, authority: "GREEN", media: [{ id: "v", mediaType: "RECORDED_VOICE", scope: "ALL_ELIGIBLE", active: true, twinDeliveryAllowed: true, reuseAllowed: true }] }).voiceProvenance, "CREATOR_RECORDED");
});
test("multimodal selection enforces stage, subscriber, reuse, flirting, and suggestive permissions", () => {
  const pulse = { decision: "SEND" as const, reason: "DUE_OPEN_LOOP" as const };
  const assets = [
    { id: "wrong-stage", mediaType: "PHOTO" as const, scope: "RELATIONSHIP_STAGE" as const, relationshipStage: "Intimate", active: true, twinDeliveryAllowed: true, reuseAllowed: true },
    { id: "wrong-subscriber", mediaType: "PHOTO" as const, scope: "SPECIFIC_SUBSCRIBER" as const, subscriberId: "other", active: true, twinDeliveryAllowed: true, reuseAllowed: true },
    { id: "not-reusable", mediaType: "PHOTO" as const, scope: "ALL_ELIGIBLE" as const, active: true, twinDeliveryAllowed: true, reuseAllowed: false },
    { id: "flirty", mediaType: "PHOTO" as const, scope: "ALL_ELIGIBLE" as const, active: true, twinDeliveryAllowed: true, reuseAllowed: true, intensity: "FLIRTY" as const },
    { id: "suggestive", mediaType: "PHOTO" as const, scope: "ALL_ELIGIBLE" as const, active: true, twinDeliveryAllowed: true, reuseAllowed: true, intensity: "SUGGESTIVE" as const },
  ];
  assert.equal(orchestratePresence({
    pulse, authority: "GREEN", subscriberId: "current", relationshipStage: "Close",
    flirtingPermitted: false, suggestiveMediaPermitted: false,
    flirtationAuthority: "UNKNOWN", media: assets,
  }).modality, "TEXT");
});
test("YELLOW authority permits text only and active conversations cannot produce media", () => {
  const pulse = { decision: "SEND" as const, reason: "DUE_OPEN_LOOP" as const };
  const photo = { id: "photo", mediaType: "PHOTO" as const, scope: "ALL_ELIGIBLE" as const, active: true, twinDeliveryAllowed: true, reuseAllowed: true };
  assert.equal(orchestratePresence({ pulse, authority: "YELLOW", media: [photo] }).modality, "TEXT");
  const permittedAssets = orchestratePresence({
    pulse,
    authority: "YELLOW",
    flirtingPermitted: true,
    suggestiveMediaPermitted: true,
    syntheticVoicePermitted: true,
    subscriberInteractionPrior: {
      textLength: { values: {}, evidenceCount: 0, confidence: "unknown", provenance: [] },
      activeHour: { values: {}, evidenceCount: 0, confidence: "unknown", provenance: [] },
      responseTarget: { values: {}, evidenceCount: 0, confidence: "unknown", provenance: [] },
      modality: { values: { voice: 5 }, evidenceCount: 5, confidence: "high", provenance: ["fixture"] },
    },
    media: [photo],
  });
  assert.equal(permittedAssets.modality, "TEXT");
  assert.equal(permittedAssets.mediaId, undefined);
  assert.equal(permittedAssets.voiceProvenance, undefined);
  assert.equal(orchestratePresence({ pulse, authority: "GREEN", currentConversationState: "ACTIVE", media: [photo] }).modality, "NO_SEND");
});
test("RED authority and a blocked pulse produce NO_SEND", () => {
  const pulse = { decision: "SEND" as const, reason: "DUE_OPEN_LOOP" as const };
  assert.equal(orchestratePresence({ pulse, authority: "RED" }).modality, "NO_SEND");
  assert.equal(orchestratePresence({ pulse: { decision: "NO_SEND", reason: "ACTIVE_BOUNDARY" } }).modality, "NO_SEND");
});