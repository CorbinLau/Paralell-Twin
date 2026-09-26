import { createHash, randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { DeliveryPayload } from "./conversation";
import { getDb } from "./db";
import type { PresenceModality } from "./presenceOrchestrator";

export type PresenceDecision = "SEND" | "NO_SEND";

export type PresenceEvaluationEvent = {
  relationshipId: string;
  evaluatedAt: string;
  decision: PresenceDecision;
  reason: string;
  modality: PresenceModality;
  delivered: boolean;
  relatedMemoryId?: string;
  mediaId?: string;
  orchestratorReason?: string;
};

export type PresenceSimulationState = {
  creatorAway: boolean;
  simulatedNow: string;
  updatedAt: string;
};

export function stablePresenceRequestId(relationshipId: string, opportunityId: string): string {
  const hex = createHash("sha256")
    .update(`presence-delivery-v1:${relationshipId}:${opportunityId}`)
    .digest("hex")
    .slice(0, 32)
    .split("");
  hex[12] = "5";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

export async function hasDeliveredPresenceOpportunity(
  relationshipId: string,
  opportunityId: string,
  db: Pick<Pool, "query"> = getDb(),
): Promise<boolean> {
  const requestId = stablePresenceRequestId(relationshipId, opportunityId);
  const result = await db.query<{ role: string; source: string }>(
    `SELECT role, source FROM conversation_messages
     WHERE relationship_id = $1 AND request_id = $2::uuid
     LIMIT 1`,
    [relationshipId, requestId],
  );
  const row = result.rows[0];
  if (!row) return false;
  if (row.role !== "creator" || row.source !== "twin") {
    throw new Error("Presence delivery idempotency key belongs to a different message.");
  }
  return true;
}

export async function getDeliveredPresenceOpportunityIds(
  relationshipId: string,
  opportunityIds: readonly string[],
  db: Pick<Pool, "query"> = getDb(),
): Promise<Set<string>> {
  const candidates = [...new Set(opportunityIds)];
  if (candidates.length === 0) return new Set();
  const result = await db.query<{ opportunity_id: string | null }>(
    `SELECT DISTINCT metadata->>'relatedMemoryId' AS opportunity_id
     FROM relationship_continuity_memories
     WHERE relationship_id = $1 AND memory_type = 'PRESENCE_HISTORY'
       AND metadata->>'kind' = 'EVALUATION'
       AND metadata->>'decision' = 'SEND'
       AND metadata->>'delivered' = 'true'
       AND metadata->>'relatedMemoryId' = ANY($2::text[])`,
    [relationshipId, candidates],
  );
  return new Set(result.rows.flatMap(({ opportunity_id }) =>
    typeof opportunity_id === "string" ? [opportunity_id] : [],
  ));
}

function rowToEvent(row: { id: string; created_at: Date; metadata: Record<string, unknown> }): PresenceEvaluationEvent {
  return {
    relationshipId: String(row.metadata.relationshipId ?? ""),
    evaluatedAt: String(row.metadata.evaluatedAt ?? row.created_at.toISOString()),
    decision: row.metadata.decision === "SEND" ? "SEND" : "NO_SEND",
    reason: String(row.metadata.reason ?? "UNKNOWN"),
    modality: String(row.metadata.modality ?? "NO_SEND") as PresenceModality,
    delivered: row.metadata.delivered === true,
    ...(typeof row.metadata.relatedMemoryId === "string" ? { relatedMemoryId: row.metadata.relatedMemoryId } : {}),
    ...(typeof row.metadata.mediaId === "string" ? { mediaId: row.metadata.mediaId } : {}),
    ...(typeof row.metadata.orchestratorReason === "string" ? { orchestratorReason: row.metadata.orchestratorReason } : {}),
  };
}

export async function getPresenceSimulationState(relationshipId: string): Promise<PresenceSimulationState | null> {
  const result = await getDb().query<{
    metadata: Record<string, unknown>;
    updated_at: Date;
  }>(
    `SELECT metadata, updated_at FROM relationship_continuity_memories
     WHERE relationship_id = $1 AND memory_type = 'PRESENCE_HISTORY'
       AND normalized_key = 'presence-simulation-state' AND status = 'active'
     LIMIT 1`,
    [relationshipId],
  );
  const row = result.rows[0];
  if (!row) return null;
  const simulatedNow = typeof row.metadata.simulatedNow === "string" &&
    Number.isFinite(new Date(row.metadata.simulatedNow).getTime())
    ? new Date(row.metadata.simulatedNow).toISOString()
    : row.updated_at.toISOString();
  return {
    creatorAway: row.metadata.creatorAway === true,
    simulatedNow,
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function savePresenceSimulationState(
  relationshipId: string,
  state: Omit<PresenceSimulationState, "updatedAt">,
): Promise<PresenceSimulationState> {
  const result = await getDb().query<{ metadata: Record<string, unknown>; updated_at: Date }>(
    `INSERT INTO relationship_continuity_memories
      (id, relationship_id, memory_type, source_type, normalized_key, content,
       confidence, share_class, evidence_count, status, metadata, last_referenced_at, updated_at)
     VALUES ($1, $2, 'PRESENCE_HISTORY', 'PRESENCE_EVENT', 'presence-simulation-state',
       'Development preview simulation state.', 1, 'RELATIONSHIP_PRIVATE', 1, 'active', $3::jsonb, now(), now())
     ON CONFLICT (relationship_id, memory_type, normalized_key) WHERE status = 'active'
     DO UPDATE SET metadata = EXCLUDED.metadata,
       evidence_count = relationship_continuity_memories.evidence_count + 1,
       last_referenced_at = now(), updated_at = now()
     RETURNING metadata, updated_at`,
    [randomUUID(), relationshipId, JSON.stringify(state)],
  );
  const row = result.rows[0];
  return {
    creatorAway: row.metadata.creatorAway === true,
    simulatedNow: new Date(String(row.metadata.simulatedNow)).toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function getRecentPresenceEvents(relationshipId: string, limit = 12): Promise<PresenceEvaluationEvent[]> {
  const result = await getDb().query<{
    id: string; created_at: Date; metadata: Record<string, unknown>;
  }>(
    `SELECT id, created_at, metadata FROM relationship_continuity_memories
     WHERE relationship_id = $1 AND memory_type = 'PRESENCE_HISTORY'
       AND metadata->>'kind' = 'EVALUATION'
     ORDER BY created_at DESC, id DESC LIMIT $2`,
    [relationshipId, Math.max(1, Math.min(50, Math.floor(limit)))],
  );
  return result.rows.map(rowToEvent);
}

/**
 * Persist the decision audit and a SEND timeline item atomically. The stable
 * request id is unique per relationship/opportunity, so retries cannot create
 * another proactive message.
 */
export async function persistPresenceEvaluation(input: {
  event: PresenceEvaluationEvent;
  message?: string;
  delivery?: DeliveryPayload;
  opportunityId?: string;
}, db: Pick<Pool, "connect"> = getDb()) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    let messageId: string | null = null;
    let delivered = false;
    let deduplicated = false;

    if (input.event.decision === "SEND" && input.message && input.opportunityId) {
      const requestId = stablePresenceRequestId(input.event.relationshipId, input.opportunityId);
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO conversation_messages
          (id, relationship_id, role, source, content, request_id, delivery_payload)
         VALUES ($1, $2, 'creator', 'twin', $3, $4::uuid, $5::jsonb)
         ON CONFLICT (relationship_id, request_id) DO NOTHING
         RETURNING id`,
        [
          randomUUID(), input.event.relationshipId, input.message, requestId,
          JSON.stringify(input.delivery ?? { modality: "TEXT" }),
        ],
      );
      if (inserted.rows[0]) {
        messageId = inserted.rows[0].id;
        delivered = true;
      } else {
        const existing = await client.query<{ id: string; role: string; source: string }>(
          `SELECT id, role, source FROM conversation_messages
           WHERE relationship_id = $1 AND request_id = $2::uuid`,
          [input.event.relationshipId, requestId],
        );
        const row = existing.rows[0];
        if (!row || row.role !== "creator" || row.source !== "twin") {
          throw new Error("Presence delivery idempotency key belongs to a different message.");
        }
        messageId = row.id;
        delivered = true;
        deduplicated = true;
      }
    }

    const eventId = randomUUID();
    const event = {
      kind: "EVALUATION",
      relationshipId: input.event.relationshipId,
      evaluatedAt: input.event.evaluatedAt,
      decision: input.event.decision,
      reason: input.event.reason,
      modality: input.event.modality,
      delivered,
      deduplicated,
      relatedMemoryId: input.event.relatedMemoryId ?? null,
      mediaId: input.event.mediaId ?? null,
      orchestratorReason: input.event.orchestratorReason ?? null,
    };
    await client.query(
      `INSERT INTO relationship_continuity_memories
        (id, relationship_id, source_message_id, memory_type, source_type, normalized_key,
         content, confidence, share_class, status, metadata)
       VALUES ($1, $2, $3::uuid, 'PRESENCE_HISTORY', 'PRESENCE_EVENT', $4,
         $5, 1, 'RELATIONSHIP_PRIVATE', 'inactive', $6::jsonb)`,
      [
        eventId,
        input.event.relationshipId,
        messageId,
        `presence-evaluation:${eventId}`,
        delivered ? "A proactive presence was delivered." : "Presence was evaluated but not delivered.",
        JSON.stringify(event),
      ],
    );
    await client.query("COMMIT");
    return { messageId, delivered, deduplicated };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}