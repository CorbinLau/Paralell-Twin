import assert from "node:assert/strict";
import test from "node:test";
import type { Pool } from "pg";
import { getDeliveredPresenceOpportunityIds } from "../lib/presenceHistory";

test("delivered opportunity lookup stays scoped to its relationship", async () => {
  const deliveries = new Map([
    ["relationship-a", new Set(["loop-a"])],
    ["relationship-b", new Set(["loop-b"])],
  ]);
  const calls: Array<{ relationshipId: string; opportunities: string[] }> = [];
  const db = {
    async query(_text: string, values?: unknown[]) {
      const relationshipId = String(values?.[0]);
      const opportunities = values?.[1] as string[];
      calls.push({ relationshipId, opportunities });
      return {
        rows: [...(deliveries.get(relationshipId) ?? [])]
          .filter((id) => opportunities.includes(id))
          .map((opportunity_id) => ({ opportunity_id })),
      };
    },
  } as unknown as Pick<Pool, "query">;

  const relationshipA = await getDeliveredPresenceOpportunityIds(
    "relationship-a",
    ["loop-a", "loop-b", "loop-c"],
    db,
  );
  const relationshipB = await getDeliveredPresenceOpportunityIds(
    "relationship-b",
    ["loop-a", "loop-b", "loop-c"],
    db,
  );

  assert.deepEqual([...relationshipA], ["loop-a"]);
  assert.deepEqual([...relationshipB], ["loop-b"]);
  assert.deepEqual(calls.map(({ relationshipId }) => relationshipId), [
    "relationship-a",
    "relationship-b",
  ]);
  assert.deepEqual([...await getDeliveredPresenceOpportunityIds("relationship-a", [], db)], []);
  assert.equal(calls.length, 2, "empty candidate sets need no history lookup");
});