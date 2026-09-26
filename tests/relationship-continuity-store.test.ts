import assert from "node:assert/strict";
import test from "node:test";
import {
  getActiveRelationshipContinuity,
  getCreatorActivitySummary,
  getPermittedSubscriberInteractionPrior,
  persistRelationshipContinuity,
} from "../lib/relationshipContinuityStore";

class FakeDb {
  calls: Array<{ text: string; values?: unknown[] }> = [];
  async query<T = Record<string, unknown>>(text: string, values?: unknown[]) {
    this.calls.push({ text, values });
    if (text.includes("SELECT subscriber_id")) return { rows: [{ subscriber_id: "sub-1" }] as T[] };
    if (text.includes("SELECT fingerprint FROM")) return { rows: [] as T[] };
    return { rows: [] as T[] };
  }
  async connect() { return this; }
  release() {}
}

test("continuity persistence is transactional and does not put raw text in metadata", async () => {
  const db = new FakeDb();
  const result = await persistRelationshipContinuity(db, {
    relationshipId: "rel-1",
    subscriberMessageId: "00000000-0000-0000-0000-000000000001",
    subscriberMessage: "I've got a presentation tomorrow",
    occurrenceAt: "2026-01-01T12:00:00.000Z",
  });
  assert.equal(result.signals[0]?.type, "OPEN_LOOP");
  assert.ok(db.calls.some(({ text }) => text === "BEGIN"));
  assert.ok(db.calls.some(({ text }) => text === "COMMIT"));
  const insert = db.calls.find(({ text }) => text.includes("INSERT INTO relationship_continuity_memories"));
  assert.ok(insert);
  assert.ok(!JSON.stringify(insert?.values).includes("I've got a presentation tomorrow"));
});

test("relationship continuity getter excludes boundaries and expired memories in SQL", async () => {
  const db = new FakeDb();
  await getActiveRelationshipContinuity(db, "rel-1", 500);
  const call = db.calls[0];
  assert.match(call.text, /memory_type IN \('FACT', 'OPEN_LOOP', 'SHARED_MOMENT', 'INSIDE_JOKE', 'RECURRING_CONTEXT'\)/);
  assert.doesNotMatch(call.text, /PRESENCE_HISTORY/);
  assert.match(call.text, /expires_at IS NULL OR expires_at > now/);
  assert.equal(call.values?.[1], 100);
});

test("cross-Creator prior is opt-in only", async () => {
  const db = new FakeDb();
  assert.equal(await getPermittedSubscriberInteractionPrior(db, "sub-1"), null);
  assert.match(db.calls[0].text, /cross_creator_enabled = true/);
});

test("Creator activity summary is scoped and bounded", async () => {
  const db = new FakeDb();
  const summary = await getCreatorActivitySummary(db, "creator-1", 2);
  assert.deepEqual(summary, {
    recentMessages: [], openLoops: [], pendingHumanReplies: [], whileAway: [],
  });
  for (const call of db.calls) {
    assert.equal(call.values?.[0], "creator-1");
    assert.ok(call.values?.[1] === 2 || call.values?.[1] === 40);
    assert.match(call.text, /creator_id = \$1/);
  }
  const continuityQuery = db.calls.find((call) => call.text.includes("WITH delivered_presence"));
  assert.ok(continuityQuery);
  assert.match(continuityQuery!.text, /h\.relationship_id = r\.id/);
  assert.match(continuityQuery!.text, /WHERE r\.creator_id = \$1/);
});