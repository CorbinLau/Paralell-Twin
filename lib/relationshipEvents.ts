import { randomUUID } from "node:crypto";

type QueryClient = {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
};

/**
 * Record an appearance only when this is a real human Creator message and a
 * delivered Twin Presence message already exists earlier in the same thread.
 * The event links to the message but does not copy its private content.
 */
export async function recordHumanAppearanceEvent(
  db: QueryClient,
  relationshipId: string,
  messageId: string,
): Promise<string | null> {
  const eventId = randomUUID();
  const result = await db.query<{ id: string }>(
    `INSERT INTO relationship_continuity_memories
       (id, relationship_id, source_message_id, memory_type, source_type,
        normalized_key, content, confidence, share_class, status, metadata)
     SELECT $1, creator_message.relationship_id, creator_message.id,
            'PRESENCE_HISTORY', 'CREATOR_CONFIRMATION',
            'human-appearance:' || creator_message.id::text,
            'Creator appeared in the relationship conversation.',
            1, 'RELATIONSHIP_PRIVATE', 'inactive',
            jsonb_build_object(
              'kind', 'HUMAN_APPEARANCE',
              'sourceMessageId', creator_message.id::text,
              'observedAt', creator_message.created_at
            )
     FROM conversation_messages creator_message
     WHERE creator_message.id = $3::uuid
       AND creator_message.relationship_id = $2
       AND creator_message.role = 'creator'
       AND creator_message.source = 'human'
       AND EXISTS (
         SELECT 1
         FROM relationship_continuity_memories delivered_event
         JOIN conversation_messages presence_message
           ON presence_message.id = delivered_event.source_message_id
         WHERE delivered_event.relationship_id = creator_message.relationship_id
           AND delivered_event.memory_type = 'PRESENCE_HISTORY'
           AND delivered_event.metadata->>'kind' = 'EVALUATION'
           AND delivered_event.metadata->>'decision' = 'SEND'
           AND delivered_event.metadata->>'delivered' = 'true'
           AND presence_message.role = 'creator'
           AND presence_message.source = 'twin'
           AND presence_message.message_order < creator_message.message_order
       )
       AND NOT EXISTS (
         SELECT 1
         FROM relationship_continuity_memories existing_event
         WHERE existing_event.relationship_id = creator_message.relationship_id
           AND existing_event.source_message_id = creator_message.id
           AND existing_event.memory_type = 'PRESENCE_HISTORY'
           AND existing_event.metadata->>'kind' = 'HUMAN_APPEARANCE'
       )
     RETURNING id`,
    [eventId, relationshipId, messageId],
  );
  return result.rows[0]?.id ?? null;
}

export type RelationshipRhythmSummary = {
  lastSubscriberMessageAt: string | null;
  lastTwinMessageAt: string | null;
  lastHumanCreatorMessageAt: string | null;
  lastProactivePresenceAt: string | null;
  lastHumanAppearanceAt: string | null;
  recentProactiveCount: number;
  unresolvedOpenLoopCount: number;
};

function timestamp(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}

export async function getRelationshipRhythmSummary(
  db: QueryClient,
  relationshipId: string,
  creatorId: string,
  asOf = new Date(),
): Promise<RelationshipRhythmSummary | null> {
  const result = await db.query<{
    last_subscriber_message_at: Date | string | null;
    last_twin_message_at: Date | string | null;
    last_human_creator_message_at: Date | string | null;
    last_proactive_presence_at: Date | string | null;
    last_human_appearance_at: Date | string | null;
    recent_proactive_count: number | string;
    unresolved_open_loop_count: number | string;
  }>(
    `SELECT
       (SELECT max(m.created_at) FROM conversation_messages m
        WHERE m.relationship_id = r.id AND m.role = 'subscriber') AS last_subscriber_message_at,
       (SELECT max(m.created_at) FROM conversation_messages m
        WHERE m.relationship_id = r.id AND m.role = 'creator' AND m.source = 'twin') AS last_twin_message_at,
       (SELECT max(m.created_at) FROM conversation_messages m
        WHERE m.relationship_id = r.id AND m.role = 'creator' AND m.source = 'human') AS last_human_creator_message_at,
       (SELECT max((h.metadata->>'evaluatedAt')::timestamptz)
        FROM relationship_continuity_memories h
        WHERE h.relationship_id = r.id AND h.memory_type = 'PRESENCE_HISTORY'
          AND h.metadata->>'kind' = 'EVALUATION'
          AND h.metadata->>'decision' = 'SEND'
          AND h.metadata->>'delivered' = 'true') AS last_proactive_presence_at,
       (SELECT max(m.created_at) FROM relationship_continuity_memories h
        JOIN conversation_messages m ON m.id = h.source_message_id
        WHERE h.relationship_id = r.id AND h.memory_type = 'PRESENCE_HISTORY'
          AND h.metadata->>'kind' = 'HUMAN_APPEARANCE') AS last_human_appearance_at,
       (SELECT count(DISTINCT COALESCE(h.metadata->>'relatedMemoryId', h.id::text))::int
        FROM relationship_continuity_memories h
        WHERE h.relationship_id = r.id AND h.memory_type = 'PRESENCE_HISTORY'
          AND h.metadata->>'kind' = 'EVALUATION'
          AND h.metadata->>'decision' = 'SEND'
          AND h.metadata->>'delivered' = 'true'
          AND (h.metadata->>'evaluatedAt')::timestamptz > $3::timestamptz - interval '24 hours'
          AND (h.metadata->>'evaluatedAt')::timestamptz <= $3::timestamptz) AS recent_proactive_count,
       (SELECT count(*)::int FROM relationship_continuity_memories m
        WHERE m.relationship_id = r.id AND m.memory_type = 'OPEN_LOOP'
          AND m.status = 'active'
          AND (m.expires_at IS NULL OR m.expires_at > $3::timestamptz)) AS unresolved_open_loop_count
     FROM relationships r
     WHERE r.id = $1 AND r.creator_id = $2`,
    [relationshipId, creatorId, asOf],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    lastSubscriberMessageAt: timestamp(row.last_subscriber_message_at),
    lastTwinMessageAt: timestamp(row.last_twin_message_at),
    lastHumanCreatorMessageAt: timestamp(row.last_human_creator_message_at),
    lastProactivePresenceAt: timestamp(row.last_proactive_presence_at),
    lastHumanAppearanceAt: timestamp(row.last_human_appearance_at),
    recentProactiveCount: Number(row.recent_proactive_count) || 0,
    unresolvedOpenLoopCount: Number(row.unresolved_open_loop_count) || 0,
  };
}