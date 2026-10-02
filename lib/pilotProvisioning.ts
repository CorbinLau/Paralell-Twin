import { createHash } from "node:crypto";

type Environment = Record<string, string | undefined>;
export class PilotProvisionError extends Error {
  constructor(public readonly code: string) { super(code); }
}

export function assertPilotDevelopmentEnvironment(env: Environment = process.env): void {
  const deployments = ["REPLIT_DEPLOYMENT", "VERCEL", "RENDER", "FLY_APP_NAME",
    "RAILWAY_ENVIRONMENT", "AWS_EXECUTION_ENV"];
  // A CLI need not have NODE_ENV set. The workspace domain is required in either
  // case; NODE_ENV=development alone must never authorize a published runtime.
  if ((env.NODE_ENV !== undefined && env.NODE_ENV !== "development") ||
      !/^[a-z0-9][a-z0-9.-]*\.replit\.dev$/i.test(env.REPLIT_DEV_DOMAIN ?? "") ||
      deployments.some((key) => Boolean(env[key]))) {
    throw new PilotProvisionError("DEVELOPMENT_WORKSPACE_REQUIRED");
  }
}

type Persona = {
  id: string; key: "real_me" | "midnight_me" | "parallel_me";
  name: string; tagline: string; description: string;
  warmth: number; playfulness: number; flirtation: number;
  directness: number; humour: number; emojiLevel: "low" | "medium" | "high";
};
export type PilotPlan =
  | { kind: "creator"; id: string; slug: string; displayName: string; persona: Persona }
  | { kind: "subscriber"; id: string; displayName: string };

function object(value: unknown, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length ||
      Object.keys(value).some((key) => !keys.includes(key))) {
    throw new PilotProvisionError("INVALID_PLAN");
  }
  return value as Record<string, unknown>;
}
function text(value: unknown, max: number, empty = false): string {
  if (typeof value !== "string" || value.length > max ||
      (!empty && !value.trim()) || /[\u0000-\u001f\u007f]/.test(value)) {
    throw new PilotProvisionError("INVALID_PLAN");
  }
  return value.trim();
}
function id(value: unknown, role: string): string {
  const result = text(value, 100);
  if (!new RegExp(`^pilot-${role}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`).test(result)) {
    throw new PilotProvisionError("NEW_PILOT_UUID_REQUIRED");
  }
  return result;
}
export function validatePilotPlan(input: unknown): PilotPlan {
  const kind = (input as { kind?: unknown } | null)?.kind;
  const row = object(input, kind === "creator"
    ? ["kind", "id", "slug", "displayName", "persona"] : ["kind", "id", "displayName"]);
  if (kind !== "creator" && kind !== "subscriber") throw new PilotProvisionError("INVALID_PLAN");
  const base = { id: id(row.id, kind), displayName: text(row.displayName, 100) };
  if (kind === "subscriber") return { kind, ...base };
  const slug = text(row.slug, 80);
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) throw new PilotProvisionError("INVALID_SLUG");
  const p = object(row.persona, ["id", "key", "name", "tagline", "description",
    "warmth", "playfulness", "flirtation", "directness", "humour", "emojiLevel"]);
  if (!["real_me", "midnight_me", "parallel_me"].includes(String(p.key)) ||
      !["low", "medium", "high"].includes(String(p.emojiLevel))) {
    throw new PilotProvisionError("INVALID_PERSONA");
  }
  const scale = (value: unknown) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 100) {
      throw new PilotProvisionError("INVALID_PERSONA");
    }
    return value;
  };
  return { kind, ...base, slug, persona: {
    id: id(p.id, "persona"), key: p.key as Persona["key"],
    name: text(p.name, 100), tagline: text(p.tagline, 300, true),
    description: text(p.description, 3000, true),
    warmth: scale(p.warmth), playfulness: scale(p.playfulness),
    flirtation: scale(p.flirtation), directness: scale(p.directness),
    humour: scale(p.humour), emojiLevel: p.emojiLevel as Persona["emojiLevel"],
  } };
}

export interface PilotClient {
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
  release(error?: boolean): void;
}
export interface PilotPool { connect(): Promise<PilotClient> }
type PilotResult =
  | { status: "PREFLIGHT_ONLY"; confirmation: string; id: string; kind: PilotPlan["kind"] }
  | { status: "CREATED"; confirmation?: never; id: string; kind: PilotPlan["kind"] };

// The exact finite SQL set also forms the integration harness allowlist.
export const PILOT_SQL = {
  target: "SELECT current_database() AS database, current_schema() AS schema",
  creatorConflict: `SELECT id FROM creators WHERE id = $1 OR slug = $2`,
  subscriberConflict: "SELECT id FROM subscribers WHERE id = $1",
  profileConflict: "SELECT creator_id FROM creator_profiles WHERE creator_id = $1",
  personaConflict: "SELECT id FROM creator_personas WHERE id = $1 OR creator_id = $2",
  linkConflict: "SELECT auth_user_id FROM account_links WHERE creator_id = $1 OR subscriber_id = $1",
  creatorInsert: "INSERT INTO creators (id, display_name, slug) VALUES ($1, $2, $3)",
  profileInsert: `INSERT INTO creator_profiles
    (creator_id, bio, short_line, hero_media_reference, publication_status)
    VALUES ($1, '', '', NULL, 'DRAFT')`,
  personaInsert: `INSERT INTO creator_personas
    (id, creator_id, key, name, tagline, description, warmth, playfulness,
     flirtation, directness, humour, emoji_level, active)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false)`,
  subscriberInsert: "INSERT INTO subscribers (id, display_name) VALUES ($1, $2)",
} as const;

