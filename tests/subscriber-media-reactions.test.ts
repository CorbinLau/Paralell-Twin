import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { AccessError, type AuthorizedRelationship } from "../lib/actor";
import { isReactableDeliveredMedia } from "../lib/mediaReactionEligibility";
import {
  listSubscriberMediaLikes,
  removeSubscriberMediaLike,
  setSubscriberMediaLike,
} from "../lib/subscriberMediaReactions";
import { createSubscriberMediaReactionHandlers } from "../app/api/chat/reactions/route";

const relationship: AuthorizedRelationship = {
  id: "relationship-a",
  creatorId: "creator-a",
  subscriberId: "subscriber-a",
  creatorName: "Creator A",
  subscriberName: "Subscriber A",
  stage: "Familiar",
  slug: "creator-a",
};

const mediaId = "11111111-1111-4111-8111-111111111111";
const deliveryMessageId = "22222222-2222-4222-8222-222222222222";
const currentlyAccessibleMedia = {
  relationship_id: relationship.id,
  creator_id: relationship.creatorId,
  subscriber_id: relationship.subscriberId,
  media_id: mediaId,
  delivery_message_id: deliveryMessageId,
  visibility: "SUBSCRIBER",
  publication_state: "PUBLISHED",
  deletion_requested_at: null,
  creator_publication_status: "PUBLISHED",
  specific_relationship_id: null,
  subscription_status: "ACTIVE",
};

function queryDb(
  rows: Array<Record<string, unknown>>,
  capture?: (sql: string, values?: unknown[]) => void,
) {
  return {
    query: async (sql: string, values?: unknown[]) => {
      capture?.(sql, values);
      return { rows };
    },
  } as never;
}

