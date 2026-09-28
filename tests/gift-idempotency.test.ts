import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  clearCreatorGiftIdempotencyKey,
  creatorGiftClientIntentKey,
  persistIdempotentCreatorGift,
  retainCreatorGiftIdempotencyKey,
  type CreatorGiftIntent,
  type PersistedCreatorGift,
} from "../lib/creatorGiftIdempotency";
import { validateCreatorGiftSendPayload } from "../lib/creatorGiftMenuModel";

const validKey = "00000000-0000-4000-8000-000000000001";
const otherKey = "00000000-0000-4000-8000-000000000002";
const baseIntent: CreatorGiftIntent = {
  creatorId: "creator-a",
  giftItemId: "coffee",
  sourceSurface: "relationship_home",
  contextTag: null,
};

type MemoryGiftState = {
  gifts: Map<string, PersistedCreatorGift>;
  commercialEvents: string[];
};

function runGift(
  state: MemoryGiftState,
  subscriberId: string,
  idempotencyKey: string,
  intent: CreatorGiftIntent = baseIntent,
) {
  const scope = `${subscriberId}:${idempotencyKey}`;
  return persistIdempotentCreatorGift(intent, {
    findExistingGift: async () => state.gifts.get(scope) ?? null,
    insertGift: async () => {
      if (state.gifts.has(scope)) return null;
      const gift: PersistedCreatorGift = {
        ...intent,
        id: `gift-${state.gifts.size + 1}`,
        amountCents: 500,
        currency: "USD",
      };
      state.gifts.set(scope, gift);
      return gift;
    },
    recordCommercialEvent: async (gift) => {
      state.commercialEvents.push(gift.id);
    },
  });
}

test("Gift sends require a strict UUID idempotency key", () => {
  assert.deepEqual(validateCreatorGiftSendPayload({
    slug: "creator-a",
    giftId: "coffee",
  }), { ok: false, error: "Gift idempotency key is required." });
  assert.deepEqual(validateCreatorGiftSendPayload({
    slug: "creator-a",
    giftId: "coffee",
    idempotencyKey: "not-a-uuid",
  }), { ok: false, error: "Gift idempotency key is invalid." });
  assert.equal(validateCreatorGiftSendPayload({
    slug: "creator-a",
    giftId: "coffee",
    idempotencyKey: validKey,
  }).ok, true);
});

test("first Gift creates one Gift row and one commercial event, while identical replay recovers it", async () => {
  const state: MemoryGiftState = { gifts: new Map(), commercialEvents: [] };

  const first = await runGift(state, "subscriber-a", validKey);
  const replay = await runGift(state, "subscriber-a", validKey);

  assert.equal(first.status, "created");
  assert.equal(replay.status, "replayed");
  assert.equal(state.gifts.size, 1);
  assert.deepEqual(state.commercialEvents, [first.gift.id]);
  assert.deepEqual(replay.gift, first.gift);
});

test("same Subscriber and key with changed Gift intent conflicts without another mutation", async () => {
  const state: MemoryGiftState = { gifts: new Map(), commercialEvents: [] };
  await runGift(state, "subscriber-a", validKey);

  for (const conflictingIntent of [
    { ...baseIntent, creatorId: "creator-b" },
    { ...baseIntent, giftItemId: "flowers" },
    { ...baseIntent, sourceSurface: "creator_profile" as const },
    { ...baseIntent, contextTag: "just-because" },
  ]) {
    const result = await runGift(state, "subscriber-a", validKey, conflictingIntent);
    assert.equal(result.status, "conflict");
  }

  assert.equal(state.gifts.size, 1);
  assert.equal(state.commercialEvents.length, 1);
});

test("different keys permit repeated Gifts and different Subscribers may reuse a key", async () => {
  const state: MemoryGiftState = { gifts: new Map(), commercialEvents: [] };

  assert.equal((await runGift(state, "subscriber-a", validKey)).status, "created");
  assert.equal((await runGift(state, "subscriber-a", otherKey)).status, "created");
  assert.equal((await runGift(state, "subscriber-b", validKey)).status, "created");

  assert.equal(state.gifts.size, 3);
  assert.equal(state.commercialEvents.length, 3);
});

