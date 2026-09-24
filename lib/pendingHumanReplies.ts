import { randomUUID } from "node:crypto";
import { getDb } from "./db";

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

// Safe to call after a restart or from either route. No pending questions are seeded.
export async function ensurePrototypeRelationship() {
  const db = getDb();
  await db.query(
    "INSERT INTO creators (id, display_name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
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

export async function createPendingHumanReply(message: string) {
  await ensurePrototypeRelationship();
  const result = await getDb().query<{ id: string }>(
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

export async function getPendingHumanReplies(): Promise<PendingHumanReply[]> {
  await ensurePrototypeRelationship();
  const result = await getDb().query<PendingRow>(
    `SELECT p.id, s.display_name AS subscriber_name, p.original_question,
            p.created_at, p.status, p.draft_reply, p.draft_updated_at
     FROM pending_human_replies p
     JOIN relationships r ON r.id = p.relationship_id
     JOIN subscribers s ON s.id = r.subscriber_id
     WHERE r.id = $1 AND p.status IN ('pending', 'drafted')
     ORDER BY p.created_at DESC`,
    [relationshipId],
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

export async function savePendingHumanReplyDraft(id: string, draftReply: string) {
  const result = await getDb().query<{
    id: string;
    status: PendingHumanReply["status"];
    draft_reply: string;
    draft_updated_at: Date;
  }>(
    `UPDATE pending_human_replies
     SET draft_reply = $1, draft_updated_at = now(), status = 'drafted'
     WHERE id = $2::uuid AND status IN ('pending', 'drafted')
     RETURNING id, status, draft_reply, draft_updated_at`,
    [draftReply, id],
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