function request(
  method: "GET" | "PUT" | "DELETE",
  url: string,
  body?: unknown,
): Request {
  return new Request(url, {
    method,
    ...(body === undefined
      ? {}
      : {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
}

test("only persisted Twin PHOTO and SHORT_VIDEO deliveries are reactable", () => {
  const base = {
    sender: "them" as const,
    source: "twin" as const,
    delivery: { modality: "PHOTO", mediaId },
  };
  assert.equal(isReactableDeliveredMedia(base), true);
  assert.equal(
    isReactableDeliveredMedia({
      ...base,
      delivery: { modality: "SHORT_VIDEO", mediaId },
    }),
    true,
  );
  assert.equal(
    isReactableDeliveredMedia({
      ...base,
      delivery: { modality: "PHOTO", mediaId, fixture: true },
    }),
    false,
  );
  assert.equal(
    isReactableDeliveredMedia({
      ...base,
      delivery: { modality: "PHOTO", mediaId, creatorPreview: true },
    }),
    false,
  );
  assert.equal(
    isReactableDeliveredMedia({
      ...base,
      source: "human",
    }),
    false,
  );
  assert.equal(
    isReactableDeliveredMedia({
      ...base,
      delivery: { modality: "SYNTHETIC_VOICE", mediaId },
    }),
    false,
  );
});

test("likes are read only from the authorized relationship", async () => {
  let sql = "";
  let values: unknown[] | undefined;
  const ids = await listSubscriberMediaLikes(
    relationship.id,
    queryDb([{ ...currentlyAccessibleMedia }], (query, params) => {
      sql = query;
      values = params;
    }),
  );
  assert.deepEqual(ids, [mediaId]);
  assert.match(sql, /WHERE reaction\.relationship_id = \$1 AND reaction\.reaction = 'LIKE'/);
  assert.match(sql, /relationship_subscriptions/);
  assert.match(sql, /creator_profiles/);
  assert.deepEqual(values, [relationship.id]);
});

test("setting a like is idempotent and SQL verifies the exact delivered media", async () => {
  let sql = "";
  let values: unknown[] | undefined;
  const saved = await setSubscriberMediaLike(
    {
      relationshipId: relationship.id,
      creatorId: relationship.creatorId,
      deliveryMessageId,
    },
    queryDb([{ ...currentlyAccessibleMedia, mediaId, reaction: "LIKE" }], (query, params) => {
      sql = query;
      values = params;
    }),
  );
  assert.equal(saved?.mediaId, mediaId);
  assert.equal(saved?.reaction, "LIKE");
  assert.match(sql, /ON CONFLICT \(relationship_id, media_id\)/);
  assert.match(sql, /cm\.id = \$1::uuid/);
  assert.match(sql, /cm\.relationship_id = \$2/);
  assert.match(sql, /r\.creator_id = \$3/);
  assert.match(sql, /cm\.role = 'creator'/);
  assert.match(sql, /cm\.source = 'twin'/);
  assert.match(sql, /creatorPreview.*IS DISTINCT FROM 'true'/);
  assert.match(sql, /fixture.*IS DISTINCT FROM 'true'/);
  assert.match(sql, /pm\.media_type = 'PHOTO'/);
  assert.match(sql, /pm\.media_type = 'VIDEO'/);
  assert.match(sql, /publication_state = 'PUBLISHED'/);
  assert.match(sql, /deletion_requested_at IS NULL/);
  assert.match(sql, /creator_publication_status = 'PUBLISHED'/);
  assert.match(sql, /specific_relationship_id = relationship_id/);
  assert.deepEqual(values, [deliveryMessageId, relationship.id, relationship.creatorId]);
});

test("invalid or undelivered IDs cannot set or remove a reaction", async () => {
  const input = {
    relationshipId: relationship.id,
    creatorId: relationship.creatorId,
    deliveryMessageId,
  };
  assert.equal(await setSubscriberMediaLike(input, queryDb([])), null);
  assert.equal(await removeSubscriberMediaLike(input, queryDb([])), null);
});

test("remove is safe to repeat and still requires an eligible delivery", async () => {
  let sql = "";
  const removed = await removeSubscriberMediaLike(
    {
      relationshipId: relationship.id,
      creatorId: relationship.creatorId,
      deliveryMessageId,
    },
    queryDb([{ ...currentlyAccessibleMedia, media_id: mediaId, was_liked: false }], (query) => {
      sql = query;
    }),
  );
  assert.deepEqual(removed, { mediaId, wasLiked: false });
  assert.match(sql, /DELETE FROM subscriber_media_reactions/);
  assert.match(sql, /FROM eligible_delivery/);
});

test("current access rules filter likes and require the exact relationship", async () => {
  const rows = [
    {
      ...currentlyAccessibleMedia,
      media_id: "11111111-1111-4111-8111-111111111111",
      visibility: "PUBLIC",
      subscription_status: null,
    },
    {
      ...currentlyAccessibleMedia,
      media_id: "33333333-3333-4333-8333-333333333333",
      subscription_status: "ENDED",
    },
    {
      ...currentlyAccessibleMedia,
      media_id: "44444444-4444-4444-8444-444444444444",
      visibility: "SPECIFIC_RELATIONSHIP",
      specific_relationship_id: "another-relationship",
    },
    {
      ...currentlyAccessibleMedia,
      media_id: "55555555-5555-4555-8555-555555555555",
      visibility: "SPECIFIC_RELATIONSHIP",
      specific_relationship_id: relationship.id,
      subscription_status: "ACTIVE",
    },
    {
      ...currentlyAccessibleMedia,
      media_id: "66666666-6666-4666-8666-666666666666",
      publication_state: "DRAFT",
    },
  ];
  const visible = await listSubscriberMediaLikes(
    relationship.id,
    queryDb(rows),
  );
  assert.deepEqual(visible, [
    "11111111-1111-4111-8111-111111111111",
    "55555555-5555-4555-8555-555555555555",
  ]);
});

test("revoked access prevents reaction writes and returns no media identifier", async () => {
  const input = {
    relationshipId: relationship.id,
    creatorId: relationship.creatorId,
    deliveryMessageId,
  };
  let queryCount = 0;
  const db = queryDb([{
    ...currentlyAccessibleMedia,
    visibility: "SUBSCRIBER",
    subscription_status: "ENDED",
  }], () => { queryCount += 1; });
  assert.equal(await setSubscriberMediaLike(input, db), null);
  assert.equal(await removeSubscriberMediaLike(input, db), null);
  assert.equal(queryCount, 2);
});

async function assertDeniedReactionMutationsDoNotWriteOrDiscloseMedia(
  accessRow: Record<string, unknown>,
) {
  const queries: string[] = [];
  const db = queryDb([accessRow], (sql) => queries.push(sql));
  let relationshipAuthorizations = 0;
  const handlers = createSubscriberMediaReactionHandlers({
    currentUserId: async () => "user-subscriber-a",
    authorizeRelationship: async () => {
      relationshipAuthorizations += 1;
      return relationship;
    },
    listLikes: async () => [],
    setLike: (input) => setSubscriberMediaLike(input, db),
    removeLike: (input) => removeSubscriberMediaLike(input, db),
  });
  const body = {
    relationship: relationship.slug,
    messageId: deliveryMessageId,
  };

  const setResponse = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", body),
  );
  const removeResponse = await handlers.DELETE(
    request("DELETE", "http://local/api/chat/reactions", body),
  );

  assert.equal(relationshipAuthorizations, 2);
  assert.equal(setResponse.status, 404);
  assert.equal(removeResponse.status, 404);
  assert.deepEqual(await setResponse.json(), { error: "Delivered media not found." });
  assert.deepEqual(await removeResponse.json(), { error: "Delivered media not found." });
  assert.equal(queries.length, 2, "each operation stops after its access preflight");
  assert.equal(
    queries.some((sql) => /\b(?:INSERT INTO|DELETE FROM)\s+subscriber_media_reactions\b/i.test(sql)),
    false,
    "neither operation executes a reaction mutation",
  );
}

test("PUT and DELETE deny previously delivered Subscriber media without an ACTIVE subscription", async () => {
  await assertDeniedReactionMutationsDoNotWriteOrDiscloseMedia({
    ...currentlyAccessibleMedia,
    visibility: "SUBSCRIBER",
    subscription_status: null,
  });
});

test("PUT and DELETE deny specific-relationship media targeted to another relationship", async () => {
  await assertDeniedReactionMutationsDoNotWriteOrDiscloseMedia({
    ...currentlyAccessibleMedia,
    visibility: "SPECIFIC_RELATIONSHIP",
    specific_relationship_id: "relationship-b",
    subscription_status: "ACTIVE",
  });
});

test("reaction route derives relationship identity and rejects preview or client media IDs", async () => {
  const writes: unknown[] = [];
  const handlers = createSubscriberMediaReactionHandlers({
    currentUserId: async () => "user-subscriber-a",
    authorizeRelationship: async (userId, slug) => {
      assert.equal(userId, "user-subscriber-a");
      assert.equal(slug, relationship.slug);
      return relationship;
    },
    listLikes: async (relationshipId) => {
      assert.equal(relationshipId, relationship.id);
      return [mediaId];
    },
    setLike: async (input) => {
      writes.push(input);
      return { mediaId, reaction: "LIKE" };
    },
    removeLike: async (input) => {
      writes.push(input);
      return { mediaId, wasLiked: true };
    },
  });

  const getResponse = await handlers.GET(
    request("GET", "http://local/api/chat/reactions?relationship=creator-a"),
  );
  assert.equal(getResponse.status, 200);
  assert.deepEqual(await getResponse.json(), { mediaIds: [mediaId] });
  assert.equal(getResponse.headers.get("Cache-Control"), "private, no-store");

  const previewGetResponse = await handlers.GET(
    request(
      "GET",
      "http://local/api/chat/reactions?relationship=creator-a&creatorPreview=1",
    ),
  );
  assert.equal(previewGetResponse.status, 404);

  const setResponse = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", {
      relationship: relationship.slug,
      messageId: deliveryMessageId,
    }),
  );
  assert.equal(setResponse.status, 200);
  assert.deepEqual(await setResponse.json(), { mediaId, liked: true });
  assert.deepEqual(writes[0], {
    relationshipId: relationship.id,
    creatorId: relationship.creatorId,
    deliveryMessageId,
  });

  const removeResponse = await handlers.DELETE(
    request("DELETE", "http://local/api/chat/reactions", {
      relationship: relationship.slug,
      messageId: deliveryMessageId,
    }),
  );
  assert.equal(removeResponse.status, 200);
  assert.deepEqual(await removeResponse.json(), { mediaId, liked: false });

  const previewResponse = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", {
      relationship: relationship.slug,
      messageId: deliveryMessageId,
      creatorPreview: false,
    }),
  );
  assert.equal(previewResponse.status, 400);

  const clientMediaIdResponse = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", {
      relationship: relationship.slug,
      messageId: deliveryMessageId,
      mediaId,
    }),
  );
  assert.equal(clientMediaIdResponse.status, 400);

  const invalidMessageResponse = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", {
      relationship: relationship.slug,
      messageId: "not-a-message-id",
    }),
  );
  assert.equal(invalidMessageResponse.status, 400);
  assert.equal(writes.length, 2);
});

