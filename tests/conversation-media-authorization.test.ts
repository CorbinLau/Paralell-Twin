import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  projectHistoricalMediaExchange,
  projectHistoricalMediaMessages,
  type HistoricalMediaAccessRecord,
} from "../lib/conversationMediaAuthorization";
import type { LiveMessage } from "../lib/conversation";
import type { ProtectedMediaActor } from "../lib/protectedMedia";

const mediaId = "11111111-1111-4111-8111-111111111111";
const creatorId = "creator-a";
const subscriberId = "subscriber-a";
const relationshipId = "relationship-a";

const specificMedia: HistoricalMediaAccessRecord = {
  mediaId,
  creatorId,
  visibility: "SPECIFIC_RELATIONSHIP",
  publicationState: "PUBLISHED",
  deletionRequestedAt: null,
  creatorPublicationStatus: "PUBLISHED",
  specificRelationshipId: relationshipId,
};

const deliveredMessages: LiveMessage[] = [
  {
    id: "subscriber-message",
    sender: "me",
    text: "Could you share that photo?",
    createdAt: "2026-09-30T12:00:00.000Z",
    source: "human",
    parts: ["Could you share that photo?"],
  },
  {
    id: "creator-message",
    sender: "them",
    text: "Here is the photo.",
    createdAt: "2026-09-30T12:00:01.000Z",
    source: "twin",
    parts: ["Here is the photo."],
    delivery: { modality: "PHOTO", mediaId },
  },
];

function actor(overrides: Partial<ProtectedMediaActor> = {}): ProtectedMediaActor {
  return {
    creatorId: null,
    subscriberId,
    relationshipId,
    subscriptions: [{ creatorId, subscriberId, status: "ACTIVE" }],
    ...overrides,
  };
}

test("Subscriber history keeps an exact-target historical reference with ACTIVE entitlement", () => {
  const projected = projectHistoricalMediaMessages(deliveredMessages, [specificMedia], actor());
  assert.equal(projected[1]?.delivery?.mediaId, mediaId);
  assert.equal(projected[1]?.text, "Here is the photo.");
});

test("Subscriber history redacts unauthorized historical references while preserving message text and order", () => {
  const cases: Array<[string, ProtectedMediaActor]> = [
    ["no subscription", actor({ subscriptions: [] })],
    ["ENDED subscription", actor({
      subscriptions: [{ creatorId, subscriberId, status: "ENDED" }],
    })],
    ["wrong relationship with ACTIVE subscription", actor({
      relationshipId: "relationship-b",
    })],
    ["unauthorized current actor", actor({
      subscriberId: null,
      relationshipId: null,
      subscriptions: [],
    })],
  ];

  for (const [label, currentActor] of cases) {
    const projected = projectHistoricalMediaMessages(deliveredMessages, [specificMedia], currentActor);
    assert.equal(projected.length, 2, label);
    assert.equal(projected[0]?.text, "Could you share that photo?", label);
    assert.equal(projected[1]?.text, "Here is the photo.", label);
    assert.equal(projected[1]?.delivery?.modality, "PHOTO", label);
    assert.equal(projected[1]?.delivery && "mediaId" in projected[1].delivery, false, label);
  }
});

test("idempotent replay projection preserves exchange text and returns media only with current entitlement", () => {
  const exchange = {
    reply: "Here is the photo.",
    replyParts: ["Here is the photo."],
    messages: deliveredMessages,
  };

  const activeReplay = projectHistoricalMediaExchange(exchange, [specificMedia], actor());
  assert.equal(activeReplay.reply, exchange.reply);
  assert.equal(activeReplay.messages[1]?.delivery?.mediaId, mediaId);

  const deniedActors = [
    actor({ subscriptions: [] }),
    actor({ subscriptions: [{ creatorId, subscriberId, status: "ENDED" }] }),
    actor({ relationshipId: "relationship-b" }),
    actor({ subscriberId: null, relationshipId: null, subscriptions: [] }),
  ];
  for (const currentActor of deniedActors) {
    const replay = projectHistoricalMediaExchange(exchange, [specificMedia], currentActor);
    assert.equal(replay.reply, exchange.reply);
    assert.deepEqual(replay.replyParts, exchange.replyParts);
    assert.equal(replay.messages.length, 2);
    assert.equal(replay.messages[0]?.text, "Could you share that photo?");
    assert.equal(replay.messages[1]?.text, "Here is the photo.");
    assert.equal(replay.messages[1]?.delivery?.modality, "PHOTO");
    assert.equal(replay.messages[1]?.delivery && "mediaId" in replay.messages[1].delivery, false);
    assert.equal(JSON.stringify(replay).includes(mediaId), false);
  }
});

test("legitimately public historical media remains visible without a subscription", () => {
  const publicMedia = { ...specificMedia, visibility: "PUBLIC" as const, specificRelationshipId: null };
  const projected = projectHistoricalMediaMessages(
    deliveredMessages,
    [publicMedia],
    actor({ subscriptions: [] }),
  );
  assert.equal(projected[1]?.delivery?.mediaId, mediaId);
});

test("Subscriber history and persisted POST exchanges use the entitlement projection; Creator history stays separate", () => {
  const historyRoute = readFileSync(resolve(process.cwd(), "app/api/chat/messages/route.ts"), "utf8");
  const chatRoute = readFileSync(resolve(process.cwd(), "app/api/chat/route.ts"), "utf8");
  const creatorHistoryRoute = readFileSync(
    resolve(process.cwd(), "app/api/creator/relationships/[relationshipId]/messages/route.ts"),
    "utf8",
  );
  const authorization = readFileSync(
    resolve(process.cwd(), "lib/conversationMediaAuthorization.ts"),
    "utf8",
  );

  assert.match(historyRoute, /creatorPreview\s*\?\s*persistedMessages\s*:\s*await reauthorizeHistoricalMediaMessages/);
  assert.match(chatRoute, /if \(existing\) \{\s*return respondWithPersistedExchange\(existing, relationship, body\.creatorPreview === true\);/);
  assert.equal((chatRoute.match(/respondWithPersistedExchange\(\s*persistence\.exchange/g) ?? []).length, 3);
  assert.equal((chatRoute.match(/return respondWithPersistedExchange\(await persistChatExchange\(/g) ?? []).length, 2);
  assert.match(creatorHistoryRoute, /getLiveMessages\(relationship\.id\)/);
  assert.doesNotMatch(creatorHistoryRoute, /reauthorizeHistoricalMediaMessages/);
  assert.match(authorization, /decideProtectedMediaAccess\(record, actor\)\.allowed/);
  assert.match(authorization, /WHERE creator_id = \$1 AND subscriber_id = \$2/);
});