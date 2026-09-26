import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { AuthorizedRelationship } from "../lib/actor";
import { persistChatExchange } from "../lib/conversation";
import { getDb } from "../lib/db";
import { evaluateCreatorBPresence, setCreatorBPresenceState } from "../lib/devPresenceSimulation";
import { hasDeliveredPresenceOpportunity, stablePresenceRequestId } from "../lib/presenceHistory";

const dbAvailable = Boolean(process.env.DATABASE_URL);

test("a delivered due Open Loop is not sent again and remains resolvable", {
  skip: !dbAvailable
    ? "DATABASE_URL is not configured; Presence delivery regression fixture is unavailable"
    : false,
}, async () => {
  const db = getDb();
  const suffix = randomUUID();
  const creatorId = `test-presence-dedupe-creator-${suffix}`;
  const creatorSlug = `test-presence-dedupe-${suffix}`;
  const subscriberId = `test-presence-dedupe-subscriber-${suffix}`;
  const relationshipId = `test-presence-dedupe-relationship-${suffix}`;
  const relationship: AuthorizedRelationship = {
    id: relationshipId,
    creatorId,
    subscriberId,
    creatorName: "Presence Regression Creator",
    subscriberName: "Presence Regression Subscriber",
    stage: "Close",
    slug: creatorSlug,
  };

  try {
    await db.query(
      "INSERT INTO creators (id, display_name, slug) VALUES ($1, $2, $3)",
      [creatorId, relationship.creatorName, creatorSlug],
    );
    await db.query(
      "INSERT INTO creator_profiles (creator_id, bio) VALUES ($1, 'Presence regression fixture')",
      [creatorId],
    );
    await db.query(
      "INSERT INTO subscribers (id, display_name) VALUES ($1, $2)",
      [subscriberId, relationship.subscriberName],
    );
    await db.query(
      "INSERT INTO relationships (id, creator_id, subscriber_id, stage) VALUES ($1, $2, $3, 'Close')",
      [relationshipId, creatorId, subscriberId],
    );
    await db.query(
      `INSERT INTO creator_canon_items (id, creator_id, category, content)
       VALUES ($1, $2, 'stable_fact', 'Likes thoughtful follow-ups.')`,
      [`presence-dedupe-canon-${suffix}`, creatorId],
    );
    await db.query(
      `INSERT INTO creator_personas
       (id, creator_id, key, name, tagline, description, warmth, playfulness,
        flirtation, directness, humour, emoji_level, active)
       VALUES ($1, $2, 'real_me', 'Real Me', '', '', 70, 45, 30, 65, 45, 'low', true)`,
      [`presence-dedupe-persona-${suffix}`, creatorId],
    );
    await db.query(
      `INSERT INTO creator_presence_settings
       (creator_id, proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name)
       VALUES ($1, true, 'NORMAL', '[]'::jsonb, 'UTC')`,
      [creatorId],
    );

    await persistChatExchange(
      relationshipId,
      "I've got a huge presentation tomorrow",
      "I'll check in with you after.",
      false,
      randomUUID(),
    );
    const openLoops = await db.query<{ id: string; due_at: Date | string | null }>(
      `SELECT id, due_at FROM relationship_continuity_memories
       WHERE relationship_id = $1 AND memory_type = 'OPEN_LOOP' AND status = 'active'`,
      [relationshipId],
    );
    assert.equal(openLoops.rows.length, 1);
    const openLoopId = openLoops.rows[0].id;
    assert.ok(openLoops.rows[0].due_at, "presentation Open Loop should have a due time");

    await setCreatorBPresenceState(relationship, "away");
    const advancedState = await setCreatorBPresenceState(relationship, "advance");
    const dueAt = new Date(openLoops.rows[0].due_at!).getTime();
    const simulatedNow = new Date(advancedState.simulatedNow).getTime();
    assert.ok(dueAt <= simulatedNow, "the Open Loop should be due after advancing 25 hours");
    assert.ok(
      dueAt >= simulatedNow - 7 * 24 * 60 * 60 * 1000,
      "the Open Loop should still be within the existing seven-day freshness window",
    );

    let generationCount = 0;
    const options = {
      generateMessage: async () => {
        generationCount += 1;
        return { text: "How did the presentation go?", createsPendingReply: false };
      },
    };
    const firstEvaluation = await evaluateCreatorBPresence(relationship, options);
    if (firstEvaluation.busy) throw new Error("First Presence evaluation unexpectedly found the relationship busy.");
    assert.equal(firstEvaluation.event.decision, "SEND");
    assert.equal(firstEvaluation.event.reason, "DUE_OPEN_LOOP");
    assert.equal(firstEvaluation.event.modality, "TEXT");
    assert.equal(firstEvaluation.event.delivered, true);
    assert.equal(firstEvaluation.event.relatedMemoryId, openLoopId);
    assert.equal(generationCount, 1);

    const secondEvaluation = await evaluateCreatorBPresence(relationship, options);
    if (secondEvaluation.busy) throw new Error("Repeated Presence evaluation unexpectedly found the relationship busy.");
    assert.equal(secondEvaluation.state.simulatedNow, firstEvaluation.state.simulatedNow);
    assert.equal(secondEvaluation.event.decision, "NO_SEND");
    assert.equal(secondEvaluation.event.reason, "ALREADY_DELIVERED");
    assert.equal(secondEvaluation.event.modality, "NO_SEND");
    assert.equal(secondEvaluation.event.delivered, false);
    assert.equal(secondEvaluation.deduplicated, true);
    assert.equal(generationCount, 1, "the repeated opportunity must be stopped before message generation");

    const requestId = stablePresenceRequestId(relationshipId, openLoopId);
    assert.equal(await hasDeliveredPresenceOpportunity(relationshipId, openLoopId, db), true);
    const newOpenLoopId = randomUUID();
    assert.notEqual(stablePresenceRequestId(relationshipId, newOpenLoopId), requestId);
    assert.equal(await hasDeliveredPresenceOpportunity(relationshipId, newOpenLoopId, db), false);
    const proactiveMessages = await db.query<{ id: string }>(
      `SELECT id FROM conversation_messages
       WHERE relationship_id = $1 AND request_id = $2::uuid`,
      [relationshipId, requestId],
    );
    assert.equal(proactiveMessages.rows.length, 1);

    const evaluations = await db.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM relationship_continuity_memories
       WHERE relationship_id = $1 AND memory_type = 'PRESENCE_HISTORY'
         AND metadata->>'kind' = 'EVALUATION'
         AND metadata->>'relatedMemoryId' = $2`,
      [relationshipId, openLoopId],
    );
    assert.equal(evaluations.rows.length, 2);
    assert.deepEqual(
      evaluations.rows
        .map(({ metadata }) => ({
          decision: metadata.decision,
          reason: metadata.reason,
          delivered: metadata.delivered,
        }))
        .sort((left, right) => String(left.decision).localeCompare(String(right.decision))),
      [
        { decision: "NO_SEND", reason: "ALREADY_DELIVERED", delivered: false },
        { decision: "SEND", reason: "DUE_OPEN_LOOP", delivered: true },
      ],
    );

    const unresolvedLoop = await db.query<{ status: string }>(
      "SELECT status FROM relationship_continuity_memories WHERE id = $1 AND relationship_id = $2",
      [openLoopId, relationshipId],
    );
    assert.equal(unresolvedLoop.rows[0]?.status, "active");

    const subscriberReply = await persistChatExchange(
      relationshipId,
      "It went really well.",
      "That's great to hear.",
      false,
      randomUUID(),
    );
    const resolvedLoop = await db.query<{ status: string; metadata: Record<string, unknown> }>(
      "SELECT status, metadata FROM relationship_continuity_memories WHERE id = $1 AND relationship_id = $2",
      [openLoopId, relationshipId],
    );
    assert.equal(resolvedLoop.rows[0]?.status, "resolved");
    const resolution = resolvedLoop.rows[0]?.metadata.resolution as
      | { sourceMessageId?: string; summary?: string }
      | undefined;
    assert.equal(resolution?.sourceMessageId, subscriberReply.messages[0].id);
    assert.equal(resolution?.summary, "Subscriber said the presentation went really well.");
  } finally {
    await db.query("DELETE FROM relationship_continuity_memories WHERE relationship_id = $1", [relationshipId]);
    await db.query("DELETE FROM relationship_memories WHERE relationship_id = $1", [relationshipId]);
    await db.query("DELETE FROM pending_human_replies WHERE relationship_id = $1", [relationshipId]);
    await db.query("DELETE FROM chat_usage_events WHERE relationship_id = $1", [relationshipId]);
    await db.query("DELETE FROM conversation_messages WHERE relationship_id = $1", [relationshipId]);
    await db.query("DELETE FROM relationships WHERE id = $1", [relationshipId]);
    await db.query("DELETE FROM creator_presence_settings WHERE creator_id = $1", [creatorId]);
    await db.query("DELETE FROM creator_expression_samples WHERE creator_id = $1", [creatorId]);
    await db.query("DELETE FROM creator_expression_preferences WHERE creator_id = $1", [creatorId]);
    await db.query("DELETE FROM creator_personas WHERE creator_id = $1", [creatorId]);
    await db.query("DELETE FROM creator_canon_items WHERE creator_id = $1", [creatorId]);
    await db.query("DELETE FROM creator_profiles WHERE creator_id = $1", [creatorId]);
    await db.query("DELETE FROM subscribers WHERE id = $1", [subscriberId]);
    await db.query("DELETE FROM creators WHERE id = $1", [creatorId]);
  }
});