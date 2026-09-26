import { randomUUID } from "node:crypto";
import {
  extractRelationshipContinuitySignals,
  type ContinuitySignal,
  type ContinuitySignalType,
} from "./relationshipContinuity";
import {
  createSubscriberInteractionFingerprint,
  updateSubscriberInteractionFingerprint,
  type SubscriberInteractionFingerprint,
} from "./subscriberInteractionFingerprint";

type QueryResult<T = Record<string, unknown>> = { rows: T[] };
export type ContinuityQueryClient = {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<QueryResult<T>>;
  connect?: () => Promise<ContinuityQueryClient>;
  release?: () => void;
};

export type PersistContinuityInput = {
  relationshipId: string;
  subscriberMessageId: string;
  subscriberMessage: string;
  occurrenceAt: Date | string;
  previousTwinReply?: string;
  subscriberId?: string;
};

export type PersistContinuityResult = {
  signals: ContinuitySignal[];
  fingerprint: SubscriberInteractionFingerprint;
};

const maxLimit = (value: number | undefined, fallback = 20) =>
  Math.max(1, Math.min(100, Math.floor(value ?? fallback)));

function fingerprintObservation(message: string, occurrenceAt: Date | string) {
  const length = message.trim().length;
  const textLength = length <= 80 ? "short" : length <= 500 ? "medium" : "long";
  const responseTarget = /[?？]\s*$/.test(message.trim()) ? "question" : "statement";
  // An hour is only retained when a caller supplies an explicit timezone/window.
  // This store intentionally does not infer one from the server clock.
  void occurrenceAt;
  return {
    textLength: textLength as "short" | "medium" | "long",
    responseTarget: responseTarget as "question" | "statement",
    modality: "text" as const,
    provenance: "subscriber_message",
  };
}

function safeMetadata(signal: ContinuitySignal) {
  return {
    recurrenceKey: signal.recurrenceKey ?? null,
    contradiction: signal.contradiction?.signal ?? null,
  };
}

async function transaction<T>(db: ContinuityQueryClient, fn: (client: ContinuityQueryClient) => Promise<T>) {
  const client = db.connect ? await db.connect() : db;
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch { /* preserve original error */ }
    throw error;
  } finally {
    if (client !== db) client.release?.();
  }
}

/**
 * Persists only extractor-approved summaries. The original Subscriber message
 * is used for extraction and fingerprinting, but never placed in metadata.
 */
export async function persistRelationshipContinuity(
  db: ContinuityQueryClient,
  input: PersistContinuityInput,
): Promise<PersistContinuityResult> {
  if (!input.relationshipId || !input.subscriberMessageId || !input.subscriberMessage.trim()) {
    throw new Error("A relationship, message id, and message are required.");
  }
  const signals = extractRelationshipContinuitySignals(input.subscriberMessage, {
    occurrenceAt: input.occurrenceAt,
  });
  return transaction(db, async (client) => {
    let subscriberId = input.subscriberId;
    if (!subscriberId) {
      const relationship = await client.query<{ subscriber_id: string }>(
        "SELECT subscriber_id FROM relationships WHERE id = $1",
        [input.relationshipId],
      );
      subscriberId = relationship.rows[0]?.subscriber_id;
    }
    if (!subscriberId) throw new Error("Relationship subscriber could not be resolved.");

    for (const item of signals) {
      if (item.contradiction) {
        await client.query(
          `UPDATE relationship_continuity_memories
           SET status = 'inactive', updated_at = now()
           WHERE relationship_id = $1 AND normalized_key = $2 AND status = 'active'`,
          [input.relationshipId, item.normalizedKey],
        );
      }
      await client.query(
        `INSERT INTO relationship_continuity_memories
          (id, relationship_id, source_message_id, memory_type, source_type,
           normalized_key, content, confidence, share_class, evidence_count,
           status, due_at, expires_at, metadata, last_referenced_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 1, $10, $11, $12, $13, $14, now())
         ON CONFLICT (relationship_id, memory_type, normalized_key)
         WHERE status = 'active'
         DO UPDATE SET content = EXCLUDED.content,
           confidence = GREATEST(relationship_continuity_memories.confidence, EXCLUDED.confidence),
           evidence_count = relationship_continuity_memories.evidence_count + 1,
           due_at = COALESCE(EXCLUDED.due_at, relationship_continuity_memories.due_at),
           expires_at = EXCLUDED.expires_at,
           last_referenced_at = EXCLUDED.last_referenced_at,
           updated_at = now()`,
        [
          randomUUID(), input.relationshipId, input.subscriberMessageId, item.type,
          item.sourceType, item.normalizedKey, item.safeSummary, item.confidence,
          item.shareClass, item.active ? "active" : "inactive", item.dueAt ?? null,
          item.expiresAt ?? null, safeMetadata(item), item.observedAt,
        ],
      );
    }

    const existing = await client.query<{ fingerprint: SubscriberInteractionFingerprint | null }>(
      "SELECT fingerprint FROM subscriber_interaction_fingerprints WHERE subscriber_id = $1",
      [subscriberId],
    );
    const prior = existing.rows[0]?.fingerprint ?? createSubscriberInteractionFingerprint();
    const fingerprint = updateSubscriberInteractionFingerprint(
      prior,
      fingerprintObservation(input.subscriberMessage, input.occurrenceAt),
    );
    await client.query(
      `INSERT INTO subscriber_interaction_fingerprints
        (subscriber_id, fingerprint, cross_creator_enabled, updated_at)
       VALUES ($1, $2::jsonb, false, now())
       ON CONFLICT (subscriber_id) DO UPDATE
       SET fingerprint = $2::jsonb, updated_at = now()`,
      [subscriberId, JSON.stringify(fingerprint)],
    );
    return { signals, fingerprint };
  });
}

