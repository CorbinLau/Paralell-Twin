import type { PoolClient } from "pg";
import { getDb } from "./db";

export type ChatTurnAcquireMode = "try" | "wait";

// A PostgreSQL session lock spans the model call, including across app instances.
// The caller MUST release the connection in a finally block.
export async function acquireChatTurn(
  relationshipId: string,
  mode: ChatTurnAcquireMode = "try",
): Promise<PoolClient | null> {
  for (;;) {
    const client = await getDb().connect();
    try {
      const result = await client.query<{ acquired: boolean }>(
        "SELECT pg_try_advisory_lock(hashtextextended($1, 6106)) AS acquired",
        [relationshipId],
      );
      if (result.rows[0]?.acquired) return client;
      client.release();
      if (mode === "try") return null;
    } catch (error) {
      client.release();
      throw error;
    }
    // A waiting Human Send must not occupy the bounded database pool while the
    // active Twin turn needs another connection to read or persist its result.
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export async function consumeChatBudget(client: PoolClient, relationshipId: string): Promise<boolean> {
  await client.query("BEGIN");
  try {
    // Serialize budget checks for this relationship across workers.
    await client.query("SELECT id FROM relationships WHERE id = $1 FOR UPDATE", [relationshipId]);
    const result = await client.query<{ recent: string; daily: string }>(
      `SELECT count(*) FILTER (WHERE created_at > now() - interval '1 minute') AS recent,
              count(*) AS daily
       FROM chat_usage_events WHERE relationship_id = $1
         AND created_at > now() - interval '1 day'`,
      [relationshipId],
    );
    const row = result.rows[0];
    if (Number(row.recent) >= 8 || Number(row.daily) >= 100) {
      await client.query("COMMIT");
      return false;
    }
    await client.query("INSERT INTO chat_usage_events (relationship_id) VALUES ($1)", [relationshipId]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function releaseChatTurn(client: PoolClient, relationshipId: string) {
  try {
    await client.query("SELECT pg_advisory_unlock(hashtextextended($1, 6106))", [relationshipId]);
    client.release();
  } catch {
    // A failed unlock must not return a possibly locked connection to the pool.
    client.release(true);
  }
}

export type ChatTurnLockManager<TLock> = {
  acquire: (relationshipId: string, mode: ChatTurnAcquireMode) => Promise<TLock | null>;
  release: (lock: TLock, relationshipId: string) => Promise<void>;
};

export async function runSerializedChatTurn<TLock, TResult>(
  relationshipId: string,
  mode: ChatTurnAcquireMode,
  lockManager: ChatTurnLockManager<TLock>,
  operation: (lock: TLock) => Promise<TResult>,
): Promise<{ acquired: false } | { acquired: true; value: TResult }> {
  const lock = await lockManager.acquire(relationshipId, mode);
  if (!lock) return { acquired: false };
  try {
    return { acquired: true, value: await operation(lock) };
  } finally {
    await lockManager.release(lock, relationshipId);
  }
}
