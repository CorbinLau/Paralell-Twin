import { parseRecordedVoiceDelivery, type RecordedVoiceDeliveryV1 } from "./recordedVoice";
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import { getDb } from "./db";
import { isRelevantHumanMemory } from "./humanMemory";
import { hasCanonConflict } from "./humanMemory";
import type { ActiveCreatorCanon } from "./creatorCanon";
import { createPendingHumanReply } from "./pendingHumanReplies";
import { deriveCreatorSentiment } from "./relationshipSentiment";
import type { CreatorSentiment } from "./relationshipSentiment";
import { splitExpressionMessageUnits } from "./creatorExpression";
import { persistRelationshipContinuity, type ContinuityQueryClient } from "./relationshipContinuityStore";
import { openLoopResolutionSummary } from "./presenceEvaluation";
import { recordHumanAppearanceEvent } from "./relationshipEvents";

export type DeliveryPayload = {
  modality: "TEXT" | "SYNTHETIC_VOICE" | "RECORDED_VOICE" | "PHOTO" | "SHORT_VIDEO" | "TEXT_MEDIA" | "VOICE_MEDIA";
  mediaId?: string;
  voiceProvenance?: "CREATOR_RECORDED" | "SYNTHETIC_TWIN" | "CREATOR_PERSONALLY_RECORDED";
  libraryAssetId?: string;
  voice?: RecordedVoiceDeliveryV1["voice"];
  fixture?: boolean;
  creatorPreview?: boolean;
};

export function withCreatorPreviewProvenance(
  delivery: DeliveryPayload | undefined,
  creatorPreview: boolean,
): DeliveryPayload | undefined {
  return delivery && creatorPreview ? { ...delivery, creatorPreview: true } : delivery;
}

export type LiveMessage = {
  id: string;
  sender: "me" | "them";
  text: string;
  createdAt: string;
  source: "human" | "twin";
  parts: string[];
  delivery?: DeliveryPayload;
};

export type ChatExchange = {
  reply: string;
  replyParts: string[];
  messages: LiveMessage[];
};

type MessageRow = {
  id: string; role: "subscriber" | "creator"; source: "human" | "twin";
  content: string; created_at: Date; delivery_payload?: unknown; message_order?: string;
};

export function parseDelivery(value: unknown): DeliveryPayload | undefined {
  if (!value || typeof value !== "object") return undefined;
  const item = value as Record<string, unknown>;
  if (item.modality === "RECORDED_VOICE" && item.voiceProvenance === "CREATOR_PERSONALLY_RECORDED") return parseRecordedVoiceDelivery(value);
  if (item.voiceProvenance === "CREATOR_PRERECORDED" || item.voiceProvenance === "SYNTHETIC_AUTHORIZED" || item.voice) return undefined;
  const modalities = ["TEXT", "SYNTHETIC_VOICE", "RECORDED_VOICE", "PHOTO", "SHORT_VIDEO", "TEXT_MEDIA", "VOICE_MEDIA"];
  if (typeof item.modality !== "string" || !modalities.includes(item.modality)) return undefined;
  return {
    modality: item.modality as DeliveryPayload["modality"],
    ...(typeof item.mediaId === "string" ? { mediaId: item.mediaId } : {}),
    ...(item.voiceProvenance === "CREATOR_RECORDED" || item.voiceProvenance === "SYNTHETIC_TWIN" ? { voiceProvenance: item.voiceProvenance } : {}),
    ...(typeof item.fixture === "boolean" ? { fixture: item.fixture } : {}),
    ...(typeof item.creatorPreview === "boolean" ? { creatorPreview: item.creatorPreview } : {}),
  };
}

function toLiveMessage(row: MessageRow): LiveMessage {
  return {
    id: row.id,
    sender: row.role === "subscriber" ? "me" : "them",
    text: row.content,
    createdAt: row.created_at.toISOString(),
    source: row.source,
    parts: parseRecordedVoiceDelivery(row.delivery_payload) ? [] : splitExpressionMessageUnits(row.content),
    delivery: parseDelivery(row.delivery_payload),
  };
}

export async function getLiveMessages(
  relationshipId: string,
  db: Pick<Pool, "query"> = getDb(),
): Promise<LiveMessage[]> {
  const result = await db.query<MessageRow>(
    `SELECT id, role, source, content, created_at, delivery_payload FROM conversation_messages
     WHERE relationship_id = $1 ORDER BY message_order`,
    [relationshipId],
  );
  return result.rows.map(toLiveMessage);
}

export async function getRecentHistory(relationshipId: string, canon: ActiveCreatorCanon) {
  const result = await getDb().query<MessageRow & { source: "human" | "twin" }>(
    `SELECT m.id, m.role, m.source, m.content, m.created_at
     FROM conversation_messages m
     LEFT JOIN relationship_memories rm ON rm.source_message_id = m.id
     WHERE m.relationship_id = $1 AND (rm.review_status IS NULL OR rm.review_status = 'clear')
     ORDER BY m.message_order DESC LIMIT 12`,
    [relationshipId],
  );
  return result.rows.reverse()
    .filter((row) => row.source !== "human" || !hasCanonConflict(row.content, canon))
    .map((row) => ({
    role: row.role === "subscriber" ? "user" as const : "assistant" as const,
    content: row.content,
  }));
}