export type ContinuityMemoryRow = {
  id: string; memory_type: ContinuitySignalType; normalized_key: string;
  content: string; confidence: number; due_at: string | null;
  expires_at: string | null; evidence_count: number; last_referenced_at: string;
};

export async function getActiveRelationshipContinuity(
  db: ContinuityQueryClient,
  relationshipId: string,
  limit?: number,
): Promise<ContinuityMemoryRow[]> {
  const result = await db.query<ContinuityMemoryRow>(
    `SELECT id, memory_type, normalized_key, content, confidence, due_at,
            expires_at, evidence_count, last_referenced_at
     FROM relationship_continuity_memories
     WHERE relationship_id = $1 AND status = 'active'
       AND share_class = 'RELATIONSHIP_PRIVATE'
       AND memory_type <> 'BOUNDARY'
       AND (expires_at IS NULL OR expires_at > now())
     ORDER BY last_referenced_at DESC LIMIT $2`,
    [relationshipId, maxLimit(limit)],
  );
  return result.rows;
}

export async function getPermittedSubscriberInteractionPrior(
  db: ContinuityQueryClient,
  subscriberId: string,
): Promise<SubscriberInteractionFingerprint | null> {
  const result = await db.query<{ fingerprint: SubscriberInteractionFingerprint; cross_creator_enabled: boolean }>(
    `SELECT fingerprint, cross_creator_enabled
     FROM subscriber_interaction_fingerprints
     WHERE subscriber_id = $1 AND cross_creator_enabled = true`,
    [subscriberId],
  );
  return result.rows[0]?.cross_creator_enabled ? result.rows[0].fingerprint : null;
}

export type CreatorActivitySummary = {
  recentMessages: Array<{ role: "creator"; source: "human" | "twin"; content: string; created_at: string }>;
  openLoops: Array<{ content: string; due_at: string | null }>;
  pendingHumanReplies: Array<{ original_question: string; created_at: string }>;
};

export async function getCreatorActivitySummary(
  db: ContinuityQueryClient,
  creatorId: string,
  limit?: number,
): Promise<CreatorActivitySummary> {
  const bounded = maxLimit(limit);
  const [messages, loops, pending] = await Promise.all([
    db.query<CreatorActivitySummary["recentMessages"][number]>(
      `SELECT m.role, m.source, m.content, m.created_at
       FROM conversation_messages m JOIN relationships r ON r.id = m.relationship_id
       WHERE r.creator_id = $1 AND m.role = 'creator'
       ORDER BY m.created_at DESC LIMIT $2`, [creatorId, bounded]),
    db.query<CreatorActivitySummary["openLoops"][number]>(
      `SELECT content, due_at FROM relationship_continuity_memories m
       JOIN relationships r ON r.id = m.relationship_id
       WHERE r.creator_id = $1 AND m.memory_type = 'OPEN_LOOP'
         AND m.status = 'active' AND (m.expires_at IS NULL OR m.expires_at > now())
       ORDER BY m.last_referenced_at DESC LIMIT $2`, [creatorId, bounded]),
    db.query<CreatorActivitySummary["pendingHumanReplies"][number]>(
      `SELECT p.original_question, p.created_at
       FROM pending_human_replies p JOIN relationships r ON r.id = p.relationship_id
       WHERE r.creator_id = $1 AND p.status IN ('pending', 'drafted')
       ORDER BY p.created_at DESC LIMIT $2`, [creatorId, bounded]),
  ]);
  return { recentMessages: messages.rows, openLoops: loops.rows, pendingHumanReplies: pending.rows };
}