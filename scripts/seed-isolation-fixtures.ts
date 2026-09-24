import assert from "node:assert/strict";
import type { PoolClient } from "pg";
import { getDb } from "../lib/db";

// Development-only, explicit operator action. Never call this from a route,
// startup, build, or production deployment. It does not create Clerk users or links.
const fixtures = [
  {
    creatorId: "beta-fixture-creator-a",
    creatorName: "TEST ONLY - Copper Creator A",
    slug: "beta-a",
    bio: "TEST ONLY - Copper Creator A keeps copper postcards.",
    subscriberId: "beta-fixture-subscriber-a",
    subscriberName: "TEST ONLY - Copper Subscriber A",
    relationshipId: "beta-fixture-relationship-a",
    stage: "Familiar",
    canonId: "beta-fixture-canon-a",
    canon: "TEST-ONLY-COPPER-CANON: Creator A prefers copper postcards.",
    personaId: "beta-fixture-persona-a",
    personaName: "TEST ONLY - Copper Real Me",
    personaTagline: "Copper postcards belong only to Creator A.",
    subscriberMessageId: "f06a1000-0000-4000-8000-000000000001",
    subscriberMessage: "TEST-ONLY COPPER CONVERSATION: Subscriber A asks about copper postcards.",
    twinMessageId: "f06a1000-0000-4000-8000-000000000002",
    twinMessage: "TEST-ONLY COPPER TWIN: Copper postcards are my thing.",
  },
  {
    creatorId: "beta-fixture-creator-b",
    creatorName: "TEST ONLY - Indigo Creator B",
    slug: "beta-b",
    bio: "TEST ONLY - Indigo Creator B keeps indigo lanterns.",
    subscriberId: "beta-fixture-subscriber-b",
    subscriberName: "TEST ONLY - Indigo Subscriber B",
    relationshipId: "beta-fixture-relationship-b",
    stage: "Close",
    canonId: "beta-fixture-canon-b",
    canon: "TEST-ONLY-INDIGO-CANON: Creator B prefers indigo lanterns.",
    personaId: "beta-fixture-persona-b",
    personaName: "TEST ONLY - Indigo Real Me",
    personaTagline: "Indigo lanterns belong only to Creator B.",
    subscriberMessageId: "f06a1000-0000-4000-8000-000000000003",
    subscriberMessage: "TEST-ONLY INDIGO CONVERSATION: Subscriber B asks about indigo lanterns.",
    twinMessageId: "f06a1000-0000-4000-8000-000000000004",
    twinMessage: "TEST-ONLY INDIGO TWIN: Indigo lanterns are my thing.",
  },
] as const;

async function putAndVerify(
  client: PoolClient,
  insert: string,
  values: unknown[],
  read: string,
  expected: Record<string, unknown>,
) {
  await client.query(insert, values);
  const result = await client.query(read, [values[0]]);
  // A conflicting ID, slug, actor assignment, or changed fixture is not silently
  // overwritten. The entire initialization rolls back on mismatch.
  assert.deepEqual(result.rows, [expected]);
}