export async function getRelevantHumanMemories(relationshipId: string, subscriberName: string, message: string, canon: ActiveCreatorCanon): Promise<string[]> {
  const result = await getDb().query<{ content: string; original_question: string }>(
    `SELECT rm.content, p.original_question
     FROM relationship_memories rm
     JOIN conversation_messages cm ON cm.id = rm.source_message_id
     JOIN pending_human_replies p ON p.id = cm.pending_reply_id
     WHERE rm.relationship_id = $1 AND rm.authority = 'human_confirmed' AND rm.review_status = 'clear'
     ORDER BY rm.created_at DESC LIMIT 30`,
    [relationshipId],
  );
  return result.rows
    .filter((row) => isRelevantHumanMemory(message, row.original_question, row.content) &&
      !hasCanonConflict(row.content, canon))
    .slice(0, 5)
    .map((row) => `${subscriberName} asked: ${row.original_question} ${canon.name} answered: ${row.content}`);
}

export async function getRelationshipCreatorSentiment(
  relationshipId: string,
  canon: ActiveCreatorCanon,
): Promise<CreatorSentiment> {
  const result = await getDb().query<{
    content: string;
    role: "creator" | "subscriber";
    source: "human" | "twin";
    authority: "human_confirmed" | "other";
    review_status: "clear" | "canon_conflict";
  }>(
    `SELECT rm.content, cm.role, cm.source, rm.authority, rm.review_status
     FROM relationship_memories rm
     JOIN conversation_messages cm ON cm.id = rm.source_message_id
     WHERE rm.relationship_id = $1
       AND rm.authority = 'human_confirmed'
       AND rm.review_status = 'clear'
       AND cm.role = 'creator'
       AND cm.source = 'human'
     ORDER BY cm.message_order`,
    [relationshipId],
  );
  const sentiment = deriveCreatorSentiment(result.rows
    .filter((row) => !hasCanonConflict(row.content, canon))
    .map((row) => ({
      content: row.content,
      role: row.role,
      source: row.source,
      authority: row.authority,
      reviewStatus: row.review_status,
    })));
  const flirtationRestricted = canon.boundaries.some((boundary) =>
    /\b(?:no|avoid|don't|do not)\b.{0,35}\bflirt(?:ing|ation)\b|\bflirt(?:ing|ation)\b.{0,24}\b(?:restricted|not allowed|off[- ]limits)\b/i.test(boundary),
  );
  return flirtationRestricted ? { ...sentiment, flirtation: "restricted" } : sentiment;
}

// A reply is visible only when the subscriber message and the response both commit.
export async function getChatExchangeByRequestId(
  relationshipId: string,
  requestId: string,
  question: string,
  db: Pick<Pool, "query"> = getDb(),
): Promise<ChatExchange | null> {
  const result = await db.query<MessageRow & {
    question: string;
    reply_id: string;
    reply_content: string;
    reply_source: "human" | "twin";
    reply_created_at: Date;
    reply_delivery_payload?: unknown;
  }>(
    `SELECT s.id, s.role, s.source, s.content, s.created_at, s.content AS question,
             t.id AS reply_id, t.content AS reply_content, t.source AS reply_source,
             t.created_at AS reply_created_at, t.delivery_payload AS reply_delivery_payload
     FROM conversation_messages s
     JOIN conversation_messages t ON t.reply_to_message_id = s.id
     WHERE s.request_id = $1::uuid AND s.relationship_id = $2`,
    [requestId, relationshipId],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.question !== question) throw new Error("Chat request ID was reused with different content.");
  const reply = row.reply_content;
  const replyMessage: MessageRow = {
    id: row.reply_id,
    role: "creator",
    source: row.reply_source,
    content: reply,
    created_at: row.reply_created_at,
    delivery_payload: row.reply_delivery_payload,
  };
  return {
    reply,
    replyParts: splitExpressionMessageUnits(reply),
    messages: [toLiveMessage(row), toLiveMessage(replyMessage)],
  };
}

export async function persistChatExchange(
  relationshipId: string,
  question: string,
  reply: string,
  red: boolean,
  requestId: string,
  delivery?: DeliveryPayload,
): Promise<ChatExchange> {
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    const subscriber = await client.query<MessageRow>(
      `INSERT INTO conversation_messages (id, relationship_id, role, source, content, request_id)
       VALUES ($1, $2, 'subscriber', 'human', $3, $4::uuid)
        ON CONFLICT (relationship_id, request_id) DO NOTHING
       RETURNING id, role, source, content, created_at, message_order`,
      [randomUUID(), relationshipId, question, requestId],
    );
    if (!subscriber.rows[0]) {
      await client.query("ROLLBACK");
      const existing = await getChatExchangeByRequestId(relationshipId, requestId, question);
      if (!existing) throw new Error("Chat request could not be recovered.");
      return existing;
    }
    if (red) await createPendingHumanReply(relationshipId, question, client);
    const twin = await client.query<MessageRow>(
       `INSERT INTO conversation_messages
         (id, relationship_id, role, source, content, reply_to_message_id, delivery_payload)
        VALUES ($1, $2, 'creator', 'twin', $3, $4::uuid, $5::jsonb)
        RETURNING id, role, source, content, created_at, delivery_payload`,
       [
         randomUUID(),
         relationshipId,
         reply,
         subscriber.rows[0].id,
         delivery ? JSON.stringify(delivery) : null,
       ],
    );
     const prior = await client.query<{ content: string }>(
       `SELECT content FROM conversation_messages
        WHERE relationship_id = $1 AND role = 'creator' AND id <> $2
        ORDER BY message_order DESC LIMIT 1`,
       [relationshipId, twin.rows[0].id],
     );
     const continuityClient: ContinuityQueryClient = {
       query: async <T = Record<string, unknown>>(text: string, values?: unknown[]) => {
         if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(text.trim())) return { rows: [] as T[] };
         return client.query(text, values) as unknown as Promise<{ rows: T[] }>;
       },
     };
     await persistRelationshipContinuity(continuityClient, {
       relationshipId,
       subscriberMessageId: subscriber.rows[0].id,
       subscriberMessage: question,
       occurrenceAt: subscriber.rows[0].created_at,
       previousTwinReply: prior.rows[0]?.content,
     });
      const latestPresence = await client.query<{ related_memory_id: string | null }>(
        `SELECT h.metadata->>'relatedMemoryId' AS related_memory_id
         FROM relationship_continuity_memories h
         JOIN conversation_messages p ON p.id = h.source_message_id
         WHERE h.relationship_id = $1 AND h.memory_type = 'PRESENCE_HISTORY'
           AND h.metadata->>'kind' = 'EVALUATION'
           AND h.metadata->>'decision' = 'SEND'
           AND h.metadata->>'delivered' = 'true'
           AND p.message_order < $2
         ORDER BY p.message_order DESC LIMIT 1`,
        [relationshipId, subscriber.rows[0].message_order],
      );
      const relatedMemoryId = latestPresence.rows[0]?.related_memory_id;
      if (relatedMemoryId) {
        const loop = await client.query<{ normalized_key: string }>(
          `SELECT normalized_key FROM relationship_continuity_memories
           WHERE id = $1::uuid AND relationship_id = $2
             AND memory_type = 'OPEN_LOOP' AND status = 'active'`,
          [relatedMemoryId, relationshipId],
        );
        const resolutionSummary = loop.rows[0]
          ? openLoopResolutionSummary(loop.rows[0].normalized_key, question)
          : null;
        if (resolutionSummary) {
          await client.query(
            `UPDATE relationship_continuity_memories
             SET status = 'resolved',
                 metadata = jsonb_set(metadata, '{resolution}', $1::jsonb, true),
                 last_referenced_at = $2, updated_at = now()
             WHERE id = $3::uuid AND relationship_id = $4
               AND memory_type = 'OPEN_LOOP' AND status = 'active'`,
            [
              JSON.stringify({
                sourceMessageId: subscriber.rows[0].id,
                sourceType: "SUBSCRIBER_MESSAGE",
                resolvedAt: subscriber.rows[0].created_at.toISOString(),
                summary: resolutionSummary,
              }),
              subscriber.rows[0].created_at,
              relatedMemoryId,
              relationshipId,
            ],
          );
        }
      }
    await client.query("COMMIT");
     return {
       reply,
       replyParts: splitExpressionMessageUnits(reply),
       messages: [toLiveMessage(subscriber.rows[0]), toLiveMessage(twin.rows[0])],
     };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function persistCreatorRelationshipMessage(
  relationshipId: string,
  content: string,
  requestId: string,
  reviewStatus: "clear" | "canon_conflict",
): Promise<LiveMessage> {
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query<MessageRow>(
      `INSERT INTO conversation_messages
        (id, relationship_id, role, source, content, request_id)
       VALUES ($1, $2, 'creator', 'human', $3, $4::uuid)
       ON CONFLICT (relationship_id, request_id) DO NOTHING
       RETURNING id, role, source, content, created_at`,
      [randomUUID(), relationshipId, content, requestId],
    );
    let row = inserted.rows[0];
    if (!row) {
      const existing = await client.query<MessageRow>(
        `SELECT id, role, source, content, created_at, delivery_payload FROM conversation_messages
         WHERE relationship_id = $1 AND request_id = $2::uuid`,
        [relationshipId, requestId],
      );
      row = existing.rows[0];
      if (!row || row.role !== "creator" || row.source !== "human" || row.content !== content || parseRecordedVoiceDelivery(row.delivery_payload)) {
        throw new Error("Creator message request could not be recovered.");
      }
    } else {
      await client.query(
        `INSERT INTO relationship_memories
          (id, relationship_id, source_message_id, content, authority, review_status)
         VALUES ($1, $2, $3::uuid, $4, 'human_confirmed', $5)`,
        [randomUUID(), relationshipId, row.id, content, reviewStatus],
      );
      await recordHumanAppearanceEvent(client, relationshipId, row.id);
    }
    await client.query("COMMIT");
    return toLiveMessage(row);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}