test("reaction route does not write when Subscriber relationship authorization fails", async () => {
  let wrote = false;
  const handlers = createSubscriberMediaReactionHandlers({
    currentUserId: async () => "unlinked-user",
    authorizeRelationship: async () => {
      throw new AccessError(404, "Conversation not found.");
    },
    listLikes: async () => [],
    setLike: async () => {
      wrote = true;
      return null;
    },
    removeLike: async () => {
      wrote = true;
      return null;
    },
  });
  const response = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", {
      relationship: relationship.slug,
      messageId: deliveryMessageId,
    }),
  );
  assert.equal(response.status, 404);
  assert.equal(wrote, false);
});

test("reaction route reveals no media or reaction state when current access is denied", async () => {
  const handlers = createSubscriberMediaReactionHandlers({
    currentUserId: async () => "user-subscriber-a",
    authorizeRelationship: async () => relationship,
    listLikes: async () => [],
    setLike: async () => null,
    removeLike: async () => null,
  });
  const body = {
    relationship: relationship.slug,
    messageId: deliveryMessageId,
  };
  const setResponse = await handlers.PUT(
    request("PUT", "http://local/api/chat/reactions", body),
  );
  const removeResponse = await handlers.DELETE(
    request("DELETE", "http://local/api/chat/reactions", body),
  );
  assert.equal(setResponse.status, 404);
  assert.equal(removeResponse.status, 404);
  assert.deepEqual(await setResponse.json(), { error: "Delivered media not found." });
  assert.deepEqual(await removeResponse.json(), { error: "Delivered media not found." });
});

test("Development schema and additive migration persist only current LIKE state", () => {
  const schema = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8");
  const migration = readFileSync(
    resolve(process.cwd(), "db/migrations/20260930120000_subscriber_media_reactions.sql"),
    "utf8",
  );
  for (const source of [schema, migration]) {
    const reactionTable = source.match(
      /CREATE TABLE IF NOT EXISTS subscriber_media_reactions \([\s\S]*?\n\);/,
    )?.[0];
    assert.ok(reactionTable, "reaction table is present");
    assert.match(reactionTable, /relationship_id text NOT NULL REFERENCES relationships/);
    assert.match(reactionTable, /media_id uuid NOT NULL REFERENCES creator_protected_media/);
    assert.match(reactionTable, /delivery_message_id uuid NOT NULL REFERENCES conversation_messages/);
    assert.match(reactionTable, /PRIMARY KEY \(relationship_id, media_id\)/);
    assert.match(reactionTable, /CHECK \(reaction = 'LIKE'\)/);
    assert.doesNotMatch(reactionTable, /NOT_FOR_ME|affection|sentiment|gift_events|commercial_events/i);
  }
  assert.doesNotMatch(migration, /\bDROP\b/i);
});