import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getDb } from "./db";
import { hasCanonConflict } from "./humanMemory";
import { getActiveCreatorCanon } from "./creatorCanon";
import { recordHumanAppearanceEvent } from "./relationshipEvents";
import {
  acquireChatTurn,
  releaseChatTurn,
  runSerializedChatTurn,
} from "./chatBudget";

export type PendingHumanReply = {
  id: string;
  subscriberName: string;
  message: string;
  createdAt: string;
  status: "pending" | "drafted" | "resolved";
  draftReply: string | null;
  draftUpdatedAt: string | null;
};

const creatorId = "creator-emma";
const subscriberId = "subscriber-alex";
const relationshipId = "relationship-emma-alex";
export const prototypeRelationshipId = relationshipId;

// Safe to call after a restart or from either route. No pending questions are seeded.
export async function ensurePrototypeRelationship() {
  const db = getDb();
  await db.query(
    `INSERT INTO creators (id, display_name, slug) VALUES ($1, $2, 'emma')
     ON CONFLICT (id) DO UPDATE SET slug = COALESCE(creators.slug, EXCLUDED.slug)`,
    [creatorId, "Emma"],
  );
  await db.query(
    "INSERT INTO subscribers (id, display_name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
    [subscriberId, "Alex"],
  );
  await db.query(
    `INSERT INTO relationships (id, creator_id, subscriber_id, stage)
     VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
    [relationshipId, creatorId, subscriberId, "Familiar"],
  );
}

export async function createPendingHumanReply(relationshipId: string, message: string, client?: PoolClient) {
  const result = await (client ?? getDb()).query<{ id: string }>(
    `INSERT INTO pending_human_replies (id, relationship_id, original_question)
     VALUES ($1, $2, $3)
     ON CONFLICT (relationship_id, original_question)
       WHERE status IN ('pending', 'drafted')
     DO UPDATE SET original_question = EXCLUDED.original_question
     RETURNING id`,
    [randomUUID(), relationshipId, message],
  );
  return result.rows[0].id;
}

type PendingRow = {
  id: string;
  subscriber_name: string;
  original_question: string;
  created_at: Date;
  status: PendingHumanReply["status"];
  draft_reply: string | null;
  draft_updated_at: Date | null;
};

export async function getPendingHumanReplies(creatorId: string): Promise<PendingHumanReply[]> {
  const result = await getDb().query<PendingRow>(
    `SELECT p.id, s.display_name AS subscriber_name, p.original_question,
            p.created_at, p.status, p.draft_reply, p.draft_updated_at
     FROM pending_human_replies p
     JOIN relationships r ON r.id = p.relationship_id
     JOIN subscribers s ON s.id = r.subscriber_id
      WHERE r.creator_id = $1 AND p.status IN ('pending', 'drafted')
     ORDER BY p.created_at DESC`,
    [creatorId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    subscriberName: row.subscriber_name,
    message: row.original_question,
    createdAt: row.created_at.toISOString(),
    status: row.status,
    draftReply: row.draft_reply,
    draftUpdatedAt: row.draft_updated_at?.toISOString() ?? null,
  }));
}

export async function savePendingHumanReplyDraft(creatorId: string, id: string, draftReply: string) {
  const result = await getDb().query<{
    id: string;
    status: PendingHumanReply["status"];
    draft_reply: string;
    draft_updated_at: Date;
  }>(
    `UPDATE pending_human_replies
     SET draft_reply = $1, draft_updated_at = now(), status = 'drafted'
      WHERE id = $2::uuid AND relationship_id IN
        (SELECT id FROM relationships WHERE creator_id = $3)
        AND status IN ('pending', 'drafted')
     RETURNING id, status, draft_reply, draft_updated_at`,
    [draftReply, id, creatorId],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    draftReply: row.draft_reply,
    draftUpdatedAt: row.draft_updated_at.toISOString(),
  };
}

export async function getRecentResolvedReplies(creatorId: string) {
  const result = await getDb().query<{
    id: string; original_question: string; content: string; resolved_at: Date; review_status: string;
  }>(
    `SELECT p.id, p.original_question, m.content, p.resolved_at, rm.review_status
     FROM pending_human_replies p
      JOIN relationships r ON r.id = p.relationship_id
      JOIN conversation_messages m ON m.pending_reply_id = p.id
     JOIN relationship_memories rm ON rm.source_message_id = m.id
      WHERE r.creator_id = $1 AND p.status = 'resolved'
     ORDER BY p.resolved_at DESC LIMIT 5`,
    [creatorId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    message: row.original_question,
    humanReply: row.content,
    resolvedAt: row.resolved_at.toISOString(),
    needsReview: row.review_status === "canon_conflict",
  }));
}

// Resolve ownership before waiting, then take the same relationship turn lock as
// Subscriber/Twin chat. The pending row is locked only after the relationship
// lock so Twin persistence and Human Send cannot deadlock in opposite order.
export async function sendPendingHumanReply(creatorId: string, id: string, reply: string) {
  const target = await getDb().query<{ relationship_id: string }>(
    `SELECT p.relationship_id FROM pending_human_replies p
      JOIN relationships r ON r.id = p.relationship_id
      WHERE p.id = $1::uuid AND r.creator_id = $2
        AND p.status IN ('pending', 'drafted')`,
    [id, creatorId],
  );
  const relationshipId = target.rows[0]?.relationship_id;
  if (!relationshipId) return null;

  const creatorCanon = await getActiveCreatorCanon(creatorId);
  const serialized = await runSerializedChatTurn(
    relationshipId,
    "wait",
    { acquire: acquireChatTurn, release: releaseChatTurn },
    async (client) => {
      try {
        await client.query("BEGIN");
        const pending = await client.query<{ status: string }>(
          `SELECT p.status FROM pending_human_replies p
            JOIN relationships r ON r.id = p.relationship_id
            WHERE p.id = $1::uuid AND r.creator_id = $2 AND p.relationship_id = $3
            FOR UPDATE OF p`,
          [id, creatorId, relationshipId],
        );
        if (!pending.rows[0] || pending.rows[0].status === "resolved") {
          await client.query("ROLLBACK");
          return null;
        }
        const messageId = randomUUID();
        const conflict = hasCanonConflict(reply, creatorCanon);
        await client.query(
          `INSERT INTO conversation_messages (id, relationship_id, role, source, content, pending_reply_id)
           VALUES ($1, $2, 'creator', 'human', $3, $4::uuid)`,
          [messageId, relationshipId, reply, id],
        );
        await client.query(
          `INSERT INTO relationship_memories (id, relationship_id, source_message_id, content, authority, review_status)
           VALUES ($1, $2, $3::uuid, $4, 'human_confirmed', $5)`,
          [randomUUID(), relationshipId, messageId, reply, conflict ? "canon_conflict" : "clear"],
        );
        await recordHumanAppearanceEvent(client, relationshipId, messageId);
        const updated = await client.query<{ resolved_at: Date }>(
          `UPDATE pending_human_replies
           SET status = 'resolved', resolved_at = now(), draft_reply = $1, draft_updated_at = now()
           WHERE id = $2::uuid RETURNING resolved_at`,
          [reply, id],
        );
        await client.query("COMMIT");
        return {
          id,
          status: "resolved" as const,
          resolvedAt: updated.rows[0].resolved_at.toISOString(),
          needsReview: conflict,
        };
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    },
  );
  if (!serialized.acquired) {
    throw new Error("Waiting relationship turn lock was not acquired.");
  }
  return serialized.value;
}
