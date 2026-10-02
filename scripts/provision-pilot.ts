import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import {
  assertPilotDevelopmentEnvironment, PilotProvisionError, provisionPilot, validatePilotPlan,
} from "../lib/pilotProvisioning";

async function main() {
  // Guard before file reads, connection construction, or any database access.
  assertPilotDevelopmentEnvironment();
  const args = process.argv.slice(2);
  const write = args.length === 5 && args[2] === "--write" && args[3] === "--confirm";
  if (args[0] !== "--file" || !args[1] || (args.length !== 2 && !write)) {
    throw new PilotProvisionError("USAGE: --file <private-plan.json> [--write --confirm <preflight-token>]");
  }
  const bytes = await readFile(args[1]);
  if (bytes.byteLength > 16384) throw new PilotProvisionError("PLAN_TOO_LARGE");
  let input: unknown;
  try { input = JSON.parse(bytes.toString("utf8")); }
  catch { throw new PilotProvisionError("INVALID_JSON_PLAN"); }
  const plan = validatePilotPlan(input);
  if (!process.env.DATABASE_URL) throw new PilotProvisionError("DATABASE_NOT_CONFIGURED");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, allowExitOnIdle: true });
  pool.on("error", () => console.error("PILOT_DATABASE_CONNECTION_ERROR_STOP"));
  try {
    console.log(JSON.stringify(await provisionPilot(pool, plan, {
      write, confirm: write ? args[4] : undefined,
    })));
  } finally { await pool.end(); }
}

main().catch((error: unknown) => {
  // Never print pg errors, connection strings, input/profile text, or auth IDs.
  console.error(error instanceof PilotProvisionError ? error.code : "PILOT_COMMAND_FAILED_STOP");
  process.exitCode = 1;
});