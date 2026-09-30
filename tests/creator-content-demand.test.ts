import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";

const helper = readFileSync(
  resolve(process.cwd(), "lib/creatorContentDemand.ts"),
  "utf8",
);

const migration = readFileSync(
  resolve(
    process.cwd(),
    "db/migrations/20260929231357_creator_content_demands.sql",
  ),
  "utf8",
);
const schema = readFileSync(
  resolve(process.cwd(), "db/schema.sql"),
  "utf8",
);

function normalizedSqlBlock(source: string, pattern: RegExp, description: string) {
  const block = source.match(pattern)?.[0];
  assert.ok(block, `${description} is present`);
  return block.replace(/\s+/g, " ").trim();
}

test("fresh Development schema matches the additive Audience Demand migration", () => {
  const tablePattern = /CREATE TABLE IF NOT EXISTS creator_content_demands \([\s\S]*?\n\);/;
  assert.equal(
    normalizedSqlBlock(schema, tablePattern, "schema table"),
    normalizedSqlBlock(migration, tablePattern, "migration table"),
  );

  for (const indexName of [
    "creator_content_demands_by_creator_time",
    "creator_content_demands_by_creator_theme_type",
    "creator_content_demands_dedupe_lookup",
  ]) {
    const indexPattern = new RegExp(
      `CREATE INDEX IF NOT EXISTS ${indexName}[\\s\\S]*?;`,
    );
    assert.equal(
      normalizedSqlBlock(schema, indexPattern, `schema index ${indexName}`),
      normalizedSqlBlock(migration, indexPattern, `migration index ${indexName}`),
    );
  }
});

test("content demand stores bounded routing metadata only", () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS creator_content_demands/);
  assert.match(migration, /creator_id text NOT NULL/);
  assert.match(migration, /relationship_id text NOT NULL/);
  assert.match(migration, /theme text NOT NULL/);
  assert.match(migration, /media_type text NOT NULL/);
  assert.match(migration, /created_at timestamptz NOT NULL/);

  assert.doesNotMatch(migration, /subscriber_id/i);
  assert.doesNotMatch(migration, /message_text/i);
  assert.doesNotMatch(migration, /conversation_text/i);
});

test("content demand accepts only routing media types", () => {
  assert.match(
    migration,
    /media_type IN \('PHOTO', 'VIDEO'\)/,
  );
  assert.match(
    helper,
    /CreatorContentDemandMediaType = "PHOTO" \| "VIDEO"/,
  );
});

test("content demand normalizes theme and bounds it to routing theme length", () => {
  assert.match(helper, /input\.theme\.trim\(\)\.toLowerCase\(\)/);
  assert.match(helper, /theme\.length > 80/);
  assert.match(
    migration,
    /length\(trim\(theme\)\) BETWEEN 1 AND 80/,
  );
});

test("same relationship demand is deduplicated for 24 hours", () => {
  assert.match(helper, /WHERE NOT EXISTS/);
  assert.match(helper, /relationship_id = \$3/);
  assert.match(helper, /theme = \$4/);
  assert.match(helper, /media_type = \$5/);
  assert.match(
    helper,
    /created_at >= now\(\) - interval '24 hours'/,
  );
});

test("creator demand summary is creator scoped and aggregate only", () => {
  assert.match(helper, /WHERE creator_id = \$1/);
  assert.match(helper, /COUNT\(\*\)::text AS request_count/);
  assert.match(
    helper,
    /COUNT\(DISTINCT relationship_id\)::text AS unique_relationship_count/,
  );

  const summaryType = helper.slice(
    helper.indexOf("export type CreatorContentDemandSummary"),
    helper.indexOf("export async function recordCreatorContentDemand"),
  );

  assert.doesNotMatch(summaryType, /relationshipId/);
  assert.doesNotMatch(summaryType, /subscriberId/);
  assert.doesNotMatch(summaryType, /message/);
});

test("Creator dashboard exposes aggregate content demand without relationship identity", () => {
  const route = readFileSync(
    resolve(process.cwd(), "app/api/creator-platform/dashboard/route.ts"),
    "utf8",
  );

  assert.match(
    route,
    /getCreatorContentDemandSummary/,
    "Creator dashboard should load aggregate content demand",
  );

  assert.match(
    route,
    /contentDemand/,
    "Creator dashboard should expose a dedicated contentDemand field",
  );

  assert.doesNotMatch(
    route,
    /contentDemand[\s\S]{0,500}relationshipId/,
    "Creator-facing demand payload must not expose relationship identity",
  );

  assert.doesNotMatch(
    route,
    /contentDemand[\s\S]{0,500}subscriberId/,
    "Creator-facing demand payload must not expose subscriber identity",
  );
});

test("Creator home presents content demand as anonymous audience inspiration", () => {
  const home = readFileSync(
    resolve(
      process.cwd(),
      "components/creator-platform/CreatorPlatformHome.tsx",
    ),
    "utf8",
  );

  assert.match(
    home,
    /contentDemand/,
    "Creator home should consume aggregate content demand",
  );

  assert.match(
    home,
    /Audience demand/,
    "Creator home should label the signal as audience demand",
  );

  assert.match(
    home,
    /uniqueRelationshipCount/,
    "Creator-facing audience count should use unique relationships",
  );

  assert.doesNotMatch(
    home,
    /contentDemand[\s\S]{0,1500}relationshipId/,
    "Audience-demand UI must not expose relationship identity",
  );

  assert.doesNotMatch(
    home,
    /contentDemand[\s\S]{0,1500}subscriberId/,
    "Audience-demand UI must not expose subscriber identity",
  );
});
