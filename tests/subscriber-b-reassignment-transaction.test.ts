import test from "node:test";
import assert from "node:assert/strict";
import { Pool, types, type PoolClient } from "pg";
import { assertIsolatedEntitlementDevelopmentEnvironment } from "./support/isolatedEntitlementDb";
import {
  assertReassignmentSnapshotsPreserved, updateSubscriberBAccountLink,
  type SubscriberBReassignmentState,
} from "../lib/subscriberBReassignment";
import {
  runSubscriberBReassignmentTransaction,
} from "../lib/subscriberBReassignmentTransaction";

test("pg Date conversion loses microseconds but the exact text parameter preserves them", () => {
  const exact = "2030-01-02 03:04:05.123817+00";
  const date = types.getTypeParser(1184, "text")(exact) as Date;
  assert.equal(date.toISOString(), "2030-01-02T03:04:05.123Z");
  assert.notEqual(date.toISOString(), "2030-01-02T03:04:05.123817Z");
  assert.equal(exact, "2030-01-02 03:04:05.123817+00");
});

test("a server serialization failure is reported after rollback without exposing SQL detail", async () => {
  const calls: string[] = [];
  let releaseError: Error | undefined;
  const client = {
    query: async (sql: string) => { calls.push(sql); return { rows: [] }; },
    release: (error?: Error) => { releaseError = error; },
  } as unknown as PoolClient;
  const outcome = await runSubscriberBReassignmentTransaction(client, async (stage) => {
    stage("UPDATE_ACCOUNT_LINK");
    throw Object.assign(new Error("private SQL parameters must not be returned"), { code: "40001" });
  });
  assert.equal(outcome.kind, "failed");
  if (outcome.kind !== "failed") return;
  assert.equal(outcome.diagnostic.sqlState, "40001");
  assert.equal(outcome.diagnostic.rollback, "confirmed");
  assert.equal(outcome.diagnostic.commitOutcome, "not_committed");
  assert.equal(calls.filter((sql) => sql === "ROLLBACK").length, 1);
  assert.ok(!calls.includes("COMMIT"));
  assert.equal(releaseError, undefined);
  assert.doesNotMatch(JSON.stringify(outcome), /private SQL/);
});

test("an unconfirmed COMMIT is not mislabeled as a confirmed non-commit", async () => {
  let discarded = false;
  const client = {
    query: async (sql: string) => {
      if (sql === "COMMIT") throw Object.assign(new Error("private transport details"), { code: "08006" });
      return { rows: [] };
    },
    release: (error?: Error) => { discarded = !!error; },
  } as unknown as PoolClient;
  const outcome = await runSubscriberBReassignmentTransaction(client, async () => ({ commit: true, report: "synthetic" }));
  assert.equal(outcome.kind, "failed");
  if (outcome.kind !== "failed") return;
  assert.equal(outcome.diagnostic.stage, "COMMIT");
  assert.equal(outcome.diagnostic.commitOutcome, "unknown");
  assert.ok(discarded);
});

