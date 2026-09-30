import type { Pool } from "pg";
import { getDb } from "./db";

export type SubscriberMediaReaction = "LIKE";

type ReactionQueryable = Pick<Pool, "query">;

export type SubscriberMediaReactionWrite = {
  relationshipId: string;
  creatorId: string;
  deliveryMessageId: string;
};

export type SubscriberMediaReactionWriteResult = {
  mediaId: string;
  reaction: SubscriberMediaReaction;
};

export type SubscriberMediaReactionRemoveResult = {
  mediaId: string;
  wasLiked: boolean;
};

const eligibleDeliverySql = `
  SELECT r.id AS relationship_id, pm.id AS media_id, cm.id AS delivery_message_id
  FROM conversation_messages cm
  JOIN relationships r ON r.id = cm.relationship_id
  JOIN creator_protected_media pm
    ON pm.id::text = cm.delivery_payload->>'mediaId'
   AND pm.creator_id = r.creator_id
  JOIN creator_content_items ci
    ON ci.id = pm.content_item_id
   AND ci.creator_id = pm.creator_id
  WHERE cm.id = $1::uuid
    AND cm.relationship_id = $2
    AND r.creator_id = $3
    AND cm.role = 'creator'
    AND cm.source = 'twin'
    AND cm.delivery_payload->>'creatorPreview' IS DISTINCT FROM 'true'
    AND cm.delivery_payload->>'fixture' IS DISTINCT FROM 'true'
    AND (
      (
        cm.delivery_payload->>'modality' = 'PHOTO'
        AND pm.media_type = 'PHOTO'
        AND ci.media_type = 'PHOTO'
      )
      OR
      (
        cm.delivery_payload->>'modality' = 'SHORT_VIDEO'
        AND pm.media_type = 'VIDEO'
        AND ci.media_type = 'VIDEO'
      )
    )
`;

export async function listSubscriberMediaLikes(
  relationshipId: string,
  db: ReactionQueryable = getDb(),
): Promise<string[]> {
  const result = await db.query<{ media_id: string }>(
    `SELECT media_id::text AS media_id
     FROM subscriber_media_reactions
     WHERE relationship_id = $1 AND reaction = 'LIKE'`,
    [relationshipId],
  );
  return result.rows.map((row) => row.media_id);
}

export async function setSubscriberMediaLike(
  input: SubscriberMediaReactionWrite,
  db: ReactionQueryable = getDb(),
): Promise<SubscriberMediaReactionWriteResult | null> {
  const result = await db.query<SubscriberMediaReactionWriteResult>(
    `WITH eligible_delivery AS (${eligibleDeliverySql}),
     saved_reaction AS (
       INSERT INTO subscriber_media_reactions
         (relationship_id, media_id, delivery_message_id, reaction)
       SELECT relationship_id, media_id, delivery_message_id, 'LIKE'
       FROM eligible_delivery
       ON CONFLICT (relationship_id, media_id)
       DO UPDATE SET
         delivery_message_id = EXCLUDED.delivery_message_id,
         reaction = 'LIKE',
         updated_at = now()
       RETURNING media_id, reaction
     )
     SELECT media_id::text AS "mediaId", reaction
     FROM saved_reaction`,
    [input.deliveryMessageId, input.relationshipId, input.creatorId],
  );
  return result.rows[0] ?? null;
}

export async function removeSubscriberMediaLike(
  input: SubscriberMediaReactionWrite,
  db: ReactionQueryable = getDb(),
): Promise<SubscriberMediaReactionRemoveResult | null> {
  const result = await db.query<{
    media_id: string;
    was_liked: boolean;
  }>(
    `WITH eligible_delivery AS (${eligibleDeliverySql}),
     removed_reaction AS (
       DELETE FROM subscriber_media_reactions reaction
       USING eligible_delivery
       WHERE reaction.relationship_id = eligible_delivery.relationship_id
         AND reaction.media_id = eligible_delivery.media_id
       RETURNING reaction.media_id
     )
     SELECT eligible_delivery.media_id::text AS media_id,
            EXISTS (SELECT 1 FROM removed_reaction) AS was_liked
     FROM eligible_delivery`,
    [input.deliveryMessageId, input.relationshipId, input.creatorId],
  );
  const row = result.rows[0];
  return row ? { mediaId: row.media_id, wasLiked: row.was_liked } : null;
}