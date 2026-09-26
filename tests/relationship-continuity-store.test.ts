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

type ActivityFixture = {
  continued?: number;
  away?: Array<Record<string, unknown>>;
  continuity?: Array<Record<string, unknown>>;
};

class CreatorActivityDb extends FakeDb {
  constructor(private readonly fixtures: Record<string, ActivityFixture>) {
    super();
  }

  async query<T = Record<string, unknown>>(text: string, values?: unknown[]) {
    this.calls.push({ text, values });
    const fixture = this.fixtures[String(values?.[0] ?? "")];
    if (text.includes("SELECT count(*)::int AS count")) {
      return { rows: [{ count: fixture?.continued ?? 0 }] as T[] };
    }
    if (text.includes("SELECT d.relationship_id")) {
      return { rows: (fixture?.away ?? []) as T[] };
    }
    if (text.includes("SELECT m.id, m.relationship_id, m.status, m.normalized_key")) {
      return { rows: (fixture?.continuity ?? []) as T[] };
    }
    return { rows: [] as T[] };
  }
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
  assert.equal((insert?.values?.[12] as Record<string, unknown>).safeForProactive, true);
  assert.equal((insert?.values?.[12] as Record<string, unknown>).observedAt, "2026-01-01T12:00:00.000Z");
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
    recentMessages: [], openLoops: [], pendingHumanReplies: [], conversationsContinued: 0, whileAway: [],
  });
  for (const call of db.calls) {
    assert.equal(call.values?.[0], "creator-1");
    if (call.text.includes("SELECT count(*)::int AS count")) {
      assert.equal(call.values?.length, 1);
    } else {
      assert.ok(call.values?.[1] === 2 || call.values?.[1] === 40);
    }
    assert.match(call.text, /creator_id = \$1/);
  }
  const continuityQuery = db.calls.find((call) => call.text.includes("WITH delivered_presence"));
  assert.ok(continuityQuery);
  assert.match(continuityQuery!.text, /h\.relationship_id = r\.id/);
  assert.match(continuityQuery!.text, /WHERE r\.creator_id = \$1/);
});

test("while-away summaries and continued-conversation counts stay Creator-scoped", async () => {
  const db = new CreatorActivityDb({
    "creator-a": {
      continued: 1,
      away: [{
        relationship_id: "relationship-a",
        slug: "creator-a",
        subscriber_name: "Subscriber A",
        presence_text: "How did it go?",
        related_memory_id: "loop-a",
        latest_subscriber_reply: "It went well.",
        human_appearance_at: "2026-01-06T10:00:00.000Z",
        subscriber_reply_after_appearance: "I appreciated you checking in personally.",
        last_subscriber_message_at: "2026-01-06T10:01:00.000Z",
        last_twin_message_at: "2026-01-06T09:00:00.000Z",
        last_human_creator_message_at: "2026-01-06T10:00:00.000Z",
        last_proactive_presence_at: "2026-01-06T08:00:00.000Z",
        recent_proactive_count: 1,
        unresolved_open_loop_count: 0,
        messages_since_presence: 2,
        twin_messages_since_presence: 1,
      }],
      continuity: [{
        id: "loop-a",
        relationship_id: "relationship-a",
        status: "resolved",
        normalized_key: "open-loop:presentation:message-a",
        source_content: "I have a presentation tomorrow.",
        memory_content: "Subscriber has a presentation to follow up on.",
        resolution_summary: "Subscriber said the presentation went really well.",
      }],
    },
    "creator-b": {
      continued: 0,
      away: [{
        relationship_id: "relationship-b",
        slug: "creator-b",
        subscriber_name: "Subscriber B",
        presence_text: "How did your trip go?",
        related_memory_id: "loop-b",
        latest_subscriber_reply: null,
        messages_since_presence: 0,
        twin_messages_since_presence: 0,
      }],
      continuity: [{
        id: "loop-b",
        relationship_id: "relationship-b",
        status: "active",
        source_content: "I am planning a trip.",
      }],
    },
  });

  const creatorA = await getCreatorActivitySummary(db, "creator-a");
  const creatorB = await getCreatorActivitySummary(db, "creator-b");
  assert.equal(creatorA.conversationsContinued, 1);
  assert.equal(creatorB.conversationsContinued, 0);
  assert.deepEqual(creatorA.whileAway.map((item) => item.relationshipId), ["relationship-a"]);
  assert.deepEqual(creatorB.whileAway.map((item) => item.relationshipId), ["relationship-b"]);
  assert.doesNotMatch(JSON.stringify(creatorA), /Subscriber B|relationship-b/);
  assert.doesNotMatch(JSON.stringify(creatorB), /Subscriber A|relationship-a/);
  assert.equal(creatorA.whileAway[0].whatHappened[0], "Subscriber has a presentation to follow up on.");
  assert.equal(creatorA.whileAway[0].relatedLoopStatus, "resolved");
  assert.equal(creatorA.whileAway[0].resolutionSummary, "Subscriber said the presentation went really well.");
  assert.equal(creatorA.whileAway[0].humanAppearanceAt, "2026-01-06T10:00:00.000Z");
  assert.equal(creatorA.whileAway[0].subscriberReplyAfterAppearance, "I appreciated you checking in personally.");
  assert.deepEqual(creatorA.whileAway[0].whatChanged, [
    "Subscriber said the presentation went really well.",
    "The follow-up is resolved.",
    "2 messages exchanged since the check-in.",
  ]);
  assert.deepEqual(creatorA.whileAway[0].rhythm, {
    lastSubscriberMessageAt: "2026-01-06T10:01:00.000Z",
    lastTwinMessageAt: "2026-01-06T09:00:00.000Z",
    lastHumanCreatorMessageAt: "2026-01-06T10:00:00.000Z",
    lastProactivePresenceAt: "2026-01-06T08:00:00.000Z",
    lastHumanAppearanceAt: "2026-01-06T10:00:00.000Z",
    recentProactiveCount: 1,
    unresolvedOpenLoopCount: 0,
  });
  assert.equal(creatorA.whileAway[0].twinMessagesSincePresence, 1);
  assert.equal(creatorB.whileAway[0].relatedLoopStatus, "active");

  const creatorScopedQueries = db.calls.filter((call) =>
    call.text.includes("WITH delivered_presence") ||
     call.text.includes("SELECT m.id, m.relationship_id, m.status, m.normalized_key"),
  );
  assert.ok(creatorScopedQueries.length > 0);
  for (const call of creatorScopedQueries) {
    assert.match(call.text, /WHERE r\.creator_id = \$1/);
  }
  const continuedCountQuery = db.calls.find((call) => call.text.includes("SELECT count(*)::int AS count"));
  assert.ok(continuedCountQuery);
  assert.match(continuedCountQuery!.text, /SELECT DISTINCT ON \(r\.id\)/);
  assert.match(continuedCountQuery!.text, /m\.message_order > d\.message_order/);
  assert.match(continuedCountQuery!.text, /m\.role = 'creator' AND m\.source = 'twin'/);
});