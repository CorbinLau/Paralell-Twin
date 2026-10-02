import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  assertPilotDevelopmentEnvironment, PILOT_SQL, provisionPilot, validatePilotPlan,
  type PilotClient, type PilotPlan, type PilotPool,
} from "../lib/pilotProvisioning";

const development = { REPLIT_DEV_DOMAIN: "synthetic-operator.replit.dev" };
export function syntheticCreator(): PilotPlan {
  return {
    kind: "creator", id: `pilot-creator-${randomUUID()}`, slug: `pilot-${randomUUID()}`,
    displayName: "Synthetic pilot creator",
    persona: { id: `pilot-persona-${randomUUID()}`, key: "real_me", name: "Synthetic persona",
      tagline: "", description: "New synthetic test description; not copied from a fixture.",
      warmth: 50, playfulness: 20, flirtation: 0, directness: 50, humour: 20, emojiLevel: "low" },
  };
}
export function syntheticSubscriber(): PilotPlan {
  return { kind: "subscriber", id: `pilot-subscriber-${randomUUID()}`, displayName: "Synthetic subscriber" };
}

function fakePool() {
  let rows: Record<string, unknown>[] = [{ id: "unrelated-synthetic-record", immutable: true }];
  let before = structuredClone(rows);
  const calls: string[] = [];
  let released: boolean | undefined;
  let conflict = false;
  let failure: string | undefined;
  let zeroInsert: string | undefined;
  const client: PilotClient = {
    async query(sql, values) {
      calls.push(sql);
      if (sql === failure) throw Object.assign(new Error("synthetic failure"), { code: "08006" });
      if (sql.startsWith("BEGIN")) before = structuredClone(rows);
      if (sql === "ROLLBACK") rows = structuredClone(before);
      if (sql === PILOT_SQL.target) return { rows: [{ database: "synthetic", schema: "synthetic" }], rowCount: 1 };
      if (sql.startsWith("SELECT") && conflict) return { rows: [{ id: "synthetic-conflict" }], rowCount: 1 };
      if (sql.startsWith("INSERT")) {
        rows.push({ sql, values });
        return { rows: [], rowCount: sql === zeroInsert ? 0 : 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    release(error) { released = error; },
  };
  const pool: PilotPool = { async connect() { calls.push("CONNECT"); return client; } };
  return {
    pool, calls, rows: () => structuredClone(rows), released: () => released,
    conflict: () => { conflict = true; },
    fail: (sql: string) => { failure = sql; },
    zero: (sql: string) => { zeroInsert = sql; },
  };
}

test("pilot guard requires Development workspace before connecting", async () => {
  for (const env of [{}, { NODE_ENV: "development" }, { ...development, NODE_ENV: "production" },
    { ...development, NODE_ENV: "test" }, { REPLIT_DEV_DOMAIN: "example.com" },
    ...["REPLIT_DEPLOYMENT", "VERCEL", "RENDER", "FLY_APP_NAME", "RAILWAY_ENVIRONMENT", "AWS_EXECUTION_ENV"]
      .map((key) => ({ ...development, [key]: "1" }))]) {
    const db = fakePool();
    await assert.rejects(provisionPilot(db.pool, syntheticSubscriber(), { env }), /DEVELOPMENT_WORKSPACE_REQUIRED/);
    assert.equal(db.calls.length, 0);
  }
  assert.doesNotThrow(() => assertPilotDevelopmentEnvironment(development));
  assert.doesNotThrow(() => assertPilotDevelopmentEnvironment({ ...development, NODE_ENV: "development" }));
});

test("plan forbids legacy IDs, unrecognized fields, publish/auth/relationship side effects and invalid persona values", () => {
  const creator = syntheticCreator();
  assert.equal(creator.kind, "creator");
  if (creator.kind !== "creator") return;
  for (const plan of [
    { ...creator, id: "existing-demo" }, { ...creator, slug: "invalid_slug" },
    { ...creator, authUserId: "untrusted" }, { ...creator, publicationStatus: "PUBLISHED" },
    { ...creator, relationship: {} }, { ...creator, displayName: "" },
    { ...creator, persona: { ...creator.persona, active: true } },
    { ...creator, persona: { ...creator.persona, key: "unsupported" } },
    { ...creator, persona: { ...creator.persona, warmth: 101 } },
    { ...creator, persona: { ...creator.persona, humour: 1.5 } },
    { ...creator, persona: { ...creator.persona, emojiLevel: "unsupported" } },
    { ...creator, persona: { ...creator.persona, id: "fixture-persona" } },
    { kind: "unknown", id: "bad", displayName: "bad" },
  ]) assert.throws(() => validatePilotPlan(plan));
});

test("default preflight is a read-only transaction with no persistent writes", async () => {
  const db = fakePool();
  const before = db.rows();
  const report = await provisionPilot(db.pool, syntheticCreator(), { env: development });
  assert.equal(report.status, "PREFLIGHT_ONLY");
  assert.match(report.confirmation!, /^[0-9a-f]{64}$/);
  assert.ok(db.calls.includes("BEGIN READ ONLY"));
  assert.ok(db.calls.includes("ROLLBACK"));
  assert.equal(db.calls.some((sql) => /^(INSERT|UPDATE|DELETE|COMMIT)/.test(sql)), false);
  assert.deepEqual(db.rows(), before);
});

test("writes require confirmation; changing a preflighted plan refuses without inserts", async () => {
  const db = fakePool();
  const plan = syntheticSubscriber();
  await assert.rejects(provisionPilot(db.pool, plan, { env: development, write: true }), /PREFLIGHT_CONFIRMATION_REQUIRED/);
  assert.equal(db.calls.length, 0);
  const preflight = await provisionPilot(db.pool, plan, { env: development });
  await assert.rejects(provisionPilot(db.pool, { ...plan, displayName: "Changed" }, {
    env: development, write: true, confirm: preflight.confirmation,
  }), /CONFIRMATION_MISMATCH/);
  assert.equal(db.calls.some((sql) => sql.startsWith("INSERT")), false);
});

test("confirmation is bound to workspace and database target", async () => {
  const db = fakePool();
  const plan = syntheticSubscriber();
  const report = await provisionPilot(db.pool, plan, { env: development });
  await assert.rejects(provisionPilot(db.pool, plan, {
    env: { REPLIT_DEV_DOMAIN: "another-operator.replit.dev" }, write: true, confirm: report.confirmation,
  }), /CONFIRMATION_MISMATCH/);
  const client: PilotClient = {
    async query(sql) {
      return { rows: sql === PILOT_SQL.target ? [{ database: "different", schema: "synthetic" }] : [], rowCount: 0 };
    }, release() {},
  };
  await assert.rejects(provisionPilot({ connect: async () => client }, plan, {
    env: development, write: true, confirm: report.confirmation,
  }), /CONFIRMATION_MISMATCH/);
});

test("Creator write inserts exactly Creator, draft profile and inactive Persona; preserves unrelated record", async () => {
  const db = fakePool();
  const plan = syntheticCreator();
  const report = await provisionPilot(db.pool, plan, { env: development });
  assert.equal((await provisionPilot(db.pool, plan, {
    env: development, write: true, confirm: report.confirmation,
  })).status, "CREATED");
  assert.deepEqual(db.calls.filter((sql) => sql.startsWith("INSERT")),
    [PILOT_SQL.creatorInsert, PILOT_SQL.profileInsert, PILOT_SQL.personaInsert]);
  assert.match(PILOT_SQL.profileInsert, /'DRAFT'/);
  assert.match(PILOT_SQL.personaInsert, /false\)/);
  assert.deepEqual(db.rows()[0], { id: "unrelated-synthetic-record", immutable: true });
  assert.equal(db.released(), false);
});

test("Subscriber write has exactly one insert and no account-link/relationship/subscription/media side effect", async () => {
  const db = fakePool();
  const plan = syntheticSubscriber();
  const report = await provisionPilot(db.pool, plan, { env: development });
  await provisionPilot(db.pool, plan, { env: development, write: true, confirm: report.confirmation });
  assert.deepEqual(db.calls.filter((sql) => sql.startsWith("INSERT")), [PILOT_SQL.subscriberInsert]);
  assert.equal(db.calls.some((sql) => /^(UPDATE|DELETE)/.test(sql)), false);
  for (const sql of Object.values(PILOT_SQL)) {
    assert.doesNotMatch(sql, /(?:INSERT INTO|UPDATE|DELETE FROM)\s+(?:account_links|relationships|relationship_subscriptions|creator_content_items|creator_protected_media)/i);
  }
});

test("SQL-looking input remains a bound value, never executable SQL", async () => {
  const db = fakePool();
  const plan = { ...syntheticSubscriber(), displayName: "Synthetic'); DELETE FROM account_links; --" };
  const report = await provisionPilot(db.pool, plan, { env: development });
  await provisionPilot(db.pool, plan, { env: development, write: true, confirm: report.confirmation });
  assert.deepEqual(db.calls.filter((sql) => sql.startsWith("INSERT")), [PILOT_SQL.subscriberInsert]);
  assert.equal(db.calls.some((sql) => sql.includes(plan.displayName)), false);
  assert.equal((db.rows()[1].values as unknown[])[1], plan.displayName);
});

test("conflict appearing after preflight is refused inside write transaction", async () => {
  const db = fakePool();
  const plan = syntheticCreator();
  const report = await provisionPilot(db.pool, plan, { env: development });
  db.conflict();
  await assert.rejects(provisionPilot(db.pool, plan, {
    env: development, write: true, confirm: report.confirmation,
  }), /EXISTING_RECORD_OR_SLUG_REFUSED/);
  assert.equal(db.calls.some((sql) => sql.startsWith("INSERT")), false);
  assert.equal(db.calls.at(-1), "ROLLBACK");
});

test("failure or zero-row insert rolls back the complete new Creator and preserves baseline", async () => {
  for (const sql of [PILOT_SQL.creatorInsert, PILOT_SQL.profileInsert, PILOT_SQL.personaInsert]) {
    for (const zero of [false, true]) {
      const db = fakePool();
      const before = db.rows();
      const plan = syntheticCreator();
      const report = await provisionPilot(db.pool, plan, { env: development });
      if (zero) db.zero(sql); else db.fail(sql);
      await assert.rejects(provisionPilot(db.pool, plan, {
        env: development, write: true, confirm: report.confirmation,
      }), zero ? /INSERT_NOT_CONFIRMED/ : /PROVISION_FAILED_ROLLED_BACK/);
      assert.deepEqual(db.rows(), before);
      assert.equal(db.calls.at(-1), "ROLLBACK");
    }
  }
});

test("unconfirmed rollback and ambiguous COMMIT discard the connection and require operator STOP", async () => {
  for (const mode of ["rollback", "commit"]) {
    const db = fakePool();
    const plan = syntheticSubscriber();
    const report = await provisionPilot(db.pool, plan, { env: development });
    db.fail(mode === "rollback" ? "ROLLBACK" : "COMMIT");
    await assert.rejects(provisionPilot(db.pool, plan, {
      env: development, write: true, confirm: mode === "rollback" ? "0".repeat(64) : report.confirmation,
    }), mode === "rollback" ? /ROLLBACK_UNCONFIRMED_STOP/ : /COMMIT_OUTCOME_UNKNOWN_STOP/);
    assert.equal(db.released(), true);
    assert.equal(db.calls.filter((sql) => sql === "COMMIT").length, mode === "commit" ? 1 : 0);
  }
});

test("CLI guards before DB construction, uses separate pool, and never calls fixture/linking tools", () => {
  const source = readFileSync("scripts/provision-pilot.ts", "utf8");
  assert.ok(source.indexOf("assertPilotDevelopmentEnvironment();") < source.indexOf("new Pool("));
  assert.doesNotMatch(source, /getDb|seed-prototype|seed-isolation|link-account|subscriber-b/i);
  assert.match(source, /args\[2\] === "--write"/);
  assert.match(source, /args\[3\] === "--confirm"/);
});

test("actual CLI refuses production and unconfirmed write syntax without opening a database", () => {
  const env = { ...process.env, DATABASE_URL: undefined };
  for (const scenario of [
    { env: { ...env, NODE_ENV: "production" as const }, args: ["--file", "/tmp/nonexistent-pilot-plan.json"],
      error: "DEVELOPMENT_WORKSPACE_REQUIRED" },
    { env: { ...env, NODE_ENV: "development" as const, REPLIT_DEV_DOMAIN: development.REPLIT_DEV_DOMAIN,
      REPLIT_DEPLOYMENT: "" }, args: ["--file", "/tmp/nonexistent-pilot-plan.json", "--write"],
      error: "USAGE:" },
  ]) {
    const result = spawnSync(process.execPath, ["--import", "tsx", "scripts/provision-pilot.ts", ...scenario.args],
      { env: scenario.env, encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.ok(result.stderr.includes(scenario.error));
    assert.equal(result.stderr.includes("/tmp/nonexistent"), false);
  }
});