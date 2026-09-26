import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { extractRelationshipContinuitySignals } from "../lib/relationshipContinuity";
import {
  fallbackPresenceText,
  openLoopResolutionSummary,
  selectDueOpenLoop,
} from "../lib/presenceEvaluation";
import { advanceSimulationTime } from "../lib/devPresenceSimulation";
import { persistPresenceEvaluation, stablePresenceRequestId } from "../lib/presenceHistory";
import type { ContinuityMemoryRow } from "../lib/relationshipContinuityStore";

const now = new Date("2025-02-02T12:00:00.000Z");

test("a Subscriber presentation message creates a due relationship-private Open Loop", () => {
  const signals = extractRelationshipContinuitySignals("huge presentation tomorrow 😭", {
    occurrenceAt: new Date("2025-02-01T12:00:00.000Z"),
  });
  const loop = signals.find((signal) => signal.type === "OPEN_LOOP");
  assert.ok(loop);
  assert.ok(loop.dueAt);
  assert.match(loop.safeSummary, /follow up/i);
  assert.equal(loop.shareClass, "RELATIONSHIP_PRIVATE");
});

test("recurring commute extraction records a time window without treating one mention as due Presence", () => {
  const signals = extractRelationshipContinuitySignals(
    "I’m usually stuck on the train around 8 every morning",
    { occurrenceAt: now },
  );
  const commute = signals.find((signal) => signal.type === "RECURRING_CONTEXT");
  assert.ok(commute);
  assert.equal(commute.recurrenceKey, "COMMUTE");
  assert.equal(commute.windowStart, "07:45");
  assert.equal(commute.windowEnd, "08:15");
});

test("only a fresh, active due Open Loop can be selected; stale and expired loops remain ineligible", () => {
  const base: ContinuityMemoryRow = {
    relationship_id: "relationship-a",
    source_message_id: "source-a",
    source_type: "SUBSCRIBER_MESSAGE",
    created_at: "2025-02-01T12:00:00.000Z",
    id: "fresh", memory_type: "OPEN_LOOP", normalized_key: "open-loop:presentation",
    content: "Subscriber has a presentation.", confidence: 0.8,
    due_at: "2025-02-02T11:00:00.000Z", expires_at: null,
    evidence_count: 1, last_referenced_at: "2025-02-01T12:00:00.000Z",
    safe_for_proactive: true,
    metadata: {},
  };
  assert.equal(selectDueOpenLoop([base], now)?.id, "fresh");
  assert.equal(selectDueOpenLoop([{
    ...base, id: "stale", due_at: "2025-01-20T11:00:00.000Z",
  }], now), null);
  assert.equal(selectDueOpenLoop([{
    ...base, id: "expired", expires_at: "2025-02-02T11:59:00.000Z",
  }], now), null);
  assert.equal(selectDueOpenLoop([{
    ...base, id: "low-confidence", confidence: 0.2,
  }], now), null);
});

test("a delivered opportunity does not mask another due loop, but remains the fallback when alone", () => {
  const presentation = {
    ...{
      relationship_id: "relationship-a",
      source_message_id: "source-presentation",
      source_type: "SUBSCRIBER_MESSAGE" as const,
      created_at: "2025-02-01T12:00:00.000Z",
      memory_type: "OPEN_LOOP" as const,
      normalized_key: "open-loop:presentation",
      content: "Subscriber has a presentation.",
      confidence: 0.8,
      due_at: "2025-02-02T10:00:00.000Z",
      expires_at: null,
      evidence_count: 1,
      last_referenced_at: "2025-02-01T12:00:00.000Z",
      safe_for_proactive: true,
      metadata: {},
    },
    id: "presentation-opportunity",
  } satisfies ContinuityMemoryRow;
  const interview = {
    ...presentation,
    id: "interview-opportunity",
    source_message_id: "source-interview",
    normalized_key: "open-loop:interview-result",
    content: "Subscriber has a job interview Friday.",
    due_at: "2025-02-02T11:00:00.000Z",
  };

  assert.equal(
    selectDueOpenLoop([presentation, interview], now, new Set([presentation.id]))?.id,
    interview.id,
  );
  assert.equal(
    selectDueOpenLoop([presentation], now, new Set([presentation.id]))?.id,
    presentation.id,
    "the final delivery idempotency guard still gets a candidate when no other opportunity is available",
  );
});

