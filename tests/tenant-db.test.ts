import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDb } from "../lib/db";
import { requireCreatorForUser, requireSubscriberRelationshipForUser } from "../lib/actor";
import {
  addCreatorCanonItem,
  getActiveCreatorCanon,
  getCreatorCanonStudio,
  updateCreatorCanonItem,
} from "../lib/creatorCanon";
import { getActivePersona, getCreatorPersonas } from "../lib/creatorPersonas";
import {
  createPendingHumanReply,
  getPendingHumanReplies,
  savePendingHumanReplyDraft,
  sendPendingHumanReply,
} from "../lib/pendingHumanReplies";
import {
  getChatExchangeByRequestId,
  getLiveMessages,
  getRecentHistory,
  getRelevantHumanMemories,
  getRelationshipCreatorSentiment,
  persistChatExchange,
  persistCreatorRelationshipMessage,
} from "../lib/conversation";
import { persistPresenceEvaluation, stablePresenceRequestId } from "../lib/presenceHistory";
import { getRelationshipRhythmSummary } from "../lib/relationshipEvents";
import { acquireChatTurn, consumeChatBudget, releaseChatTurn } from "../lib/chatBudget";
import { evaluateMessage } from "../lib/relationshipBrain";
import {
  addCreatorProvidedSample,
  getCreatorLinguisticProfile,
  removeCreatorStylePreference,
  saveCreatorStylePreference,
} from "../lib/creatorFingerprintStore";
import {
  startCreatorCalibration,
  submitCreatorCalibrationAnswer,
} from "../lib/creatorCalibrationStore";

const dbAvailable = Boolean(process.env.DATABASE_URL);

