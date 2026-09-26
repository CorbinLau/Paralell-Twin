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
    windowStart: signal.windowStart ?? null,
    windowEnd: signal.windowEnd ?? null,
    safeForProactive: signal.safeForProactive,
    observedAt: signal.observedAt,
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
    sourceMessageId: input.subscriberMessageId,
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
  relationship_id: string;
  source_message_id: string | null;
  source_type: string;
  created_at: string;
  safe_for_proactive: boolean;
  metadata: Record<string, unknown>;
};

export async function getActiveRelationshipContinuity(
  db: ContinuityQueryClient,
  relationshipId: string,
  limit?: number,
): Promise<ContinuityMemoryRow[]> {
  const result = await db.query<ContinuityMemoryRow>(
    `SELECT id, relationship_id, source_message_id, source_type, created_at,
            memory_type, normalized_key, content, confidence, due_at, expires_at,
            evidence_count, last_referenced_at,
            COALESCE((metadata->>'safeForProactive')::boolean,
              memory_type IN ('OPEN_LOOP', 'RECURRING_CONTEXT')) AS safe_for_proactive,
            metadata
     FROM relationship_continuity_memories
     WHERE relationship_id = $1 AND status = 'active'
       AND share_class = 'RELATIONSHIP_PRIVATE'
        AND memory_type IN ('FACT', 'OPEN_LOOP', 'SHARED_MOMENT', 'INSIDE_JOKE', 'RECURRING_CONTEXT')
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
  conversationsContinued: number;
  whileAway: Array<{
    relationshipId: string;
    slug: string;
    subscriberName: string;
    whatHappened: string[];
    whatChanged: string[];
    needsCreator: string[];
    lastPresenceText: string;
    latestSubscriberReply: string | null;
    resolutionSummary: string | null;
    humanAppearanceAt: string | null;
    subscriberReplyAfterAppearance: string | null;
    rhythm: {
      lastSubscriberMessageAt: string | null;
      lastTwinMessageAt: string | null;
      lastHumanCreatorMessageAt: string | null;
      lastProactivePresenceAt: string | null;
      lastHumanAppearanceAt: string | null;
      recentProactiveCount: number;
      unresolvedOpenLoopCount: number;
    };
    messagesSincePresence: number;
    twinMessagesSincePresence: number;
    openLoopsResolved: number;
    relatedLoopStatus: "active" | "resolved" | null;
  }>;
};

export async function getCreatorActivitySummary(
  db: ContinuityQueryClient,
  creatorId: string,
  limit?: number,
): Promise<CreatorActivitySummary> {
  const bounded = maxLimit(limit);
  const [messages, loops, pending, away, continued] = await Promise.all([
    db.query<CreatorActivitySummary["recentMessages"][number]>(
      `SELECT m.role, m.source, m.content, m.created_at
       FROM conversation_messages m JOIN relationships r ON r.id = m.relationship_id
       WHERE r.creator_id = $1 AND m.role = 'creator'
       ORDER BY m.message_order DESC LIMIT $2`, [creatorId, bounded]),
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
    db.query<{
      relationship_id: string;
      slug: string;
      subscriber_name: string;
      presence_text: string;
      related_memory_id: string | null;
      latest_subscriber_reply: string | null;
      human_appearance_at: string | null;
      subscriber_reply_after_appearance: string | null;
      last_subscriber_message_at: string | null;
      last_twin_message_at: string | null;
      last_human_creator_message_at: string | null;
      last_proactive_presence_at: string | null;
      recent_proactive_count: number;
      unresolved_open_loop_count: number;
      messages_since_presence: number;
      twin_messages_since_presence: number;
    }>(
      `WITH delivered_presence AS (
         SELECT DISTINCT ON (r.id)
           r.id AS relationship_id, c.slug, s.display_name AS subscriber_name,
           presence.content AS presence_text,
           h.metadata->>'relatedMemoryId' AS related_memory_id,
           presence.message_order
         FROM relationships r
         JOIN creators c ON c.id = r.creator_id
         JOIN subscribers s ON s.id = r.subscriber_id
         JOIN relationship_continuity_memories h
           ON h.relationship_id = r.id AND h.memory_type = 'PRESENCE_HISTORY'
          AND h.metadata->>'kind' = 'EVALUATION'
          AND h.metadata->>'decision' = 'SEND'
          AND h.metadata->>'delivered' = 'true'
         JOIN conversation_messages presence ON presence.id = h.source_message_id
         WHERE r.creator_id = $1
         ORDER BY r.id, presence.message_order DESC
       )
       SELECT d.relationship_id, d.slug, d.subscriber_name, d.presence_text,
              d.related_memory_id,
              (SELECT m.content FROM conversation_messages m
               WHERE m.relationship_id = d.relationship_id
                 AND m.role = 'subscriber' AND m.message_order > d.message_order
               ORDER BY m.message_order DESC LIMIT 1) AS latest_subscriber_reply,
               appearance.appearance_at AS human_appearance_at,
               (SELECT m.content FROM conversation_messages m
                WHERE m.relationship_id = d.relationship_id
                  AND m.role = 'subscriber' AND m.message_order > appearance.message_order
                ORDER BY m.message_order DESC LIMIT 1) AS subscriber_reply_after_appearance,
               (SELECT max(m.created_at)::text FROM conversation_messages m
                WHERE m.relationship_id = d.relationship_id AND m.role = 'subscriber')
                  AS last_subscriber_message_at,
               (SELECT max(m.created_at)::text FROM conversation_messages m
                WHERE m.relationship_id = d.relationship_id
                  AND m.role = 'creator' AND m.source = 'twin') AS last_twin_message_at,
               (SELECT max(m.created_at)::text FROM conversation_messages m
                WHERE m.relationship_id = d.relationship_id
                  AND m.role = 'creator' AND m.source = 'human') AS last_human_creator_message_at,
               (SELECT max((h.metadata->>'evaluatedAt')::timestamptz)::text
                FROM relationship_continuity_memories h
                WHERE h.relationship_id = d.relationship_id AND h.memory_type = 'PRESENCE_HISTORY'
                  AND h.metadata->>'kind' = 'EVALUATION'
                  AND h.metadata->>'decision' = 'SEND' AND h.metadata->>'delivered' = 'true')
                  AS last_proactive_presence_at,
               (SELECT count(DISTINCT COALESCE(h.metadata->>'relatedMemoryId', h.id::text))::int
                FROM relationship_continuity_memories h
                WHERE h.relationship_id = d.relationship_id AND h.memory_type = 'PRESENCE_HISTORY'
                  AND h.metadata->>'kind' = 'EVALUATION'
                  AND h.metadata->>'decision' = 'SEND' AND h.metadata->>'delivered' = 'true'
                  AND (h.metadata->>'evaluatedAt')::timestamptz > now() - interval '24 hours'
                  AND (h.metadata->>'evaluatedAt')::timestamptz <= now()) AS recent_proactive_count,
               (SELECT count(*)::int FROM relationship_continuity_memories m
                WHERE m.relationship_id = d.relationship_id AND m.memory_type = 'OPEN_LOOP'
                  AND m.status = 'active'
                  AND (m.expires_at IS NULL OR m.expires_at > now())) AS unresolved_open_loop_count,
              (SELECT count(*)::int FROM conversation_messages m
               WHERE m.relationship_id = d.relationship_id
                  AND m.message_order > d.message_order) AS messages_since_presence,
               (SELECT count(*)::int FROM conversation_messages m
                WHERE m.relationship_id = d.relationship_id
                  AND m.message_order > d.message_order
                  AND m.role = 'creator' AND m.source = 'twin') AS twin_messages_since_presence
       FROM delivered_presence d
        LEFT JOIN LATERAL (
          SELECT creator_message.message_order,
                 creator_message.created_at::text AS appearance_at
          FROM relationship_continuity_memories appearance
          JOIN conversation_messages creator_message
            ON creator_message.id = appearance.source_message_id
          WHERE appearance.relationship_id = d.relationship_id
            AND appearance.memory_type = 'PRESENCE_HISTORY'
            AND appearance.metadata->>'kind' = 'HUMAN_APPEARANCE'
            AND creator_message.role = 'creator'
            AND creator_message.source = 'human'
            AND creator_message.message_order > d.message_order
          ORDER BY creator_message.message_order DESC
          LIMIT 1
        ) appearance ON true
       ORDER BY d.relationship_id
       LIMIT $2`, [creatorId, bounded]),
    db.query<{ count: number }>(
      `WITH delivered_presence AS (
         SELECT DISTINCT ON (r.id) r.id AS relationship_id, presence.message_order
         FROM relationships r
         JOIN relationship_continuity_memories h
           ON h.relationship_id = r.id AND h.memory_type = 'PRESENCE_HISTORY'
          AND h.metadata->>'kind' = 'EVALUATION'
          AND h.metadata->>'decision' = 'SEND'
          AND h.metadata->>'delivered' = 'true'
         JOIN conversation_messages presence ON presence.id = h.source_message_id
         WHERE r.creator_id = $1
         ORDER BY r.id, presence.message_order DESC
       )
       SELECT count(*)::int AS count
       FROM delivered_presence d
       WHERE EXISTS (
         SELECT 1 FROM conversation_messages m
         WHERE m.relationship_id = d.relationship_id
           AND m.message_order > d.message_order
           AND m.role = 'creator' AND m.source = 'twin'
       )`,
      [creatorId],
    ),
  ]);
  const [continuity, pendingByRelationship] = await Promise.all([
    db.query<{
      id: string; relationship_id: string; status: string; source_content: string;
      normalized_key: string; memory_content: string; resolution_summary: string | null;
    }>(
      `SELECT m.id, m.relationship_id, m.status, m.normalized_key, source.content AS source_content,
              m.content AS memory_content,
              m.metadata->'resolution'->>'summary' AS resolution_summary
       FROM relationship_continuity_memories m
       JOIN relationships r ON r.id = m.relationship_id
       JOIN conversation_messages source ON source.id = m.source_message_id
       WHERE r.creator_id = $1 AND m.memory_type = 'OPEN_LOOP'
         AND m.status IN ('active', 'resolved')
       ORDER BY m.updated_at DESC LIMIT $2`,
      [creatorId, bounded * 20],
    ),
    db.query<{ relationship_id: string; original_question: string }>(
      `SELECT p.relationship_id, p.original_question
       FROM pending_human_replies p JOIN relationships r ON r.id = p.relationship_id
       WHERE r.creator_id = $1 AND p.status IN ('pending', 'drafted')
       ORDER BY p.created_at DESC LIMIT $2`,
      [creatorId, bounded * 20],
    ),
  ]);
  const whileAway = away.rows.map((row) => {
    const relatedLoop = continuity.rows.find((item) => item.id === row.related_memory_id);
    const resolvedCount = relatedLoop?.status === "resolved" ? 1 : 0;
    const pendingReply = pendingByRelationship.rows.find((item) => item.relationship_id === row.relationship_id);
    const eventKey = relatedLoop?.normalized_key ?? "";
    const subject = /\bpresentation\b/i.test(eventKey) ? "the presentation"
      : /\binterview\b/i.test(eventKey) ? "the interview"
      : /\bdog-health\b/i.test(eventKey) ? "their dog"
      : /\b(?:train|bus|commute)\b/i.test(eventKey) ? "the commute"
      : "a recent follow-up";
    const latestReply = row.latest_subscriber_reply?.slice(0, 240) ?? null;
    const changes = [
      ...(relatedLoop?.resolution_summary ? [relatedLoop.resolution_summary]
        : latestReply ? [`Subscriber shared: ${latestReply}`] : []),
      ...(relatedLoop?.status === "resolved" ? ["The follow-up is resolved."]
        : relatedLoop?.status === "active" ? ["The follow-up is still open."] : []),
      `${row.messages_since_presence} message${row.messages_since_presence === 1 ? "" : "s"} exchanged since the check-in.`,
    ];
    const relatedLoopStatus: "active" | "resolved" | null =
      relatedLoop?.status === "active" ? "active"
        : relatedLoop?.status === "resolved" ? "resolved"
          : null;
    return {
      relationshipId: row.relationship_id,
      slug: row.slug,
      subscriberName: row.subscriber_name,
      whatHappened: [relatedLoop?.memory_content ?? `Twin followed up about ${subject}.`],
      whatChanged: changes,
      needsCreator: pendingReply ? [`Awaiting your reply: ${pendingReply.original_question.slice(0, 240)}`]
        : ["No human reply currently required."],
      lastPresenceText: row.presence_text,
      latestSubscriberReply: latestReply,
      resolutionSummary: relatedLoop?.resolution_summary ?? null,
      humanAppearanceAt: row.human_appearance_at ?? null,
      subscriberReplyAfterAppearance: row.subscriber_reply_after_appearance?.slice(0, 240) ?? null,
      rhythm: {
        lastSubscriberMessageAt: row.last_subscriber_message_at ?? null,
        lastTwinMessageAt: row.last_twin_message_at ?? null,
        lastHumanCreatorMessageAt: row.last_human_creator_message_at ?? null,
        lastProactivePresenceAt: row.last_proactive_presence_at ?? null,
        lastHumanAppearanceAt: row.human_appearance_at ?? null,
        recentProactiveCount: Number(row.recent_proactive_count) || 0,
        unresolvedOpenLoopCount: Number(row.unresolved_open_loop_count) || 0,
      },
      messagesSincePresence: row.messages_since_presence,
      twinMessagesSincePresence: row.twin_messages_since_presence,
      openLoopsResolved: resolvedCount,
      relatedLoopStatus,
    };
  });
  return {
    recentMessages: messages.rows,
    openLoops: loops.rows,
    pendingHumanReplies: pending.rows,
    conversationsContinued: continued.rows[0]?.count ?? 0,
    whileAway,
  };
}