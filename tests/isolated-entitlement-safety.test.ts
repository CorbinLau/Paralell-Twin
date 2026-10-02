import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  assertIsolatedEntitlementQuery,
  ISOLATED_ENTITLEMENT_TEMP_TABLES,
} from "./support/isolatedEntitlementDb";
import {
  createSyntheticEntitlementMedia,
  SYNTHETIC_ENTITLEMENT_MEDIA_CHECKSUM,
  SYNTHETIC_ENTITLEMENT_MEDIA_MIME_TYPE,
  SYNTHETIC_ENTITLEMENT_MEDIA_PROVENANCE,
  SYNTHETIC_ENTITLEMENT_MEDIA_SHA256,
  SYNTHETIC_ENTITLEMENT_MEDIA_TYPE,
} from "./support/syntheticEntitlementMedia";

test("isolated entitlement SQL guard extracts only declared temporary relations", () => {
  assert.deepEqual(assertIsolatedEntitlementQuery(
    "SELECT r.id FROM relationships AS r JOIN creators AS c ON c.id = r.creator_id WHERE r.id = $1",
  ), ["relationships", "creators"]);
  assert.deepEqual(assertIsolatedEntitlementQuery(
    "INSERT INTO subscribers (id, display_name) VALUES ($1, 'Safe test value')",
  ), ["subscribers"]);
  assert.deepEqual(assertIsolatedEntitlementQuery(
    "UPDATE creator_profiles SET bio = $1 WHERE creator_id = $2 RETURNING creator_id",
  ), ["creator_profiles"]);
  assert.deepEqual(assertIsolatedEntitlementQuery(
    "DELETE FROM conversation_messages WHERE relationship_id = $1",
  ), ["conversation_messages"]);
  assert.deepEqual(assertIsolatedEntitlementQuery(
    "SELECT creators.id FROM creators, subscribers WHERE subscribers.id = $1",
  ), ["creators", "subscribers"]);
  assert.equal(ISOLATED_ENTITLEMENT_TEMP_TABLES.length, 9);
  assert.deepEqual(assertIsolatedEntitlementQuery(
    'SELECT creator_id AS "creatorId", subscriber_id AS "subscriberId" FROM relationship_subscriptions',
  ), ["relationship_subscriptions"]);
});

test("isolated entitlement SQL guard rejects unsafe and unsupported requests before execution", () => {
  const forbiddenQueries = [
    "SELECT id FROM public.creators",
    "SELECT id FROM creators JOIN pg_catalog.pg_class ON true",
    "SELECT id FROM creators; DELETE FROM subscribers",
    "SELECT id FROM creators -- public data is forbidden",
    "WITH rows AS (SELECT id FROM creators) SELECT id FROM rows",
    "CREATE TEMP TABLE creators_copy AS SELECT * FROM creators",
    "COMMIT",
    "SET search_path TO public",
    "SELECT pg_read_file('/etc/passwd') FROM creators",
    "SELECT 1",
    "INSERT INTO creator_content_items (id) SELECT id FROM unlisted_content",
    "SELECT id FROM creators, public.subscribers",
    "SELECT public.now() FROM creators",
    "SELECT custom_reader() FROM creators",
    "SELECT 'secret'::public.custom_type FROM creators",
    'SELECT id FROM "creators"',
    "SELECT * FROM subscribers UNION TABLE public.subscribers",
    "SELECT * FROM subscribers INTERSECT TABLE public.subscribers",
    "SELECT * FROM subscribers EXCEPT TABLE public.subscribers",
    "SELECT * FROM subscribers UNION (TABLE public.subscribers)",
    "SELECT id FROM subscribers WHERE id IN (TABLE public.subscribers)",
    "SELECT * FROM subscribers UNION SELECT * FROM subscribers",
    "DELETE FROM creators USING subscribers, public.creators",
    "SELECT c.id FROM creators c JOIN subscribers s ON true, public.creators p",
  ];
  for (const sql of forbiddenQueries) {
    assert.throws(() => assertIsolatedEntitlementQuery(sql), Error, sql);
  }
});

test("synthetic entitlement media is deterministic in-memory checkerboard PNG data", () => {
  const first = createSyntheticEntitlementMedia();
  const second = createSyntheticEntitlementMedia();
  assert.deepEqual(first.bytes, second.bytes);
  assert.deepEqual(first.bytes.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(first.mimeType, SYNTHETIC_ENTITLEMENT_MEDIA_MIME_TYPE);
  assert.equal(first.mediaType, SYNTHETIC_ENTITLEMENT_MEDIA_TYPE);
  assert.equal(first.sha256, SYNTHETIC_ENTITLEMENT_MEDIA_SHA256);
  assert.equal(
    createHash("sha256").update(first.bytes).digest("hex"),
    SYNTHETIC_ENTITLEMENT_MEDIA_SHA256,
  );
  assert.equal(SYNTHETIC_ENTITLEMENT_MEDIA_CHECKSUM, SYNTHETIC_ENTITLEMENT_MEDIA_SHA256);
  assert.match(SYNTHETIC_ENTITLEMENT_MEDIA_PROVENANCE, /generated in memory/i);
  assert.match(SYNTHETIC_ENTITLEMENT_MEDIA_PROVENANCE, /no external input or assets/i);
});

test("reassignment database coverage requires isolated Development opt-in and an independent pool", () => {
  const source = readFileSync("tests/subscriber-b-reassignment-transaction.test.ts", "utf8");
  const guard = readFileSync("tests/support/isolatedEntitlementDb.ts", "utf8");
  assert.match(source, /process\.env\.ENTITLEMENT_ISOLATED_DB_TEST !== "1"/);
  assert.ok(source.indexOf("assertIsolatedEntitlementDevelopmentEnvironment();") < source.indexOf("new Pool("));
  assert.match(source, /new Pool\(\{ connectionString: process\.env\.DATABASE_URL/);
  assert.doesNotMatch(source, /\bgetDb\b/);
  assert.match(guard, /process\.env\.NODE_ENV === "production" \|\| isDeploymentEnvironment\(\)/);
  assert.match(guard, /if \(!process\.env\.REPLIT_DEV_DOMAIN\)/);
});