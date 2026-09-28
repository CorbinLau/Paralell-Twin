import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { recordCommercialEvent } from "../lib/creatorCommercialEvents";
import {
  getCreatorGiftEventByIdempotencyKey,
  recordCreatorGiftEvent,
} from "../lib/creatorGiftEventStore";
import {
  persistIdempotentCreatorGift,
  type CreatorGiftIntent,
} from "../lib/creatorGiftIdempotency";
import { getDb } from "../lib/db";

const dbAvailable = Boolean(process.env.DATABASE_URL);

test("PostgreSQL Gift uniqueness serializes concurrent retries and scopes keys by Subscriber", {
  skip: !dbAvailable
    ? "DATABASE_URL is not configured; a disposable migrated Development database was not confirmed"
    : false,
}, async () => {
  const db = getDb();
  const suffix = randomUUID();
  const creatorId = `gift-idempotency-creator-${suffix}`;
  const subscriberA = `gift-idempotency-subscriber-a-${suffix}`;
  const subscriberB = `gift-idempotency-subscriber-b-${suffix}`;
  const idempotencyKey = randomUUID();
  const intent: CreatorGiftIntent = {
    creatorId,
    giftItemId: "coffee",
    sourceSurface: "relationship_home",
    contextTag: null,
  };
  const clients = [await db.connect(), await db.connect()];

  function persist(client: typeof clients[number], subscriberId: string, giftId: string) {
    return persistIdempotentCreatorGift(intent, {
      findExistingGift: () => getCreatorGiftEventByIdempotencyKey(client, subscriberId, idempotencyKey),
      insertGift: () => recordCreatorGiftEvent(client, {
        id: giftId,
        idempotencyKey,
        creatorId,
        subscriberId,
        relationshipId: null,
        giftItemId: "coffee",
        giftLabel: "Coffee",
        amountCents: 500,
        currency: "USD",
        sourceSurface: "relationship_home",
        contextTag: null,
        campaignId: null,
        campaignSlug: null,
      }),
      recordCommercialEvent: () => recordCommercialEvent(client, {
        id: randomUUID(),
        eventType: "GIFT_SENT",
        creatorId,
        attributionKey: randomUUID(),
        subscriberId,
        relationshipId: null,
        surface: "PUBLIC_PROFILE",
        details: { giftItemId: "coffee", amountCents: 500 },
      }),
    });
  }

  try {
    await db.query(
      "INSERT INTO creators (id, display_name) VALUES ($1, 'Gift idempotency Creator')",
      [creatorId],
    );
    await db.query(
      `INSERT INTO subscribers (id, display_name) VALUES
       ($1, 'Gift idempotency Subscriber A'), ($2, 'Gift idempotency Subscriber B')`,
      [subscriberA, subscriberB],
    );

    await clients[0].query("BEGIN");
    const first = await persist(clients[0], subscriberA, randomUUID());
    assert.equal(first.status, "created");

    await clients[1].query("BEGIN");
    let secondInsertStarted!: () => void;
    const insertStarted = new Promise<void>((resolveStarted) => { secondInsertStarted = resolveStarted; });
    const second = persistIdempotentCreatorGift(intent, {
      findExistingGift: () => getCreatorGiftEventByIdempotencyKey(clients[1], subscriberA, idempotencyKey),
      insertGift: () => {
        secondInsertStarted();
        return recordCreatorGiftEvent(clients[1], {
          id: randomUUID(),
          idempotencyKey,
          creatorId,
          subscriberId: subscriberA,
          relationshipId: null,
          giftItemId: "coffee",
          giftLabel: "Coffee",
          amountCents: 500,
          currency: "USD",
          sourceSurface: "relationship_home",
          contextTag: null,
          campaignId: null,
          campaignSlug: null,
        });
      },
      recordCommercialEvent: () => recordCommercialEvent(clients[1], {
        id: randomUUID(),
        eventType: "GIFT_SENT",
        creatorId,
        attributionKey: randomUUID(),
        subscriberId: subscriberA,
        relationshipId: null,
        surface: "PUBLIC_PROFILE",
      }),
    });
    await insertStarted;
    await clients[0].query("COMMIT");
    const replay = await second;
    assert.equal(replay.status, "replayed");
    await clients[1].query("ROLLBACK");

    await clients[1].query("BEGIN");
    assert.equal((await persist(clients[1], subscriberB, randomUUID())).status, "created");
    await clients[1].query("COMMIT");

    const counts = await db.query<{ gifts: number; commercial_events: number; gift_value_cents: number }>(
      `SELECT
         (SELECT count(*)::int FROM gift_events WHERE creator_id = $1) AS gifts,
         (SELECT count(*)::int FROM creator_commercial_events
          WHERE creator_id = $1 AND event_type = 'GIFT_SENT') AS commercial_events,
         (SELECT coalesce(sum(amount_cents), 0)::int FROM gift_events
          WHERE creator_id = $1 AND subscriber_id = $2) AS gift_value_cents`,
      [creatorId, subscriberA],
    );
    assert.deepEqual(counts.rows[0], {
      gifts: 2,
      commercial_events: 2,
      gift_value_cents: 500,
    });
  } finally {
    await Promise.all(clients.map((client) => client.query("ROLLBACK").catch(() => undefined)));
    clients.forEach((client) => client.release());
    await db.query("DELETE FROM creators WHERE id = $1", [creatorId]).catch(() => undefined);
    await db.query("DELETE FROM subscribers WHERE id = ANY($1::text[])", [[subscriberA, subscriberB]]).catch(() => undefined);
  }
});