// Explicit isolated Development opt-in, never the application-global pool.
// Every query is scoped to connection-local temporary tables: public schema and
// live fixtures are never read or written.
test("real PostgreSQL reassignment transactions on synthetic session-local records", {
  skip: process.env.ENTITLEMENT_ISOLATED_DB_TEST !== "1"
    ? "NOT RUN: opt in with ENTITLEMENT_ISOLATED_DB_TEST=1 in the Development workspace." : false,
}, async (t) => {
  assertIsolatedEntitlementDevelopmentEnvironment();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, allowExitOnIdle: true });
  try {
    const cases = ["success", "zero_rows", "verification_failure", "uniqueness_failure", "rollback_failure", "baseline_stop"] as const;
    for (const mode of cases) {
      await t.test(mode, async () => {
        const real = await pool.connect();
        let releaseCount = 0;
        let discarded = false;
        const calls: string[] = [];
        // Observe release, then discard the actual session in finally so its temp
        // tables cannot be reused by another test/application connection.
        const client = {
          query: async (sql: string, params?: unknown[]) => {
            calls.push(sql);
            if (mode === "rollback_failure" && sql === "ROLLBACK") {
              throw Object.assign(new Error("synthetic rollback transport failure"), { code: "08006" });
            }
            return real.query(sql, params);
          },
          release: (error?: Error) => { releaseCount++; discarded = !!error; },
        } as unknown as PoolClient;
        try {
          await real.query("SET search_path TO pg_temp");
          await real.query(`CREATE TEMP TABLE account_links (
            auth_user_id text PRIMARY KEY, creator_id text UNIQUE, subscriber_id text UNIQUE,
            created_at timestamptz NOT NULL,
            CHECK ((creator_id IS NOT NULL) <> (subscriber_id IS NOT NULL))
          ) ON COMMIT PRESERVE ROWS`);
          await real.query(`CREATE TEMP TABLE relationships (
            id text PRIMARY KEY, creator_id text NOT NULL, subscriber_id text NOT NULL, slug text NOT NULL
          ) ON COMMIT PRESERVE ROWS`);
          const table = await real.query<{ isolated: boolean }>(
            "SELECT relnamespace = pg_my_temp_schema() AS isolated FROM pg_class WHERE oid = 'account_links'::regclass",
          );
          assert.equal(table.rows[0].isolated, true);
          await real.query(`INSERT INTO account_links VALUES
            ('synthetic-creator-a-auth', 'synthetic-creator-a', NULL, $1),
            ('synthetic-creator-b-auth', 'synthetic-creator-b', NULL, $1),
            ('synthetic-subscriber-a-auth', NULL, 'synthetic-subscriber-a', $1),
            ('synthetic-old-b-auth', NULL, 'synthetic-subscriber-b', $1)`,
          ["2030-01-02 03:04:05.123817+00"]);
          await real.query(`INSERT INTO relationships VALUES
            ('synthetic-rel-a', 'synthetic-creator-a', 'synthetic-subscriber-a', 'synthetic-a'),
            ('synthetic-rel-b', 'synthetic-creator-b', 'synthetic-subscriber-b', 'synthetic-b')`);
          if (mode === "uniqueness_failure") {
            await real.query("INSERT INTO account_links VALUES ($1, NULL, $2, $3)",
              ["synthetic-current-auth", "synthetic-unrelated-subscriber", "2030-01-02 03:04:05.123817+00"]);
          }
          const snapshot = async (): Promise<SubscriberBReassignmentState> => {
            const links = await real.query(`SELECT auth_user_id, creator_id, subscriber_id, created_at,
              created_at::text AS created_at_exact,
              substring(encode(sha256(convert_to(auth_user_id,'UTF8')),'hex') FROM 1 FOR 16) AS fingerprint
              FROM account_links ORDER BY auth_user_id`);
            const relationships = await real.query("SELECT * FROM relationships ORDER BY id");
            return { links: links.rows, targetLinks: [], relationships: relationships.rows };
          };
          const baseline = await snapshot();
          const source = baseline.links.find((row) => row.subscriber_id === "synthetic-subscriber-b")!;
          const precision = await real.query<{ lossy: boolean }>(
            "SELECT created_at = $1::timestamptz AS lossy FROM account_links WHERE auth_user_id = $2",
            [source.created_at, source.auth_user_id],
          );
          assert.equal(precision.rows[0].lossy, false);

          const outcome = await runSubscriberBReassignmentTransaction(client, async (stage) => {
            stage("READ_BASELINE");
            if (mode === "baseline_stop") return { commit: false, report: { status: "STOP" } };
            stage("UPDATE_ACCOUNT_LINK");
            await updateSubscriberBAccountLink(client,
              mode === "zero_rows" ? { ...source, created_at_exact: "2030-01-02 03:04:05.123+00" } : source,
              "synthetic-current-auth");
            stage("VERIFY_UPDATE");
            const after = await snapshot();
            if (mode === "verification_failure" || mode === "rollback_failure") {
              // Simulate a failed post-update invariant; no unrelated row is mutated.
              after.relationships[0].slug = "synthetic-unexpected";
            }
            assertReassignmentSnapshotsPreserved(baseline, after, "synthetic-subscriber-b");
            return { commit: true, report: { status: "REASSIGNED" } };
          });
          assert.equal(releaseCount, 1);
          if (mode === "rollback_failure") {
            assert.equal(outcome.kind, "failed");
            if (outcome.kind !== "failed") return;
            assert.equal(outcome.diagnostic.rollback, "failed");
            assert.equal(outcome.diagnostic.rollbackSqlState, "08006");
            assert.equal(outcome.diagnostic.reason, "VERIFICATION_FAILED");
            assert.ok(discarded);
            assert.equal(calls.filter((sql) => sql === "ROLLBACK").length, 1);
            // Explicit test cleanup, NOT a claim that the production rollback succeeded.
            await real.query("ROLLBACK");
          } else if (mode === "success") {
            assert.equal(outcome.kind, "committed");
            assert.equal(calls.filter((sql) => sql === "COMMIT").length, 1);
            assert.equal(calls.filter((sql) => sql.startsWith("UPDATE account_links")).length, 1);
            const after = await snapshot();
            const target = after.links.find((row) => row.subscriber_id === "synthetic-subscriber-b")!;
            assert.equal(target.auth_user_id, "synthetic-current-auth");
            assert.equal(target.created_at_exact, source.created_at_exact);
            assertReassignmentSnapshotsPreserved(baseline, after, "synthetic-subscriber-b");
            assert.ok(!after.links.some((row) => row.auth_user_id === "synthetic-old-b-auth"));
            return;
          } else if (mode === "baseline_stop") {
            assert.equal(outcome.kind, "stopped");
            assert.ok(!calls.some((sql) => sql.startsWith("UPDATE")));
          } else {
            assert.equal(outcome.kind, "failed");
            if (outcome.kind !== "failed") return;
            assert.equal(outcome.diagnostic.rollback, "confirmed");
            if (mode === "zero_rows") assert.equal(outcome.diagnostic.reason, "UPDATE_ROW_MISMATCH");
            if (mode === "verification_failure") assert.equal(outcome.diagnostic.reason, "VERIFICATION_FAILED");
            if (mode === "uniqueness_failure") assert.equal(outcome.diagnostic.sqlState, "23505");
          }
          assert.ok(!calls.includes("COMMIT"));
          assert.deepEqual(await snapshot(), baseline);
        } finally {
          await real.query("ROLLBACK").catch(() => {});
          real.release(new Error("Discard synthetic temporary-table test session."));
        }
      });
    }
  } finally {
    await pool.end();
  }
});

test("rollback failure on a stopped preflight is not reported as a successful stop", async () => {
  let discarded = false;
  const client = {
    query: async (sql: string) => {
      if (sql === "ROLLBACK") throw new Error("synthetic failure");
      return { rows: [] };
    },
    release: (error?: Error) => { discarded = !!error; },
  } as unknown as PoolClient;
  const outcome = await runSubscriberBReassignmentTransaction(client, async () => ({ commit: false, report: "STOP" }));
  assert.equal(outcome.kind, "failed");
  if (outcome.kind !== "failed") return;
  assert.equal(outcome.diagnostic.stage, "ROLLBACK");
  assert.equal(outcome.diagnostic.rollback, "failed");
  assert.ok(discarded);
  assert.doesNotMatch(JSON.stringify(outcome), /synthetic failure/);
});