async function linkCount(client: PoolClient) {
  const result = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM account_links
     WHERE creator_id = ANY($1::text[]) OR subscriber_id = ANY($2::text[])`,
    [fixtures.map((f) => f.creatorId), fixtures.map((f) => f.subscriberId)],
  );
  return result.rows[0].count;
}

async function main() {
const pool = getDb();
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const linksBefore = await linkCount(client);

  for (const f of fixtures) {
    await putAndVerify(
      client,
      `INSERT INTO creators (id, display_name, slug) VALUES ($1, $2, $3)
       ON CONFLICT DO NOTHING`,
      [f.creatorId, f.creatorName, f.slug],
      "SELECT id, display_name, slug FROM creators WHERE id = $1",
      { id: f.creatorId, display_name: f.creatorName, slug: f.slug },
    );
    await putAndVerify(
      client,
      `INSERT INTO creator_profiles (creator_id, bio) VALUES ($1, $2)
       ON CONFLICT (creator_id) DO NOTHING`,
      [f.creatorId, f.bio],
      "SELECT creator_id, bio FROM creator_profiles WHERE creator_id = $1",
      { creator_id: f.creatorId, bio: f.bio },
    );
    await putAndVerify(
      client,
      `INSERT INTO subscribers (id, display_name) VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [f.subscriberId, f.subscriberName],
      "SELECT id, display_name FROM subscribers WHERE id = $1",
      { id: f.subscriberId, display_name: f.subscriberName },
    );
    await putAndVerify(
      client,
      `INSERT INTO relationships (id, creator_id, subscriber_id, stage)
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
      [f.relationshipId, f.creatorId, f.subscriberId, f.stage],
      "SELECT id, creator_id, subscriber_id, stage FROM relationships WHERE id = $1",
      {
        id: f.relationshipId, creator_id: f.creatorId,
        subscriber_id: f.subscriberId, stage: f.stage,
      },
    );
    await putAndVerify(
      client,
      `INSERT INTO creator_canon_items (id, creator_id, category, content)
       VALUES ($1, $2, 'stable_fact', $3) ON CONFLICT DO NOTHING`,
      [f.canonId, f.creatorId, f.canon],
      `SELECT id, creator_id, category, content, active
       FROM creator_canon_items WHERE id = $1`,
      {
        id: f.canonId, creator_id: f.creatorId, category: "stable_fact",
        content: f.canon, active: true,
      },
    );
    await putAndVerify(
      client,
      `INSERT INTO creator_personas
       (id, creator_id, key, name, tagline, description, warmth, playfulness,
        flirtation, directness, humour, emoji_level)
       VALUES ($1, $2, 'real_me', $3, $4, 'TEST ONLY isolation fixture',
               70, 40, 20, 65, 40, 'low')
       ON CONFLICT DO NOTHING`,
      [f.personaId, f.creatorId, f.personaName, f.personaTagline],
      `SELECT id, creator_id, key, name, tagline, active
       FROM creator_personas WHERE id = $1`,
      {
        id: f.personaId, creator_id: f.creatorId, key: "real_me",
        name: f.personaName, tagline: f.personaTagline, active: true,
      },
    );
    await putAndVerify(
      client,
      `INSERT INTO conversation_messages
       (id, relationship_id, role, source, content)
       VALUES ($1, $2, 'subscriber', 'human', $3) ON CONFLICT DO NOTHING`,
      [f.subscriberMessageId, f.relationshipId, f.subscriberMessage],
      `SELECT id, relationship_id, role, source, content, reply_to_message_id
       FROM conversation_messages WHERE id = $1`,
      {
        id: f.subscriberMessageId, relationship_id: f.relationshipId,
        role: "subscriber", source: "human", content: f.subscriberMessage,
        reply_to_message_id: null,
      },
    );
    await putAndVerify(
      client,
      `INSERT INTO conversation_messages
       (id, relationship_id, role, source, content, reply_to_message_id)
       VALUES ($1, $2, 'creator', 'twin', $3, $4) ON CONFLICT DO NOTHING`,
      [f.twinMessageId, f.relationshipId, f.twinMessage, f.subscriberMessageId],
      `SELECT id, relationship_id, role, source, content, reply_to_message_id
       FROM conversation_messages WHERE id = $1`,
      {
        id: f.twinMessageId, relationship_id: f.relationshipId,
        role: "creator", source: "twin", content: f.twinMessage,
        reply_to_message_id: f.subscriberMessageId,
      },
    );
  }

  assert.equal(await linkCount(client), linksBefore, "Fixture initialization must never create account links");
  await client.query("COMMIT");
  console.log("Prepared two isolated TEST-ONLY Creator/Subscriber relationships. No Clerk users or links were created.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
}

main().catch((error) => {
  console.error("Could not prepare isolation fixtures:", error);
  process.exitCode = 1;
});