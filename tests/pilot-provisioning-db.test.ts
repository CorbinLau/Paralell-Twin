import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { Pool, type PoolClient } from "pg";
import {
  assertPilotDevelopmentEnvironment, PILOT_SQL, provisionPilot,
  type PilotClient, type PilotPlan,
} from "../lib/pilotProvisioning";

// Separate opt-in and separate pool. No app-global pool, persistent tables,
// fixture copies, Clerk identity, storage, migration, relationship or model call.
const tables = ["creators", "creator_profiles", "creator_personas", "subscribers", "account_links"] as const;
const ddl = [
  `CREATE TEMP TABLE creators (id text PRIMARY KEY, display_name text NOT NULL, slug text UNIQUE)`,
  `CREATE TEMP TABLE creator_profiles (creator_id text PRIMARY KEY REFERENCES creators(id),
    bio text NOT NULL, short_line text NOT NULL, hero_media_reference text,
    publication_status text CHECK (publication_status IN ('DRAFT','PUBLISHED')))`,
  `CREATE TEMP TABLE creator_personas (id text PRIMARY KEY, creator_id text NOT NULL REFERENCES creators(id),
    key text CHECK (key IN ('real_me','midnight_me','parallel_me')), name text NOT NULL,
    tagline text NOT NULL, description text NOT NULL,
    warmth integer CHECK (warmth BETWEEN 0 AND 100), playfulness integer CHECK (playfulness BETWEEN 0 AND 100),
    flirtation integer CHECK (flirtation BETWEEN 0 AND 100), directness integer CHECK (directness BETWEEN 0 AND 100),
    humour integer CHECK (humour BETWEEN 0 AND 100), emoji_level text CHECK (emoji_level IN ('low','medium','high')),
    active boolean NOT NULL, UNIQUE(creator_id,key))`,
  `CREATE TEMP TABLE subscribers (id text PRIMARY KEY, display_name text NOT NULL)`,
  `CREATE TEMP TABLE account_links (auth_user_id text PRIMARY KEY,
    creator_id text UNIQUE REFERENCES creators(id), subscriber_id text UNIQUE REFERENCES subscribers(id),
    CHECK ((creator_id IS NOT NULL) <> (subscriber_id IS NOT NULL)))`,
];
const allowed = new Set<string>([...Object.values(PILOT_SQL),
  "BEGIN READ ONLY", "BEGIN ISOLATION LEVEL SERIALIZABLE", "ROLLBACK", "COMMIT"]);