test("resolution is event-specific and retains only a safe summary", () => {
  assert.equal(
    openLoopResolutionSummary("open-loop:presentation", "it actually went really well"),
    "Subscriber said the presentation went really well.",
  );
  assert.equal(openLoopResolutionSummary("open-loop:presentation", "I am making pasta"), null);
  assert.equal(fallbackPresenceText("open-loop:presentation", "huge presentation tomorrow"), "How did the presentation go?");
});

test("simulation advances at a deterministic later window without changing Creator-away state", () => {
  const advanced = advanceSimulationTime({
    creatorAway: true,
    simulatedNow: "2025-02-01T12:00:00.000Z",
    updatedAt: "2025-02-01T12:00:00.000Z",
  }, 25, new Date("2025-02-01T12:00:00.000Z"));
  assert.deepEqual(advanced, {
    creatorAway: true,
    simulatedNow: "2025-02-02T13:00:00.000Z",
  });
});

test("repeated Presence evaluation uses one stable per-relationship opportunity key", async () => {
  assert.equal(stablePresenceRequestId("relationship-a", "loop-a"), stablePresenceRequestId("relationship-a", "loop-a"));
  assert.notEqual(stablePresenceRequestId("relationship-a", "loop-a"), stablePresenceRequestId("relationship-b", "loop-a"));
  const messageRows = new Map<string, { id: string; role: string; source: string }>();
  const auditRows: Array<Record<string, unknown>> = [];
  const calls: string[] = [];
  const client = {
    query: async <T>(sql: string, values: unknown[] = []) => {
      calls.push(sql);
      if (sql.includes("INSERT INTO conversation_messages")) {
        const requestId = String(values[3]);
        if (messageRows.has(requestId)) return { rows: [] as T[] };
        const row = { id: String(values[0]), role: "creator", source: "twin" };
        messageRows.set(requestId, row);
        return { rows: [{ id: row.id }] as T[] };
      }
      if (sql.includes("SELECT id, role, source FROM conversation_messages")) {
        const row = messageRows.get(String(values[1]));
        return { rows: row ? [row as T] : [] };
      }
      if (sql.includes("INSERT INTO relationship_continuity_memories")) {
        auditRows.push(JSON.parse(String(values[5])) as Record<string, unknown>);
        return { rows: [] as T[] };
      }
      return { rows: [] as T[] };
    },
    release: () => undefined,
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const base = {
    relationshipId: "relationship-a",
    evaluatedAt: now.toISOString(),
    decision: "SEND" as const,
    reason: "DUE_OPEN_LOOP",
    modality: "TEXT" as const,
    delivered: false,
    relatedMemoryId: "loop-a",
  };
  const first = await persistPresenceEvaluation({
    event: base, message: "How did it go?", delivery: { modality: "TEXT", fixture: true }, opportunityId: "loop-a",
  }, pool);
  const second = await persistPresenceEvaluation({
    event: { ...base, evaluatedAt: "2025-02-02T13:00:00.000Z" },
    message: "How did it go?", delivery: { modality: "TEXT", fixture: true }, opportunityId: "loop-a",
  }, pool);
  assert.equal(first.delivered, true);
  assert.equal(first.deduplicated, false);
  assert.equal(second.delivered, true);
  assert.equal(second.deduplicated, true);
  assert.equal(messageRows.size, 1);
  assert.equal(auditRows.length, 2);
  assert.equal(auditRows[1].deduplicated, true);
  assert.equal(calls.filter((sql) => sql.includes("INSERT INTO conversation_messages")).length, 2);
});