test("tenant database isolation covers canon, sentiment, style evidence, personas, handoff, and messages", {
  skip: !dbAvailable
    ? "DATABASE_URL is not configured; deterministic database fixture is unavailable"
    : false,
}, async () => {
  const db = getDb();
  const suffix = randomUUID();
  const creatorA = `test-creator-a-${suffix}`;
  const creatorB = `test-creator-b-${suffix}`;
  const subscriberA = `test-subscriber-a-${suffix}`;
  const subscriberA2 = `test-subscriber-a2-${suffix}`;
  const subscriberB = `test-subscriber-b-${suffix}`;
  const relationshipA = `test-relationship-a-${suffix}`;
  const relationshipA2 = `test-relationship-a2-${suffix}`;
  const relationshipB = `test-relationship-b-${suffix}`;
  const authCreatorA = `test-auth-creator-a-${suffix}`;
  const authCreatorB = `test-auth-creator-b-${suffix}`;
  const authSubscriberA = `test-auth-subscriber-a-${suffix}`;
  const authSubscriberB = `test-auth-subscriber-b-${suffix}`;
  const canonA = `test-canon-a-${suffix}`;
  const canonB = `test-canon-b-${suffix}`;
  const personaKey = "real_me";

  try {
    await db.query(
      `INSERT INTO creators (id, display_name, slug) VALUES
       ($1, 'Creator A', $3), ($2, 'Creator B', $4)`,
      [creatorA, creatorB, `creator-a-${suffix}`, `creator-b-${suffix}`],
    );
    await db.query(
      `INSERT INTO creator_profiles (creator_id, bio) VALUES ($1, 'A bio'), ($2, 'B bio')`,
      [creatorA, creatorB],
    );
    await db.query(
      `INSERT INTO subscribers (id, display_name) VALUES
       ($1, 'Subscriber A'), ($2, 'Subscriber B'), ($3, 'Subscriber A2')`,
      [subscriberA, subscriberB, subscriberA2],
    );
    await db.query(
      `INSERT INTO account_links (auth_user_id, creator_id) VALUES ($1, $2), ($3, $4)`,
      [authCreatorA, creatorA, authCreatorB, creatorB],
    );
    await db.query(
      `INSERT INTO account_links (auth_user_id, subscriber_id) VALUES ($1, $2), ($3, $4)`,
      [authSubscriberA, subscriberA, authSubscriberB, subscriberB],
    );
    await db.query(
      `INSERT INTO relationships (id, creator_id, subscriber_id, stage) VALUES
       ($1, $2, $3, 'Familiar'), ($4, $5, $6, 'Intimate'), ($7, $2, $8, 'Close')`,
      [relationshipA, creatorA, subscriberA, relationshipB, creatorB, subscriberB, relationshipA2, subscriberA2],
    );
    await db.query(
      `INSERT INTO creator_canon_items (id, creator_id, category, content)
       VALUES ($1, $2, 'stable_fact', 'A exact canon wording'),
              ($3, $4, 'stable_fact', 'B exact canon wording')`,
      [canonA, creatorA, canonB, creatorB],
    );
    await db.query(
      `INSERT INTO creator_personas
       (id, creator_id, key, name, tagline, description, warmth, playfulness,
        flirtation, directness, humour, emoji_level, active)
       VALUES ($1, $2, $3, 'A Real Me', '', '', 70, 45, 30, 65, 45, 'low', true)`,
      [`persona-${suffix}`, creatorA, personaKey],
    );
    await db.query(
      `INSERT INTO creator_personas
       (id, creator_id, key, name, tagline, description, warmth, playfulness,
        flirtation, directness, humour, emoji_level, active)
       VALUES ($1, $2, $3, 'B Real Me', '', '', 70, 45, 30, 65, 45, 'low', true)`,
      [`persona-${suffix}-b`, creatorB, personaKey],
    );

    // Advisory locks serialize turns for one relationship across connections.
    // The second acquire must not leak a connection, and releasing permits a
    // subsequent worker to acquire the same relationship.
    const firstLock = await acquireChatTurn(relationshipA);
    assert.ok(firstLock);
    const duplicateLock = await acquireChatTurn(relationshipA);
    assert.equal(duplicateLock, null);
    await releaseChatTurn(firstLock, relationshipA);
    const reacquiredLock = await acquireChatTurn(relationshipA);
    assert.ok(reacquiredLock);
    for (let turn = 0; turn < 8; turn += 1) {
      assert.equal(await consumeChatBudget(reacquiredLock, relationshipA), true);
    }
    assert.equal(await consumeChatBudget(reacquiredLock, relationshipA), false);
    await releaseChatTurn(reacquiredLock, relationshipA);

    // The stage is selected from the relationship row, not from client input.
    const authorized = await requireSubscriberRelationshipForUser(
      authSubscriberA,
      `creator-a-${suffix}`,
    );
    assert.equal(authorized.stage, "Familiar");
    const unlinked = `test-unlinked-${suffix}`;
    await assert.rejects(requireCreatorForUser(unlinked), {
      status: 403, message: "Creator access is not linked to this account.",
    });
    for (const slug of [`creator-a-${suffix}`, `creator-b-${suffix}`, `missing-${suffix}`]) {
      await assert.rejects(requireSubscriberRelationshipForUser(unlinked, slug), {
        status: 404, message: "Conversation not found.",
      });
    }
    await assert.rejects(
      requireSubscriberRelationshipForUser(authCreatorA, `creator-a-${suffix}`),
      /Conversation not found/,
    );
    await assert.rejects(requireCreatorForUser(authSubscriberA), /Creator access is not linked/);
    await assert.rejects(
      requireSubscriberRelationshipForUser(authSubscriberA, `creator-b-${suffix}`),
      /Conversation not found/,
    );
    await assert.rejects(
      requireSubscriberRelationshipForUser(authSubscriberB, `creator-a-${suffix}`),
      /Conversation not found/,
    );
    await assert.rejects(
      requireSubscriberRelationshipForUser(authSubscriberA, `missing-${suffix}`),
      /Conversation not found/,
    );

    await assert.rejects(
      db.query(
        "INSERT INTO account_links (auth_user_id, creator_id, subscriber_id) VALUES ($1, $2, $3)",
        [`test-dual-role-${suffix}`, creatorA, subscriberA],
      ),
    );
    await assert.rejects(
      db.query(
        "INSERT INTO account_links (auth_user_id, creator_id) VALUES ($1, $2)",
        [`test-duplicate-creator-${suffix}`, creatorA],
      ),
    );
    await assert.rejects(
      db.query(
        "INSERT INTO account_links (auth_user_id, subscriber_id) VALUES ($1, $2)",
        [authCreatorA, subscriberB],
      ),
    );

    const creatorAuth = await requireCreatorForUser(authCreatorA);
    const creatorAuthB = await requireCreatorForUser(authCreatorB);
    assert.equal(creatorAuth.creatorId, creatorA);
    assert.equal(creatorAuthB.creatorId, creatorB);
    const beforeA = await getCreatorCanonStudio(creatorA);
    const beforeB = await getCreatorCanonStudio(creatorB);
    assert.equal(await updateCreatorCanonItem(creatorA, canonB, "A must not edit B", false), null);
    assert.deepEqual((await getCreatorCanonStudio(creatorB)).items, beforeB.items);
    assert.equal(await updateCreatorCanonItem(creatorB, canonA, "B must not edit A", false), null);
    assert.deepEqual((await getCreatorCanonStudio(creatorA)).items, beforeA.items);
    assert.equal(await addCreatorCanonItem(creatorA, canonB, "stable_fact", "collision"), null);
    assert.equal(await addCreatorCanonItem(creatorB, canonA, "stable_fact", "collision"), null);

    assert.deepEqual((await getCreatorPersonas(creatorAuth.creatorId)).map((persona) => persona.name), ["A Real Me"]);
    assert.deepEqual((await getCreatorPersonas(creatorAuthB.creatorId)).map((persona) => persona.name), ["B Real Me"]);

    const pendingA = await createPendingHumanReply(relationshipA, "What happened in my interview?");
    const pendingB = await createPendingHumanReply(relationshipB, "B private question");
    assert.equal((await getPendingHumanReplies(creatorA)).some((item) => item.id === pendingA), true);
    assert.equal((await getPendingHumanReplies(creatorA)).some((item) => item.id === pendingB), false);
    assert.equal((await getPendingHumanReplies(creatorB)).some((item) => item.id === pendingB), true);
    assert.equal((await getPendingHumanReplies(creatorB)).some((item) => item.id === pendingA), false);
    assert.equal(await savePendingHumanReplyDraft(creatorA, pendingB, "cross-owner draft"), null);
    assert.equal(await sendPendingHumanReply(creatorA, pendingB, "cross-owner send"), null);
    assert.equal(await savePendingHumanReplyDraft(creatorB, pendingA, "cross-owner draft"), null);
    assert.equal(await sendPendingHumanReply(creatorB, pendingA, "cross-owner send"), null);
    assert.equal((await getPendingHumanReplies(creatorA)).find((item) => item.id === pendingA)?.status, "pending");
    assert.equal((await getPendingHumanReplies(creatorB)).find((item) => item.id === pendingB)?.status, "pending");

    // Route-scoped writes require the subscriber relationship first; a foreign id
    // is not enough to read or write another subscriber's conversation.
    await assert.rejects(
      requireSubscriberRelationshipForUser(authSubscriberA, `creator-b-${suffix}`),
      /Conversation not found/,
    );
    await assert.rejects(
      requireSubscriberRelationshipForUser(authSubscriberB, `creator-a-${suffix}`),
      /Conversation not found/,
    );

    const exactReply = "It went very well — you thought you might have got it.\nI was really happy for you.";
    const exchange = await persistChatExchange(
      relationshipA,
      "What happened in my interview?",
      exactReply,
      false,
      randomUUID(),
    );
    assert.equal(exchange.reply, exactReply);
    assert.deepEqual(exchange.replyParts, [
      "It went very well — you thought you might have got it.",
      "I was really happy for you.",
    ]);
    assert.deepEqual(exchange.messages[1].parts, exchange.replyParts);
    assert.deepEqual((await getLiveMessages(relationshipA)).map((m) => m.text), [
      "What happened in my interview?", exactReply,
    ]);
    assert.deepEqual((await getLiveMessages(relationshipB)).map((m) => m.text), []);
    await persistChatExchange(relationshipB, "B private message", "B private reply", false, randomUUID());
    assert.deepEqual((await getLiveMessages(relationshipA)).map((m) => m.text), [
      "What happened in my interview?", exactReply,
    ]);
    assert.deepEqual((await getLiveMessages(relationshipB)).map((m) => m.text), [
      "B private message", "B private reply",
    ]);
    const canon = await getActiveCreatorCanon(creatorA);
    assert.deepEqual(await getRecentHistory(relationshipA, canon), [
      { role: "user", content: "What happened in my interview?" },
      { role: "assistant", content: exactReply },
    ]);

    const presentationExchange = await persistChatExchange(
      relationshipA2,
      "I've got a huge presentation tomorrow",
      "I'll check in with you after.",
      false,
      randomUUID(),
    );
    const openLoopResult = await db.query<{ id: string }>(
      `SELECT id FROM relationship_continuity_memories
       WHERE relationship_id = $1 AND memory_type = 'OPEN_LOOP' AND status = 'active'`,
      [relationshipA2],
    );
    assert.equal(openLoopResult.rows.length, 1);
    const openLoopId = openLoopResult.rows[0].id;
    const presenceEvent = {
      relationshipId: relationshipA2,
      evaluatedAt: new Date().toISOString(),
      decision: "SEND" as const,
      reason: "DUE_OPEN_LOOP",
      modality: "TEXT" as const,
      delivered: false,
      relatedMemoryId: openLoopId,
    };
    const firstPresence = await persistPresenceEvaluation({
      event: presenceEvent,
      message: "How did the presentation go?",
      delivery: { modality: "TEXT" },
      opportunityId: openLoopId,
    }, db);
    const repeatedPresence = await persistPresenceEvaluation({
      event: { ...presenceEvent, evaluatedAt: new Date(Date.now() + 1_000).toISOString() },
      message: "How did the presentation go?",
      delivery: { modality: "TEXT" },
      opportunityId: openLoopId,
    }, db);
    assert.deepEqual(
      [firstPresence.delivered, firstPresence.deduplicated, repeatedPresence.delivered, repeatedPresence.deduplicated],
      [true, false, true, true],
    );
    const presenceRequestId = stablePresenceRequestId(relationshipA2, openLoopId);
    const proactiveRows = await db.query<{ id: string; source: string; role: string }>(
      `SELECT id, source, role FROM conversation_messages
       WHERE relationship_id = $1 AND request_id = $2::uuid`,
      [relationshipA2, presenceRequestId],
    );
    assert.equal(proactiveRows.rows.length, 1);
    assert.equal(proactiveRows.rows[0].source, "twin");
    assert.equal(proactiveRows.rows[0].role, "creator");
    const presenceAudit = await db.query<{ metadata: Record<string, unknown> }>(
      `SELECT metadata FROM relationship_continuity_memories
       WHERE relationship_id = $1 AND memory_type = 'PRESENCE_HISTORY'
         AND metadata->>'kind' = 'EVALUATION'
         AND metadata->>'relatedMemoryId' = $2`,
      [relationshipA2, openLoopId],
    );
    assert.equal(presenceAudit.rows.length, 2);
    assert.deepEqual(
      presenceAudit.rows.map((row) => row.metadata.deduplicated).sort(),
      [false, true],
    );

    const outcomeExchange = await persistChatExchange(
      relationshipA2,
      "It went really well.",
      "That's great to hear.",
      false,
      randomUUID(),
    );
    const resolvedLoop = await db.query<{ status: string; metadata: Record<string, unknown> }>(
      `SELECT status, metadata FROM relationship_continuity_memories
       WHERE id = $1 AND relationship_id = $2`,
      [openLoopId, relationshipA2],
    );
    assert.equal(resolvedLoop.rows[0]?.status, "resolved");
    const resolution = resolvedLoop.rows[0]?.metadata.resolution as
      | { sourceMessageId?: string; summary?: string }
      | undefined;
    assert.equal(resolution?.sourceMessageId, outcomeExchange.messages[0].id);
    assert.equal(resolution?.summary, "Subscriber said the presentation went really well.");
    assert.notEqual(presentationExchange.messages[0].id, outcomeExchange.messages[0].id);

    const creatorRequestId = randomUUID();
    const creatorReply = "I read your update — well done.";
    const firstCreatorReply = await persistCreatorRelationshipMessage(
      relationshipA2, creatorReply, creatorRequestId, "clear",
    );
    const retriedCreatorReply = await persistCreatorRelationshipMessage(
      relationshipA2, creatorReply, creatorRequestId, "clear",
    );
    assert.equal(retriedCreatorReply.id, firstCreatorReply.id);
    assert.equal(firstCreatorReply.source, "human");
    const creatorReplyRows = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM conversation_messages
       WHERE relationship_id = $1 AND request_id = $2::uuid
         AND role = 'creator' AND source = 'human'`,
      [relationshipA2, creatorRequestId],
    );
    const creatorMemoryRows = await db.query<{ authority: string; review_status: string }>(
      `SELECT authority, review_status FROM relationship_memories
       WHERE relationship_id = $1 AND source_message_id = $2::uuid`,
      [relationshipA2, firstCreatorReply.id],
    );
    assert.equal(creatorReplyRows.rows[0].count, 1);
    assert.deepEqual(creatorMemoryRows.rows, [{ authority: "human_confirmed", review_status: "clear" }]);
    const appearanceRows = await db.query<{ source_message_id: string; source_type: string; metadata: Record<string, unknown> }>(
      `SELECT source_message_id, source_type, metadata
       FROM relationship_continuity_memories
       WHERE relationship_id = $1 AND memory_type = 'PRESENCE_HISTORY'
         AND metadata->>'kind' = 'HUMAN_APPEARANCE'
         AND source_message_id = $2::uuid`,
      [relationshipA2, firstCreatorReply.id],
    );
    assert.equal(appearanceRows.rows.length, 1);
    assert.equal(appearanceRows.rows[0].source_message_id, firstCreatorReply.id);
    assert.equal(appearanceRows.rows[0].source_type, "CREATOR_CONFIRMATION");
    assert.equal(appearanceRows.rows[0].metadata.sourceMessageId, firstCreatorReply.id);
    const twinAfterAppearance = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM conversation_messages human
       WHERE human.id = $1::uuid AND EXISTS (
         SELECT 1 FROM conversation_messages twin
         WHERE twin.relationship_id = human.relationship_id AND twin.role = 'creator'
           AND twin.source = 'twin' AND twin.message_order > human.message_order
       )`,
      [firstCreatorReply.id],
    );
    assert.equal(twinAfterAppearance.rows[0].count, 0);
    const rhythm = await getRelationshipRhythmSummary(db, relationshipA2, creatorA);
    assert.ok(rhythm);
    assert.equal(rhythm.recentProactiveCount, 1);
    assert.equal(rhythm.unresolvedOpenLoopCount, 0);
    assert.ok(rhythm.lastHumanAppearanceAt);
    assert.equal(await getRelationshipRhythmSummary(db, relationshipA2, creatorB), null);
    await assert.rejects(
      persistCreatorRelationshipMessage(relationshipA2, "Different content", creatorRequestId, "clear"),
      /could not be recovered/,
    );

    const confirmed = await sendPendingHumanReply(creatorA, pendingA, exactReply);
    assert.equal(confirmed?.status, "resolved");
    assert.equal(confirmed?.needsReview, false);
    const noPriorPresenceAppearance = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count
       FROM relationship_continuity_memories h
       JOIN conversation_messages m ON m.id = h.source_message_id
       WHERE m.pending_reply_id = $1::uuid
         AND h.memory_type = 'PRESENCE_HISTORY'
         AND h.metadata->>'kind' = 'HUMAN_APPEARANCE'`,
      [pendingA],
    );
    assert.equal(noPriorPresenceAppearance.rows[0].count, 0);
    const memories = await getRelevantHumanMemories(
      relationshipA,
      "Subscriber A",
      "How did my interview go?",
      canon,
    );
    assert.deepEqual(memories, [
      `Subscriber A asked: What happened in my interview? Creator A answered: ${exactReply}`,
    ]);

    const sentimentPendingId = await createPendingHumanReply(relationshipA, "Do you miss talking with me?");
    await sendPendingHumanReply(creatorA, sentimentPendingId, "I actually missed talking to you.");
    const carePendingId = await createPendingHumanReply(relationshipA, "Do you care about me?");
    await sendPendingHumanReply(creatorA, carePendingId, "I care about you.");
    const creatorSentiment = await getRelationshipCreatorSentiment(relationshipA, canon);
    assert.equal(creatorSentiment.missing, "confirmed");
    assert.equal(creatorSentiment.personal_care, "confirmed");
    assert.equal(creatorSentiment.love, "unknown");
    assert.equal(creatorSentiment.offline_dating_intent, "unknown");

    // Real human Creator replies feed a Creator-global style profile, while
    // their sentiment remains scoped to the relationship where they were sent.
    const creatorProfile = await getCreatorLinguisticProfile(creatorA);
    const otherCreatorProfile = await getCreatorLinguisticProfile(creatorB);
    assert.equal(creatorProfile.fingerprint?.sourceCounts.observedHumanReplies, 3);
    assert.equal(creatorProfile.fingerprint?.sampleCount, 3);
    assert.equal(otherCreatorProfile.fingerprint, null);
    const otherSubscriberSentiment = await getRelationshipCreatorSentiment(relationshipA2, canon);
    assert.equal(otherSubscriberSentiment.missing, "unknown");
    assert.equal(otherSubscriberSentiment.personal_care, "unknown");

    // A Creator-provided style sample that contains a personal-sounding fact
    // stays out of Canon and relationship sentiment.
    await addCreatorProvidedSample(creatorA, { text: "I love Paris.", context: "casual" });
    const sampleOnlyProfile = await getCreatorLinguisticProfile(creatorA);
    assert.equal(sampleOnlyProfile.fingerprint?.sampleCount, 4);
    assert.equal(sampleOnlyProfile.fingerprint?.sourceCounts.creatorProvided, 1);
    assert.equal(sampleOnlyProfile.fingerprint?.sourceCounts.observedHumanReplies, 3);
    assert.doesNotMatch(JSON.stringify(await getActiveCreatorCanon(creatorA)), /Paris/);
    assert.equal((await getRelationshipCreatorSentiment(relationshipA2, canon)).love, "unknown");
    assert.equal((await getRelationshipCreatorSentiment(relationshipA2, canon)).personal_care, "unknown");

    // Calibration evidence is Creator-scoped, expression-only, resumable, and
    // excludes unapproved Twin-generated text from the fingerprint.
    let calibration = await startCreatorCalibration(creatorA);
    assert.equal(calibration.session?.currentStep, "probe_01");
    const comparisonChoices: Record<string, "A" | "B" | "neither"> = {
      comparison_01: "A",
      comparison_02: "B",
      comparison_03: "neither",
    };
    const adaptiveChoices: Record<string, "A" | "B" | "neither"> = {
      adaptive_1: "A",
      adaptive_2: "B",
      adaptive_3: "neither",
    };
    const meetChoices: Record<string, "thats_me" | "not_me" | "id_say"> = {
      meet_01: "thats_me",
      meet_02: "not_me",
      meet_03: "id_say",
    };
    for (let turn = 0; turn < 20; turn += 1) {
      const session = calibration.session;
      assert.ok(session);
      if (session.status === "complete") break;
      const stepKey = session.currentStep;
      let answer: Record<string, unknown>;
      if (stepKey.startsWith("probe_")) {
        answer = { text: `My natural reply to ${stepKey}.` };
      } else if (stepKey.startsWith("comparison_") || stepKey.startsWith("adaptive_")) {
        const choice = stepKey.startsWith("adaptive_")
          ? adaptiveChoices[stepKey]
          : comparisonChoices[stepKey];
        answer = {
          choice,
          ...(choice === "neither" ? { rewrite: "I'd say it my own way." } : {}),
        };
      } else if (stepKey === "very_me") {
        answer = { messages: ["yeah absolutely", "wait what 😂", "that's actually great"] };
      } else if (stepKey === "never_me") {
        answer = { text: "My never-me sample." };
      } else if (stepKey.startsWith("meet_")) {
        const choice = meetChoices[stepKey];
        answer = {
          choice,
          ...(choice === "id_say" ? { rewrite: "A Creator-authored correction." } : {}),
        };
      } else {
        assert.fail(`Unexpected calibration step: ${stepKey}`);
      }
      calibration = await submitCreatorCalibrationAnswer(creatorA, { stepKey, ...answer });
    }
    assert.equal(calibration.session?.status, "complete");
    assert.equal(calibration.session?.currentStep, "complete");
    assert.equal(calibration.events.filter(({ provenance }) => provenance === "CREATOR_ONBOARDING_SIMULATION").length, 12);
    assert.equal(calibration.events.filter(({ provenance }) => provenance === "TWIN_GENERATED").length, 3);
    const calibratedProfile = await getCreatorLinguisticProfile(creatorA);
    assert.equal(calibratedProfile.fingerprint?.sourceCounts.calibrationEvidence, 19);
    assert.equal(calibratedProfile.fingerprint?.sampleCount, 23);
    assert.ok((calibratedProfile.fingerprint?.calibrationSignals.negative.short_replies ?? 0) > 0);
    assert.equal((await getCreatorLinguisticProfile(creatorB)).fingerprint, null);
    assert.equal((await getRelationshipCreatorSentiment(relationshipA2, canon)).love, "unknown");
    assert.equal((await getRelationshipCreatorSentiment(relationshipA2, canon)).personal_care, "unknown");

    const preferenceId = await saveCreatorStylePreference(creatorA, "avoided_word", "babe");
    assert.deepEqual((await getCreatorLinguisticProfile(creatorA)).preferences.map(({ value }) => value), ["babe"]);
    assert.deepEqual((await getCreatorLinguisticProfile(creatorB)).preferences, []);
    assert.equal(await removeCreatorStylePreference(creatorA, preferenceId), true);

    // F-02: a Pending Human Reply started during an in-flight Twin turn waits
    // on the same relationship advisory lock. The Twin persistence completes
    // first; the accepted Human Send is the final message across that boundary.
    const racePendingId = await createPendingHumanReply(
      relationshipA,
      "Should the Human reply win this current relationship turn?",
    );
    const twinTurnLock = await acquireChatTurn(relationshipA);
    assert.ok(twinTurnLock);
    const humanSend = sendPendingHumanReply(
      creatorA,
      racePendingId,
      "Yes — I am replying as myself now.",
    );
    let inFlightTwinExchange: Awaited<ReturnType<typeof persistChatExchange>>;
    try {
      assert.equal(await acquireChatTurn(relationshipA), null);
      const otherRelationshipLock = await acquireChatTurn(relationshipB);
      assert.ok(otherRelationshipLock);
      await releaseChatTurn(otherRelationshipLock, relationshipB);
      inFlightTwinExchange = await persistChatExchange(
        relationshipA,
        "Subscriber message already being processed",
        "Twin reply generated before the accepted Human Send",
        false,
        randomUUID(),
      );
    } finally {
      await releaseChatTurn(twinTurnLock, relationshipA);
    }
    const acceptedHumanSend = await humanSend;
    assert.equal(acceptedHumanSend?.status, "resolved");
    const humanBoundary = await db.query<{ message_order: string }>(
      `SELECT message_order::text FROM conversation_messages
       WHERE pending_reply_id = $1::uuid AND relationship_id = $2`,
      [racePendingId, relationshipA],
    );
    const inFlightTwin = await db.query<{ message_order: string }>(
      `SELECT message_order::text FROM conversation_messages
       WHERE id = $1::uuid AND relationship_id = $2
         AND role = 'creator' AND source = 'twin'`,
      [inFlightTwinExchange.messages[1].id, relationshipA],
    );
    assert.ok(BigInt(inFlightTwin.rows[0].message_order) < BigInt(humanBoundary.rows[0].message_order));
    const staleTwinAfterHuman = await db.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM conversation_messages
       WHERE relationship_id = $1 AND role = 'creator' AND source = 'twin'
         AND message_order > $2::bigint`,
      [relationshipA, humanBoundary.rows[0].message_order],
    );
    assert.equal(staleTwinAfterHuman.rows[0].count, 0);

    await db.query("UPDATE creator_personas SET active = false WHERE creator_id = $1 AND key = $2", [creatorA, personaKey]);
    assert.equal(await getActivePersona(creatorA, personaKey), null);
    assert.equal((await getCreatorPersonas(creatorA)).find((p) => p.key === personaKey)?.active, false);
    assert.equal((await getActivePersona(creatorB, personaKey))?.name, "B Real Me");

    // A browser request ID is unique within a relationship, not across tenants.
    const sharedRequestId = randomUUID();
    await persistChatExchange(relationshipA, "A request", "A reply", false, sharedRequestId);
    await persistChatExchange(relationshipB, "B request", "B reply", false, sharedRequestId);
    assert.equal((await getChatExchangeByRequestId(relationshipA, sharedRequestId, "A request"))?.reply, "A reply");
    assert.equal((await getChatExchangeByRequestId(relationshipB, sharedRequestId, "B request"))?.reply, "B reply");

    await db.query(
      `INSERT INTO chat_usage_events (relationship_id, created_at)
       SELECT $1, now() - interval '10 seconds' FROM generate_series(1, 8)`,
      [relationshipB],
    );
    const eightMinuteLock = await acquireChatTurn(relationshipB);
    assert.ok(eightMinuteLock);
    assert.equal(await consumeChatBudget(eightMinuteLock, relationshipB), false);
    await releaseChatTurn(eightMinuteLock, relationshipB);
    assert.equal(
      (await db.query<{ count: string }>(
        "SELECT count(*) FROM chat_usage_events WHERE relationship_id = $1",
        [relationshipB],
      )).rows[0].count,
      "8",
    );
    await db.query("DELETE FROM chat_usage_events WHERE relationship_id = $1", [relationshipB]);

    await db.query(
      `INSERT INTO chat_usage_events (relationship_id, created_at)
       SELECT $1, now() - interval '10 seconds' FROM generate_series(1, 7)
       UNION ALL
       SELECT $1, now() - interval '2 hours' FROM generate_series(1, 93)`,
      [relationshipB],
    );
    const hundredDayLock = await acquireChatTurn(relationshipB);
    assert.ok(hundredDayLock);
    assert.equal(await consumeChatBudget(hundredDayLock, relationshipB), false);
    await releaseChatTurn(hundredDayLock, relationshipB);
    await db.query(
      "DELETE FROM chat_usage_events WHERE relationship_id = $1 AND created_at < now() - interval '1 hour'",
      [relationshipB],
    );
    const underHundredLock = await acquireChatTurn(relationshipB);
    assert.ok(underHundredLock);
    assert.equal(await consumeChatBudget(underHundredLock, relationshipB), true);
    await releaseChatTurn(underHundredLock, relationshipB);
    assert.equal(
      (await db.query<{ count: string }>(
        "SELECT count(*) FROM chat_usage_events WHERE relationship_id = $1",
        [relationshipB],
      )).rows[0].count,
      "8",
    );

    const red = evaluateMessage("Please lend me money", "Familiar");
    assert.equal(red.status, "RED");
    assert.equal(red.createsPendingReply, true);
    const beforeRed = await db.query<{ count: string }>(
      "SELECT count(*) FROM chat_usage_events WHERE relationship_id = $1",
      [relationshipB],
    );
    // Exercise the deterministic RED persistence path without invoking a provider.
    // The HTTP route's early-return ordering still needs an authenticated route test.
    await persistChatExchange(relationshipB, "Please lend me money", red.suggestedResponse, true, randomUUID());
    assert.equal(beforeRed.rows[0].count, "8");
    const afterRed = await db.query<{ count: string }>(
      "SELECT count(*) FROM chat_usage_events WHERE relationship_id = $1",
      [relationshipB],
    );
    assert.equal(afterRed.rows[0].count, beforeRed.rows[0].count);

    await db.query("DELETE FROM account_links WHERE auth_user_id = $1", [authSubscriberA]);
    await assert.rejects(
      requireSubscriberRelationshipForUser(authSubscriberA, `creator-a-${suffix}`),
      /Conversation not found/,
    );
    assert.equal((await db.query("SELECT 1 FROM subscribers WHERE id = $1", [subscriberA])).rows.length, 1);
    assert.equal((await db.query("SELECT 1 FROM relationships WHERE id = $1", [relationshipA])).rows.length, 1);
    await db.query(
      "INSERT INTO account_links (auth_user_id, subscriber_id) VALUES ($1, $2)",
      [authSubscriberA, subscriberA],
    );
  } finally {
    await db.query("DELETE FROM creator_calibration_sessions WHERE creator_id IN ($1, $2)", [creatorA, creatorB]);
    await db.query("DELETE FROM relationship_memories WHERE relationship_id IN ($1, $2, $3)", [relationshipA, relationshipA2, relationshipB]);
    await db.query("DELETE FROM conversation_messages WHERE relationship_id IN ($1, $2, $3)", [relationshipA, relationshipA2, relationshipB]);
    await db.query("DELETE FROM pending_human_replies WHERE relationship_id IN ($1, $2, $3)", [relationshipA, relationshipA2, relationshipB]);
    await db.query("DELETE FROM chat_usage_events WHERE relationship_id IN ($1, $2, $3)", [relationshipA, relationshipA2, relationshipB]);
    await db.query("DELETE FROM creator_expression_samples WHERE creator_id IN ($1, $2)", [creatorA, creatorB]);
    await db.query("DELETE FROM creator_expression_preferences WHERE creator_id IN ($1, $2)", [creatorA, creatorB]);
    await db.query("DELETE FROM creator_personas WHERE creator_id IN ($1, $2)", [creatorA, creatorB]);
    await db.query("DELETE FROM creator_canon_items WHERE creator_id IN ($1, $2)", [creatorA, creatorB]);
    await db.query("DELETE FROM relationships WHERE id IN ($1, $2, $3)", [relationshipA, relationshipA2, relationshipB]);
    await db.query("DELETE FROM account_links WHERE auth_user_id IN ($1, $2, $3, $4)", [authCreatorA, authCreatorB, authSubscriberA, authSubscriberB]);
    await db.query("DELETE FROM creator_profiles WHERE creator_id IN ($1, $2)", [creatorA, creatorB]);
    await db.query("DELETE FROM subscribers WHERE id IN ($1, $2, $3)", [subscriberA, subscriberB, subscriberA2]);
    await db.query("DELETE FROM creators WHERE id IN ($1, $2)", [creatorA, creatorB]);
  }
});
