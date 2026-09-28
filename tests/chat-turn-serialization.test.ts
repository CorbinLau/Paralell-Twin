import test from "node:test";
import assert from "node:assert/strict";
import {
  runSerializedChatTurn,
  type ChatTurnAcquireMode,
  type ChatTurnLockManager,
} from "../lib/chatBudget";

type Lease = { relationshipId: string; sequence: number };

class DeterministicLockManager implements ChatTurnLockManager<Lease> {
  private readonly held = new Set<string>();
  private readonly waiters = new Map<string, Array<(lease: Lease) => void>>();
  private sequence = 0;
  readonly waitRequests: string[] = [];

  async acquire(relationshipId: string, mode: ChatTurnAcquireMode): Promise<Lease | null> {
    if (!this.held.has(relationshipId)) {
      this.held.add(relationshipId);
      return this.lease(relationshipId);
    }
    if (mode === "try") return null;
    this.waitRequests.push(relationshipId);
    return new Promise((resolve) => {
      const queue = this.waiters.get(relationshipId) ?? [];
      queue.push(resolve);
      this.waiters.set(relationshipId, queue);
    });
  }

  async release(lock: Lease, relationshipId: string): Promise<void> {
    assert.equal(lock.relationshipId, relationshipId);
    const queue = this.waiters.get(relationshipId) ?? [];
    const next = queue.shift();
    if (queue.length === 0) this.waiters.delete(relationshipId);
    else this.waiters.set(relationshipId, queue);
    if (next) next(this.lease(relationshipId));
    else this.held.delete(relationshipId);
  }

  private lease(relationshipId: string): Lease {
    this.sequence += 1;
    return { relationshipId, sequence: this.sequence };
  }
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

test("F-02 accepted Human Send persists only after the in-flight Twin turn releases", async () => {
  const manager = new DeterministicLockManager();
  const relationshipId = "relationship-a";
  const persisted: string[] = [];
  const allowTwinPersistence = deferred();

  const twinLock = await manager.acquire(relationshipId, "try");
  assert.ok(twinLock);
  const twinTurn = (async () => {
    await allowTwinPersistence.promise;
    persisted.push("twin");
    await manager.release(twinLock, relationshipId);
  })();

  const humanSend = runSerializedChatTurn(
    relationshipId,
    "wait",
    manager,
    async () => {
      persisted.push("human");
      return "accepted";
    },
  );

  assert.deepEqual(manager.waitRequests, [relationshipId]);
  assert.deepEqual(persisted, []);

  allowTwinPersistence.resolve();
  const [, humanResult] = await Promise.all([twinTurn, humanSend]);

  assert.deepEqual(humanResult, { acquired: true, value: "accepted" });
  assert.deepEqual(persisted, ["twin", "human"]);
});

test("existing try-mode conflicts remain immediate and relationship-scoped", async () => {
  const manager = new DeterministicLockManager();
  const firstRelationshipLock = await manager.acquire("relationship-a", "try");
  assert.ok(firstRelationshipLock);

  assert.equal(await manager.acquire("relationship-a", "try"), null);
  const otherRelationship = await runSerializedChatTurn(
    "relationship-b",
    "try",
    manager,
    async () => "persisted normally",
  );

  assert.deepEqual(otherRelationship, { acquired: true, value: "persisted normally" });
  await manager.release(firstRelationshipLock, "relationship-a");
});