async function preflight(client: PilotClient, plan: PilotPlan, domain: string) {
  // Keep executable SQL literal and parameterized for both human and static
  // review. PILOT_SQL mirrors these statements for the finite test allowlist.
  const target = (await client.query("SELECT current_database() AS database, current_schema() AS schema")).rows[0];
  if (!target || typeof target.database !== "string" || typeof target.schema !== "string") {
    throw new PilotProvisionError("DATABASE_TARGET_UNVERIFIABLE");
  }
  const conflicts = [
    (await client.query("SELECT id FROM creators WHERE id = $1 OR slug = $2",
      [plan.id, plan.kind === "creator" ? plan.slug : null])).rows.length,
    (await client.query("SELECT id FROM subscribers WHERE id = $1", [plan.id])).rows.length,
    (await client.query("SELECT auth_user_id FROM account_links WHERE creator_id = $1 OR subscriber_id = $1",
      [plan.id])).rows.length,
  ];
  if (plan.kind === "creator") {
    conflicts.push(
      (await client.query("SELECT creator_id FROM creator_profiles WHERE creator_id = $1",
        [plan.id])).rows.length,
      (await client.query("SELECT id FROM creator_personas WHERE id = $1 OR creator_id = $2",
        [plan.persona.id, plan.id])).rows.length,
    );
  }
  if (conflicts.some(Boolean)) throw new PilotProvisionError("EXISTING_RECORD_OR_SLUG_REFUSED");
  const confirmation = createHash("sha256").update(JSON.stringify({
    purpose: "NEW_DEVELOPMENT_PILOT_RECORDS_V1", domain, target, plan,
  })).digest("hex");
  return { confirmation };
}

export async function provisionPilot(
  pool: PilotPool, input: unknown,
  options: { write?: boolean; confirm?: string; env?: Environment } = {},
): Promise<PilotResult> {
  const env = options.env ?? process.env;
  assertPilotDevelopmentEnvironment(env);
  const plan = validatePilotPlan(input);
  if (options.write && !/^[0-9a-f]{64}$/.test(options.confirm ?? "")) {
    throw new PilotProvisionError("PREFLIGHT_CONFIRMATION_REQUIRED");
  }
  const client = await pool.connect();
  let begun = false;
  let commitAttempted = false;
  let discard = false;
  try {
    // Even a lost BEGIN acknowledgement needs rollback/discard handling.
    begun = true;
    await client.query(options.write ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN READ ONLY");
    const report = await preflight(client, plan, env.REPLIT_DEV_DOMAIN!);
    if (!options.write) {
      await client.query("ROLLBACK");
      begun = false;
      return { status: "PREFLIGHT_ONLY" as const, ...report, id: plan.id, kind: plan.kind };
    }
    if (options.confirm !== report.confirmation) throw new PilotProvisionError("CONFIRMATION_MISMATCH");
    const inserted = (result: { rowCount: number | null }) => {
      if (result.rowCount !== 1) throw new PilotProvisionError("INSERT_NOT_CONFIRMED");
    };
    if (plan.kind === "creator") {
      inserted(await client.query("INSERT INTO creators (id, display_name, slug) VALUES ($1, $2, $3)",
        [plan.id, plan.displayName, plan.slug]));
      inserted(await client.query(`INSERT INTO creator_profiles
    (creator_id, bio, short_line, hero_media_reference, publication_status)
    VALUES ($1, '', '', NULL, 'DRAFT')`, [plan.id]));
      const p = plan.persona;
      inserted(await client.query(`INSERT INTO creator_personas
    (id, creator_id, key, name, tagline, description, warmth, playfulness,
     flirtation, directness, humour, emoji_level, active)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false)`,
        [p.id, plan.id, p.key, p.name, p.tagline,
          p.description, p.warmth, p.playfulness, p.flirtation, p.directness, p.humour, p.emojiLevel]));
    } else inserted(await client.query("INSERT INTO subscribers (id, display_name) VALUES ($1, $2)",
      [plan.id, plan.displayName]));
    // Do not retry after an ambiguous COMMIT and do not delete possible committed
    // records. An operator must reconcile the exact IDs before doing anything else.
    commitAttempted = true;
    await client.query("COMMIT");
    begun = false;
    return { status: "CREATED" as const, id: plan.id, kind: plan.kind };
  } catch (error) {
    let rollbackFailed = false;
    if (begun) {
      try { await client.query("ROLLBACK"); }
      catch { rollbackFailed = true; }
    }
    discard = commitAttempted || rollbackFailed;
    if (commitAttempted) throw new PilotProvisionError("COMMIT_OUTCOME_UNKNOWN_STOP");
    if (rollbackFailed) throw new PilotProvisionError("ROLLBACK_UNCONFIRMED_STOP");
    if (error instanceof PilotProvisionError) throw error;
    const code = (error as { code?: string })?.code;
    throw new PilotProvisionError(code === "23505" ? "CONCURRENT_CONFLICT_REFUSED" : "PROVISION_FAILED_ROLLED_BACK");
  } finally { client.release(discard); }
}