test("concurrent identical Gift requests converge to one durable effect", async () => {
  const state: MemoryGiftState = { gifts: new Map(), commercialEvents: [] };

  const results = await Promise.all([
    runGift(state, "subscriber-a", validKey),
    runGift(state, "subscriber-a", validKey),
  ]);

  assert.deepEqual(results.map((result) => result.status).sort(), ["created", "replayed"]);
  assert.equal(state.gifts.size, 1);
  assert.equal(state.commercialEvents.length, 1);
  assert.equal(
    [...state.gifts.values()].reduce((sum, gift) => sum + gift.amountCents, 0),
    500,
    "dashboard/commercial Gift value must count the logical effect once",
  );
});

test("Gift insert failure creates neither Gift nor commercial event", async () => {
  let commercialEvents = 0;
  await assert.rejects(persistIdempotentCreatorGift(baseIntent, {
    findExistingGift: async () => null,
    insertGift: async () => { throw new Error("Gift insert failed"); },
    recordCommercialEvent: async () => { commercialEvents += 1; },
  }), /Gift insert failed/);
  assert.equal(commercialEvents, 0);
});

test("commercial-event failure leaves no durable Gift after transaction rollback", async () => {
  const durable: PersistedCreatorGift[] = [];
  let staged: PersistedCreatorGift | null = null;
  const gift: PersistedCreatorGift = {
    ...baseIntent,
    id: "gift-staged",
    amountCents: 500,
    currency: "USD",
  };

  await assert.rejects((async () => {
    try {
      await persistIdempotentCreatorGift(baseIntent, {
        findExistingGift: async () => null,
        insertGift: async () => {
          staged = gift;
          return gift;
        },
        recordCommercialEvent: async () => { throw new Error("commercial insert failed"); },
      });
      if (staged) durable.push(staged);
    } catch (error) {
      staged = null;
      throw error;
    }
  })(), /commercial insert failed/);

  assert.equal(staged, null);
  assert.deepEqual(durable, []);
});

test("client retains a Gift key across uncertainty and clears it only after confirmed success", () => {
  const keys = new Map<string, string>();
  const intent = creatorGiftClientIntentKey({
    slug: "creator-a",
    giftId: "coffee",
    sourceSurface: "relationship_home",
    contextTag: null,
  });
  let created = 0;
  const createKey = () => `key-${++created}`;

  const first = retainCreatorGiftIdempotencyKey(keys, intent, createKey);
  const uncertainRetry = retainCreatorGiftIdempotencyKey(keys, intent, createKey);
  assert.equal(uncertainRetry, first);
  assert.equal(created, 1);

  clearCreatorGiftIdempotencyKey(keys, intent, "different-in-flight-key");
  assert.equal(retainCreatorGiftIdempotencyKey(keys, intent, createKey), first);

  clearCreatorGiftIdempotencyKey(keys, intent, first);
  const newIntentionalGift = retainCreatorGiftIdempotencyKey(keys, intent, createKey);
  assert.notEqual(newIntentionalGift, first);
  assert.equal(created, 2);
});

test("route, client, schema, and migration encode the approved F-07 boundary", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/creator-platform/gift/route.ts"), "utf8");
  const client = readFileSync(resolve(process.cwd(), "components/creator-platform/CreatorPublicProfile.tsx"), "utf8");
  const schema = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8");
  const migration = readFileSync(resolve(process.cwd(), "db/migrations/008_gift_idempotency.sql"), "utf8");

  assert.ok(route.indexOf("isDevelopmentMockCommercialWriteAllowed()") < route.indexOf("currentUserId()"));
  assert.ok(route.indexOf("isDevelopmentMockCommercialWriteAllowed()") < route.indexOf("request.json()"));
  assert.ok(route.indexOf("isDevelopmentMockCommercialWriteAllowed()") < route.indexOf("getDb()"));
  assert.match(route, /rs\.status = 'ACTIVE'/);
  assert.match(route, /p\.publication_status = 'PUBLISHED'/);
  assert.match(route, /getCreatorGiftMenu/);
  assert.match(route, /selectContextualCreatorGift/);
  assert.match(route, /status: 409/);
  assert.match(route, /status: 503/);
  assert.match(client, /crypto\.randomUUID\(\)/);
  assert.match(client, /idempotencyKey/);
  assert.match(client, /clearCreatorGiftIdempotencyKey/);
  assert.match(schema, /idempotency_key uuid/);
  assert.match(schema, /ON gift_events \(subscriber_id, idempotency_key\)[\s\S]*WHERE idempotency_key IS NOT NULL/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS idempotency_key uuid/);
  assert.match(migration, /CREATE UNIQUE INDEX IF NOT EXISTS gift_events_subscriber_idempotency_key/);
});
