import test from "node:test";
import assert from "node:assert/strict";
import {
  AccessError,
  requireCreatorForUser,
  requireCreatorPreviewRelationshipForUser,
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

test("development Creator preview is owner-scoped to the isolated Creator B relationship", async () => {
  const priorNodeEnv = process.env.NODE_ENV;
  Reflect.set(process.env, "NODE_ENV", "development");
  const calls: string[] = [];
  const db = {
    query: async <T>(sql: string) => {
      calls.push(sql);
      if (sql.includes("FROM account_links")) return { rows: [{ creator_id: "beta-fixture-creator-b" }] as T[] };
      return { rows: [{
        id: "beta-fixture-relationship-b",
        creator_id: "beta-fixture-creator-b",
        subscriber_id: "beta-fixture-subscriber-b",
        creator_name: "Creator B",
        subscriber_name: "Subscriber B",
        stage: "Familiar",
        slug: "beta-b",
      }] as T[] };
    },
  };

  try {
    const relationship = await requireCreatorPreviewRelationshipForUser("linked-creator-b", "beta-b", db);
    assert.equal(relationship.id, "beta-fixture-relationship-b");
    assert.equal(relationship.creatorId, "beta-fixture-creator-b");
    assert.equal(relationship.subscriberId, "beta-fixture-subscriber-b");
    assert.equal(calls.length, 2);
    assert.ok(calls.every((sql) => !/INSERT\s+INTO\s+account_links/i.test(sql)));

    await assert.rejects(
      requireCreatorPreviewRelationshipForUser("creator-a", "beta-b", {
        query: async <T>(sql: string) => sql.includes("FROM account_links")
          ? { rows: [{ creator_id: "creator-a-record" }] as T[] }
          : { rows: [] as T[] },
      }),
      (error: unknown) => error instanceof AccessError && error.status === 404,
    );
    await assert.rejects(
      requireCreatorPreviewRelationshipForUser("linked-creator-b", "other-slug", db),
      (error: unknown) => error instanceof AccessError && error.status === 404,
    );

    Reflect.set(process.env, "NODE_ENV", "production");
    await assert.rejects(
      requireCreatorPreviewRelationshipForUser("linked-creator-b", "beta-b", db),
      (error: unknown) => error instanceof AccessError && error.status === 404,
    );
  } finally {
    if (priorNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Reflect.set(process.env, "NODE_ENV", priorNodeEnv);
  }
});