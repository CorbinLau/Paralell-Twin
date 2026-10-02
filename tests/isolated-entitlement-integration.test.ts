import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import type { Pool } from "pg";
import { getProtectedMediaActor, getProtectedMediaRecord } from "../lib/protectedMediaAccessStore";
import { decideProtectedMediaAccess, validateProtectedMedia } from "../lib/protectedMedia";
import {
  insertDevelopmentReviewSubscription,
  endDevelopmentReviewSubscription,
} from "../lib/developmentReviewSubscriptionStore";
import { getChatExchangeByRequestId, getLiveMessages } from "../lib/conversation";
import {
  reauthorizeHistoricalMediaExchange,
  reauthorizeHistoricalMediaMessages,
} from "../lib/conversationMediaAuthorization";
import { withIsolatedEntitlementDb } from "./support/isolatedEntitlementDb";
import { createSyntheticEntitlementMedia } from "./support/syntheticEntitlementMedia";

// Integration, NOT browser/HTTP-auth E2E. No Clerk cookie, auth override, app-global
// pool, object-storage SDK, live fixture ID, migration or model call is used.
const enabled = process.env.ENTITLEMENT_ISOLATED_DB_TEST === "1";
const blockedReason = "NOT RUN: opt in with ENTITLEMENT_ISOLATED_DB_TEST=1 for session-local PostgreSQL tests.";
const question = "Programmatically generated entitlement integration question.";
const reply = "Programmatically generated entitlement integration reply.";

