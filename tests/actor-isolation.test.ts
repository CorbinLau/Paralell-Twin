import test from "node:test";
import assert from "node:assert/strict";
import {
  AccessError,
  requireCreatorForUser,
  requireSubscriberRelationshipForUser,
} from "../lib/actor";

type Row = Record<string, unknown>;
function fakeDb(rows: Row[]) {
  return { query: async <T>(_sql: string, _params?: unknown[]) => ({ rows: rows as T[] }) };
}

test("creator resolver cannot cross owners", async () => {
  const creatorA = await requireCreatorForUser("creator-a", fakeDb([{ creator_id: "creator-a-record" }]));
  assert.equal(creatorA.creatorId, "creator-a-record");

  await assert.rejects(
    requireCreatorForUser("creator-b", fakeDb([])),
    (error: unknown) => error instanceof AccessError && error.status === 403,
  );
});

test("subscriber relationship resolver is scoped to auth user and slug", async () => {
  const db = fakeDb([{
    id: "rel-a", creator_id: "creator-a", subscriber_id: "subscriber-a",
    creator_name: "Creator A", subscriber_name: "Subscriber A", stage: "Familiar", slug: "creator-a",
  }]);
  const relationship = await requireSubscriberRelationshipForUser("subscriber-a", "creator-a", db);
  assert.deepEqual(relationship, {
    id: "rel-a", creatorId: "creator-a", subscriberId: "subscriber-a",
    creatorName: "Creator A", subscriberName: "Subscriber A", stage: "Familiar", slug: "creator-a",
  });

  await assert.rejects(
    requireSubscriberRelationshipForUser("subscriber-b", "creator-a", fakeDb([])),
    (error: unknown) => error instanceof AccessError && error.status === 404,
  );
  await assert.rejects(
    requireSubscriberRelationshipForUser("subscriber-a", "not valid", db),
    (error: unknown) => error instanceof AccessError && error.status === 404,
  );
});