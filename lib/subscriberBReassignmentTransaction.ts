import type { PoolClient } from "pg";

export type ReassignmentStage =
  | "BEGIN" | "LOCK_ACCOUNT_LINKS" | "LOCK_FIXTURES" | "READ_BASELINE"
  | "UPDATE_ACCOUNT_LINK" | "VERIFY_UPDATE" | "COMMIT" | "ROLLBACK";
export type ReassignmentReason = "UPDATE_ROW_MISMATCH" | "VERIFICATION_FAILED";

export class ReassignmentOperationError extends Error {
  constructor(public readonly reason: ReassignmentReason) {
    super(reason);
  }
}

export type ReassignmentDiagnostic = {
  stage: ReassignmentStage;
  reason: ReassignmentReason | "TRANSACTION_FAILURE";
  sqlState: string | null;
  rollback: "confirmed" | "failed" | "not_started";
  rollbackSqlState: string | null;
  discardConnection: boolean;
  commitOutcome: "not_committed" | "unknown";
};

type Outcome<R> =
  | { kind: "committed" | "stopped"; report: R }
  | { kind: "failed"; diagnostic: ReassignmentDiagnostic };

function sqlState(error: unknown): string | null {
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  return typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) ? code : null;
}

/**
 * Owns this connection's transaction and release. Never retries a write.
 * Diagnostics intentionally exclude error messages, parameters, identities and SQL detail.
 */
export async function runSubscriberBReassignmentTransaction<R>(
  client: PoolClient,
  operation: (setStage: (stage: ReassignmentStage) => void) => Promise<{ commit: boolean; report: R }>,
): Promise<Outcome<R>> {
  let stage: ReassignmentStage = "BEGIN";
  let began = false;
  let rollback: ReassignmentDiagnostic["rollback"] = "not_started";
  let rollbackError: unknown;
  let discardConnection = false;
  let commitAttempted = false;
  const attemptRollback = async () => {
    rollback = "failed";
    try {
      await client.query("ROLLBACK");
      rollback = "confirmed";
    } catch (error) {
      rollbackError = error;
      discardConnection = true;
      throw error;
    }
  };
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    began = true;
    stage = "LOCK_ACCOUNT_LINKS";
    await client.query("LOCK TABLE account_links IN SHARE ROW EXCLUSIVE MODE");
    const outcome = await operation((value) => { stage = value; });
    if (!outcome.commit) {
      stage = "ROLLBACK";
      await attemptRollback();
      return { kind: "stopped", report: outcome.report };
    }
    stage = "COMMIT";
    commitAttempted = true;
    await client.query("COMMIT");
    return { kind: "committed", report: outcome.report };
  } catch (error) {
    const failedStage = stage;
    if (began && rollback === "not_started") {
      try { await attemptRollback(); } catch { /* Failure is reported and connection discarded. */ }
    }
    if (!began || sqlState(error)?.startsWith("08") || commitAttempted) discardConnection = true;
    return {
      kind: "failed",
      diagnostic: {
        stage: failedStage,
        reason: error instanceof ReassignmentOperationError ? error.reason : "TRANSACTION_FAILURE",
        sqlState: sqlState(error),
        rollback,
        rollbackSqlState: sqlState(rollbackError),
        discardConnection,
        commitOutcome: commitAttempted ? "unknown" : "not_committed",
      },
    };
  } finally {
    client.release(discardConnection ? new Error("Discarded unconfirmed reassignment connection.") : undefined);
  }
}