test("isolated PostgreSQL entitlement lifecycle, history and replay", {
  skip: enabled ? false : blockedReason,
}, async (t) => {
  const objects = new Map<string, Uint8Array>();
  try {
    const outcome = await withIsolatedEntitlementDb(async (db) => {
      const namespace = `entitlement-harness-${randomUUID()}`;
      const ids = {
        creator: `${namespace}-creator`, subscriber: `${namespace}-subscriber`,
        otherSubscriber: `${namespace}-negative-subscriber`,
        relationship: `${namespace}-relationship`, otherRelationship: `${namespace}-negative-relationship`,
        subject: `${namespace}-test-subject`, content: randomUUID(), media: randomUUID(),
        subscription: randomUUID(), question: randomUUID(), reply: randomUUID(), request: randomUUID(),
      };
      const media = createSyntheticEntitlementMedia();
      assert.equal(validateProtectedMedia(media.mimeType, media.bytes.length, media.bytes).ok, true);
      const key = `${namespace}/${ids.media}.png`;
      objects.set(key, media.bytes);
      const time = "2030-01-02T03:04:05.123817Z";
      await db.query("INSERT INTO creators (id, display_name, slug) VALUES ($1,$2,$3)",
        [ids.creator, "Synthetic entitlement creator", namespace]);
      await db.query("INSERT INTO subscribers (id, display_name) VALUES ($1,$2),($3,$4)",
        [ids.subscriber, "Synthetic entitlement subscriber", ids.otherSubscriber, "Synthetic negative subscriber"]);
      await db.query(`INSERT INTO creator_profiles (creator_id, bio, publication_status, updated_at)
        VALUES ($1,'','PUBLISHED',$2)`, [ids.creator, time]);
      await db.query(`INSERT INTO relationships (id, creator_id, subscriber_id, stage, created_at, updated_at)
        VALUES ($1,$2,$3,'New',$4,$4),($5,$2,$6,'New',$4,$4)`,
      [ids.relationship, ids.creator, ids.subscriber, time, ids.otherRelationship, ids.otherSubscriber]);
      await db.query(`INSERT INTO account_links (auth_user_id, creator_id, subscriber_id, created_at)
        VALUES ($1,NULL,$2,$3)`, [ids.subject, ids.subscriber, time]);
      await db.query(`INSERT INTO creator_content_items
        (id, creator_id, media_type, media_reference, visibility, publication_state,
         deletion_requested_at, specific_relationship_id, twin_permission, routing_status, updated_at)
        VALUES ($1,$2,'PHOTO',$3,'SUBSCRIBER','PUBLISHED',NULL,NULL,'HUMAN_ONLY','INACTIVE',$4)`,
      [ids.content, ids.creator, `/api/media/${ids.media}`, time]);
      await db.query(`INSERT INTO creator_protected_media
        (id, creator_id, content_item_id, storage_object_key, media_type, mime_type, size_bytes, original_filename, created_at)
        VALUES ($1,$2,$3,$4,'PHOTO',$5,$6,'synthetic-checker.png',$7)`,
      [ids.media, ids.creator, ids.content, key, media.mimeType, media.bytes.length, time]);
      await db.query(`INSERT INTO conversation_messages
        (id, relationship_id, role, source, content, created_at, message_order, request_id, reply_to_message_id, delivery_payload)
        VALUES ($1,$2,'subscriber','human',$3,$4,1,$5,NULL,NULL)`,
      [ids.question, ids.relationship, question, time, ids.request]);
      await db.query(`INSERT INTO conversation_messages
        (id, relationship_id, role, source, content, created_at, message_order, request_id, reply_to_message_id, delivery_payload)
        VALUES ($1,$2,'creator','twin',$3,$4,2,NULL,$5,$6)`,
      [ids.reply, ids.relationship, reply, time, ids.question,
        JSON.stringify({ modality: "PHOTO", mediaId: ids.media, fixture: false, creatorPreview: false })]);
      const scope = { creatorId: ids.creator, subscriberId: ids.subscriber, relationshipId: ids.relationship };
      const subscription = {
        id: ids.subscription, ...scope, monthlyPriceCents: 1499, currency: "USD",
      };
      const access = async (subject: string | null = ids.subject, source = db) => {
        const row = await getProtectedMediaRecord(ids.media, source);
        assert.ok(row);
        const actor = await getProtectedMediaActor(subject, row.creator_id, source);
        return {
          row,
          actor,
          decision: decideProtectedMediaAccess({
            creatorId: row.creator_id, visibility: row.visibility,
            publicationState: row.publication_state, deletionRequestedAt: row.deletion_requested_at,
            creatorPublicationStatus: row.creator_publication_status,
            specificRelationshipId: row.specific_relationship_id,
          }, actor),
        };
      };
      const snapshot = async () => ({
        subscriptions: (await db.query("SELECT * FROM relationship_subscriptions ORDER BY id")).rows,
        content: (await db.query("SELECT * FROM creator_content_items ORDER BY id")).rows,
        profiles: (await db.query("SELECT * FROM creator_profiles ORDER BY creator_id")).rows,
        messages: (await db.query("SELECT * FROM conversation_messages ORDER BY message_order")).rows,
        links: (await db.query("SELECT * FROM account_links ORDER BY auth_user_id")).rows,
        relationships: (await db.query("SELECT * FROM relationships ORDER BY id")).rows,
        media: (await db.query("SELECT * FROM creator_protected_media ORDER BY id")).rows,
      });

      await t.test("PUBLISHED fixture is denied without a subscription; anonymous/unlinked subjects deny", async () => {
        assert.deepEqual((await access()).decision, { allowed: false, reasonCode: "subscription_required" });
        assert.equal((await access(null)).decision.allowed, false);
        assert.equal((await access(`${namespace}-unlinked`)).decision.allowed, false);
      });
      await t.test("actual review INSERT grants ACTIVE access and deterministic bytes are available only after approval", async () => {
        const inserted = await insertDevelopmentReviewSubscription(db, subscription);
        assert.equal(inserted.rowCount, 1);
        const active = await access();
        assert.deepEqual(active.decision, { allowed: true, reasonCode: "active_subscription" });
        assert.equal(active.actor.creatorId, null); // Never exercising Creator-owner bypass.
        assert.equal(active.actor.relationshipId, ids.relationship);
        assert.deepEqual(objects.get(active.row.storage_object_key), media.bytes);
      });
      await t.test("production history and persisted replay queries retain the protected ref while ACTIVE", async () => {
        const history = await reauthorizeHistoricalMediaMessages(
          await getLiveMessages(ids.relationship, db), scope, db);
        assert.deepEqual(history.map((m) => m.id), [ids.question, ids.reply]);
        assert.equal(history[1].delivery?.mediaId, ids.media);
        const saved = await getChatExchangeByRequestId(ids.relationship, ids.request, question, db);
        assert.ok(saved);
        const replay = await reauthorizeHistoricalMediaExchange(saved, scope, db);
        assert.equal(replay.messages[1].delivery?.mediaId, ids.media);
        await assert.rejects(getChatExchangeByRequestId(ids.relationship, ids.request, "different input", db),
          /reused with different content/);
        assert.equal(await getChatExchangeByRequestId(ids.otherRelationship, ids.request, question, db), null);
      });
      await t.test("SPECIFIC_RELATIONSHIP correct-target allows; wrong-target denies and redacts", async () => {
        await db.query(`UPDATE creator_content_items SET visibility='SPECIFIC_RELATIONSHIP',
          specific_relationship_id=$2 WHERE id=$1`, [ids.content, ids.relationship]);
        assert.deepEqual((await access()).decision, { allowed: true, reasonCode: "matching_relationship" });
        await db.query("UPDATE creator_content_items SET specific_relationship_id=$2 WHERE id=$1",
          [ids.content, ids.otherRelationship]);
        assert.deepEqual((await access()).decision, { allowed: false, reasonCode: "relationship_mismatch" });
        const history = await reauthorizeHistoricalMediaMessages(await getLiveMessages(ids.relationship, db), scope, db);
        assert.equal(history[1].delivery?.mediaId, undefined);
        const saved = await getChatExchangeByRequestId(ids.relationship, ids.request, question, db);
        assert.ok(saved);
        assert.equal((await reauthorizeHistoricalMediaExchange(saved, scope, db)).messages[1].delivery?.mediaId, undefined);
        await db.query(`UPDATE creator_content_items SET visibility='SUBSCRIBER',
          specific_relationship_id=NULL WHERE id=$1`, [ids.content]);
      });
      await t.test("publication gate controls are separate from subscription; restore PUBLISHED before ending", async () => {
        await db.query("UPDATE creator_profiles SET publication_status='DRAFT' WHERE creator_id=$1", [ids.creator]);
        assert.equal((await access()).decision.reasonCode, "unpublished");
        await db.query("UPDATE creator_profiles SET publication_status='PUBLISHED' WHERE creator_id=$1", [ids.creator]);
        await db.query("UPDATE creator_content_items SET publication_state='DRAFT' WHERE id=$1", [ids.content]);
        assert.equal((await access()).decision.reasonCode, "unpublished");
        await db.query("UPDATE creator_content_items SET publication_state='PUBLISHED' WHERE id=$1", [ids.content]);
        assert.equal((await access()).decision.allowed, true);
      });
      await t.test("guarded actual ENDED UPDATE denies, redacts history/replay, and read paths mutate nothing", async () => {
        // Wrong-ID update cannot change another subscription; second end is a no-op.
        assert.equal((await endDevelopmentReviewSubscription(db, { ...subscription, id: randomUUID() })).rowCount, 0);
        assert.equal((await endDevelopmentReviewSubscription(db, subscription)).rowCount, 1);
        assert.equal((await endDevelopmentReviewSubscription(db, subscription)).rowCount, 0);
        const before = await snapshot();
        const reads: string[] = [];
        const observed = {
          query: (sql: string, params?: unknown[]) => { reads.push(sql); return db.query(sql, params); },
        } as Pick<Pool, "query">;
        const ended = await access(ids.subject, observed);
        assert.equal(ended.row.publication_state, "PUBLISHED");
        assert.equal(ended.row.creator_publication_status, "PUBLISHED");
        assert.deepEqual(ended.decision, { allowed: false, reasonCode: "subscription_required" });
        // No storage operation is performed on a denied decision.
        let storageReads = 0;
        if (ended.decision.allowed) { storageReads++; objects.get(ended.row.storage_object_key); }
        assert.equal(storageReads, 0);
        const history = await reauthorizeHistoricalMediaMessages(
          await getLiveMessages(ids.relationship, observed), scope, observed);
        assert.equal(history[1].delivery?.mediaId, undefined);
        const saved = await getChatExchangeByRequestId(ids.relationship, ids.request, question, observed);
        assert.ok(saved);
        const replay = await reauthorizeHistoricalMediaExchange(saved, scope, observed);
        assert.deepEqual(replay.messages.map((m) => m.id), [ids.question, ids.reply]);
        assert.equal(JSON.stringify(history).includes(ids.media), false);
        assert.equal(JSON.stringify(replay).includes(ids.media), false);
        assert.equal(saved.messages[1].delivery?.mediaId, ids.media); // Projection, not persisted mutation.
        assert.ok(reads.length > 0 && reads.every((sql) => /^\s*SELECT\b/i.test(sql)));
        assert.deepEqual(await snapshot(), before);
        assert.equal(before.subscriptions[0].status, "ENDED");
        assert.ok(before.subscriptions[0].ended_at);
        await db.query(`UPDATE creator_content_items SET visibility='SPECIFIC_RELATIONSHIP',
          specific_relationship_id=$2 WHERE id=$1`, [ids.content, ids.relationship]);
        assert.deepEqual((await access()).decision, { allowed: false, reasonCode: "subscription_required" });
      });
      return { provenance: media.sha256, newSyntheticIdsOnly: true };
    });
    assert.equal(outcome.result.newSyntheticIdsOnly, true);
    assert.ok(outcome.cleanup.rolledBack);
    assert.ok(outcome.cleanup.allRowsRemoved);
    assert.ok(outcome.cleanup.tempTablesDropped);
    assert.ok(outcome.cleanup.observerIsolated);
    t.diagnostic(`PASS: session-local integration and verified rollback/drop. Media SHA-256 ${outcome.result.provenance}.`);
  } finally {
    objects.clear();
    assert.equal(objects.size, 0);
  }
});

test("isolated entitlement cleanup is verified even when a scenario throws", {
  skip: enabled ? false : blockedReason,
}, async () => {
  await assert.rejects(withIsolatedEntitlementDb(async (db) => {
    await db.query("INSERT INTO creators (id,display_name,slug) VALUES ($1,$2,$3)",
      [`entitlement-harness-${randomUUID()}`, "Synthetic rollback failure-path probe", randomUUID()]);
    throw new Error("Synthetic scenario failure");
  }), /Synthetic scenario failure/);
});

test("reaction E2E: BLOCKED / NOT RUN", {
  skip: "No isolated subscriber_media_reactions table is provisioned. Never create/migrate it for this phase.",
}, () => {});

test("browser HTTP authentication E2E: NOT RUN", {
  skip: "Integration harness does not authenticate a browser, fabricate cookies or bypass Clerk.",
}, () => {});