test("isolated PostgreSQL pilot cohort: 1 Creator + 2 Subscribers, conflicts, rollback, no unrelated mutation", {
  skip: process.env.PILOT_ISOLATED_DB_TEST !== "1"
    ? "NOT RUN: requires PILOT_ISOLATED_DB_TEST=1 in Development" : false,
}, async (t) => {
  assertPilotDevelopmentEnvironment();
  assert.ok(process.env.DATABASE_URL, "Database binding required; do not print it");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, allowExitOnIdle: true });
  let real: PoolClient | undefined;
  const oids: string[] = [];
  const calls: string[] = [];
  let injectFailure: string | undefined;
  try {
    real = await pool.connect();
    await real.query("SET search_path TO pg_temp");
    for (const sql of ddl) await real.query(sql);
    // Verify every relation resolves only to this session's temporary namespace.
    // The finite query allowlist prevents any alternate relation/function SQL.
    for (const table of tables) {
      const proof: { rows: { oid: string; isolated: boolean }[] } = await real.query(
        `SELECT c.oid::text AS oid, c.relnamespace = pg_my_temp_schema() AS isolated
         FROM pg_catalog.pg_class c WHERE c.oid = pg_catalog.to_regclass($1)
         AND c.oid = pg_catalog.to_regclass($2)`,
        [table, `pg_temp.${table}`],
      );
      assert.equal(proof.rows.length, 1);
      assert.equal(proof.rows[0].isolated, true);
      oids.push(proof.rows[0].oid);
    }
    const client: PilotClient = {
      async query(sql, values) {
        assert.ok(allowed.has(sql), "Unregistered SQL refused before execution");
        calls.push(sql);
        if (sql === injectFailure) throw new Error("Synthetic insert failure");
        return real!.query(sql, values);
      },
      // Each operation releases its wrapper only; the outer test owns/discards
      // the real session so committed temporary rows never become shared data.
      release() {},
    };
    const isolatedPool = { async connect() { return client; } };
    const creator: PilotPlan = {
      kind: "creator", id: `pilot-creator-${randomUUID()}`, slug: `pilot-${randomUUID()}`,
      displayName: "Generated synthetic Creator",
      persona: { id: `pilot-persona-${randomUUID()}`, key: "real_me", name: "Generated synthetic Persona",
        tagline: "", description: "", warmth: 50, playfulness: 0, flirtation: 0,
        directness: 50, humour: 0, emojiLevel: "low" },
    };
    const subscribers: PilotPlan[] = Array.from({ length: 2 }, () => ({
      kind: "subscriber", id: `pilot-subscriber-${randomUUID()}`, displayName: "Generated synthetic Subscriber",
    }));
    // Unrelated synthetic baseline, never copied from a live record.
    const unrelated = `synthetic-unrelated-${randomUUID()}`;
    await real.query("INSERT INTO pg_temp.creators VALUES ($1,$2,$3)", [unrelated, "Unrelated", unrelated]);
    await real.query("INSERT INTO pg_temp.account_links VALUES ($1,$2,NULL)", [`synthetic-auth-${randomUUID()}`, unrelated]);
    const snapshot = async () => {
      const result = [];
      for (const table of tables) result.push((await real!.query(`SELECT * FROM pg_temp.${table} ORDER BY 1`)).rows);
      return result;
    };
    await t.test("dry-run performs no writes", async () => {
      const before = await snapshot();
      await provisionPilot(isolatedPool, creator);
      assert.deepEqual(await snapshot(), before);
      assert.equal(calls.some((sql) => sql.startsWith("INSERT")), false);
    });
    await t.test("cohort provisions only intended draft/inactive records", async () => {
      for (const plan of [creator, ...subscribers]) {
        const preflight = await provisionPilot(isolatedPool, plan);
        assert.equal((await provisionPilot(isolatedPool, plan, {
          write: true, confirm: preflight.confirmation,
        })).status, "CREATED");
      }
      assert.equal((await real!.query("SELECT * FROM pg_temp.creator_profiles")).rows[0].publication_status, "DRAFT");
      assert.equal((await real!.query("SELECT * FROM pg_temp.creator_personas")).rows[0].active, false);
      assert.equal((await real!.query("SELECT count(*) FROM pg_temp.subscribers")).rows[0].count, "2");
      assert.equal((await real!.query("SELECT count(*) FROM pg_temp.account_links")).rows[0].count, "1");
      assert.deepEqual((await real!.query("SELECT * FROM pg_temp.creators WHERE id = $1", [unrelated])).rows,
        [{ id: unrelated, display_name: "Unrelated", slug: unrelated }]);
    });
    await t.test("same plan/rerun, duplicate slug and Persona ID all refuse without mutation", async () => {
      const before = await snapshot();
      for (const plan of [creator, ...subscribers,
        { ...creator, id: `pilot-creator-${randomUUID()}` },
        { ...creator, id: `pilot-creator-${randomUUID()}`, slug: `pilot-${randomUUID()}` }]) {
        await assert.rejects(provisionPilot(isolatedPool, plan), /EXISTING_RECORD_OR_SLUG_REFUSED/);
      }
      assert.deepEqual(await snapshot(), before);
    });
    await t.test("stale preflight and uniqueness race refuse without overwrite", async () => {
      const plan = { ...creator, id: `pilot-creator-${randomUUID()}`, slug: `pilot-${randomUUID()}`,
        persona: { ...creator.persona, id: `pilot-persona-${randomUUID()}` } };
      const report = await provisionPilot(isolatedPool, plan);
      await real!.query("INSERT INTO pg_temp.creators VALUES ($1,$2,$3)", [plan.id, "Synthetic race", plan.slug]);
      const before = await snapshot();
      await assert.rejects(provisionPilot(isolatedPool, plan, {
        write: true, confirm: report.confirmation,
      }), /EXISTING_RECORD_OR_SLUG_REFUSED/);
      assert.deepEqual(await snapshot(), before);
      await real!.query("DELETE FROM pg_temp.creators WHERE id = $1", [plan.id]);
      // Simulate a concurrent unique constraint violation after a successful
      // recheck; PostgreSQL, not the fake client, raises 23505.
      const raceClient: PilotClient = {
        async query(sql, values) {
          if (sql === PILOT_SQL.creatorInsert) {
            await real!.query("INSERT INTO pg_temp.creators VALUES ($1,$2,$3)", [plan.id, "Synthetic race", plan.slug]);
          }
          return client.query(sql, values);
        }, release() {},
      };
      const baseline = await snapshot();
      await assert.rejects(provisionPilot({ connect: async () => raceClient }, plan, {
        write: true, confirm: report.confirmation,
      }), /CONCURRENT_CONFLICT_REFUSED/);
      assert.deepEqual(await snapshot(), baseline);
    });
    await t.test("failure in profile or Persona insert rolls back entire Creator", async () => {
      for (const failure of [PILOT_SQL.profileInsert, PILOT_SQL.personaInsert]) {
        const plan = { ...creator, id: `pilot-creator-${randomUUID()}`, slug: `pilot-${randomUUID()}`,
          persona: { ...creator.persona, id: `pilot-persona-${randomUUID()}` } };
        const before = await snapshot();
        const report = await provisionPilot(isolatedPool, plan);
        injectFailure = failure;
        await assert.rejects(provisionPilot(isolatedPool, plan, {
          write: true, confirm: report.confirmation,
        }), /PROVISION_FAILED_ROLLED_BACK/);
        injectFailure = undefined;
        assert.deepEqual(await snapshot(), before);
      }
    });
    assert.equal(calls.some((sql) => /^(UPDATE|DELETE)/.test(sql)), false);
  } finally {
    if (real) {
      try {
        await real.query("ROLLBACK");
        for (const table of [...tables].reverse()) await real.query(`DROP TABLE pg_temp.${table}`);
        const proof = await real.query("SELECT count(*) FROM pg_catalog.pg_class WHERE oid = ANY($1::oid[])", [oids]);
        assert.equal(proof.rows[0].count, "0", "All session-local tables must be gone");
      } finally { real.release(true); }
    }
    await pool.end();
  }
});