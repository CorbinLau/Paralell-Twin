import type { Pool } from "pg";
import { getDb } from "./db";
import {
  decideProtectedMediaAccess,
  type ProtectedMediaAccessRecord,
} from "./protectedMedia";
import type { CreatorContentVisibility } from "./creatorPlatform";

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

type ReactionAccessRow = {
  relationship_id: string;
  creator_id: string;
  subscriber_id: string;
  media_id: string;
  delivery_message_id?: string;
  visibility: CreatorContentVisibility;
  publication_state: string;
  deletion_requested_at: Date | string | null;
  creator_publication_status: string | null;
  specific_relationship_id: string | null;
  subscription_status: string | null;
};

const accessJoinsSql = `
  JOIN creator_content_items ci
    ON ci.id = pm.content_item_id
   AND ci.creator_id = pm.creator_id
  LEFT JOIN creator_profiles cp ON cp.creator_id = pm.creator_id
  LEFT JOIN relationship_subscriptions rs
    ON rs.creator_id = r.creator_id
   AND rs.subscriber_id = r.subscriber_id
`;

const accessColumnsSql = `
  r.creator_id,
  r.subscriber_id,
  ci.visibility,
  ci.publication_state,
  ci.deletion_requested_at,
  cp.publication_status AS creator_publication_status,
  ci.specific_relationship_id,
  rs.status AS subscription_status
`;

function canCurrentlyAccess(row: ReactionAccessRow): boolean {
  const record: ProtectedMediaAccessRecord = {
    creatorId: row.creator_id,
    visibility: row.visibility,
    publicationState: row.publication_state,
    deletionRequestedAt: row.deletion_requested_at,
    creatorPublicationStatus: row.creator_publication_status,
    specificRelationshipId: row.specific_relationship_id,
  };
  return decideProtectedMediaAccess(record, {
    creatorId: null,
    subscriberId: row.subscriber_id,
    relationshipId: row.relationship_id,
    subscriptions: row.subscription_status === null
      ? []
      : [{
          creatorId: row.creator_id,
          subscriberId: row.subscriber_id,
          status: row.subscription_status,
        }],
  }).allowed;
}

const currentlyAccessibleSql = `
  publication_state = 'PUBLISHED'
  AND deletion_requested_at IS NULL
  AND creator_publication_status = 'PUBLISHED'
  AND (
    visibility = 'PUBLIC'
    OR (visibility = 'SUBSCRIBER' AND subscription_status = 'ACTIVE')
    OR (
      visibility = 'SPECIFIC_RELATIONSHIP'
      AND specific_relationship_id = relationship_id
      AND subscription_status = 'ACTIVE'
    )
  )
`;

const eligibleDeliverySql = `
  SELECT r.id AS relationship_id, pm.id AS media_id, cm.id AS delivery_message_id,
         ${accessColumnsSql}
  FROM conversation_messages cm
  JOIN relationships r ON r.id = cm.relationship_id
  JOIN creator_protected_media pm
    ON pm.id::text = cm.delivery_payload->>'mediaId'
   AND pm.creator_id = r.creator_id
  ${accessJoinsSql}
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
  const result = await db.query<ReactionAccessRow & { media_id: string }>(
    `SELECT reaction.relationship_id AS relationship_id,
            reaction.media_id::text AS media_id,
            ${accessColumnsSql}
     FROM subscriber_media_reactions reaction
     JOIN relationships r ON r.id = reaction.relationship_id
     JOIN creator_protected_media pm
       ON pm.id = reaction.media_id AND pm.creator_id = r.creator_id
     ${accessJoinsSql}
     WHERE reaction.relationship_id = $1 AND reaction.reaction = 'LIKE'`,
    [relationshipId],
  );
  return result.rows.filter(canCurrentlyAccess).map((row) => row.media_id);
}

export async function setSubscriberMediaLike(
  input: SubscriberMediaReactionWrite,
  db: ReactionQueryable = getDb(),
): Promise<SubscriberMediaReactionWriteResult | null> {
  const values = [input.deliveryMessageId, input.relationshipId, input.creatorId];
  const currentDelivery = await db.query<ReactionAccessRow>(
    `WITH eligible_delivery AS (${eligibleDeliverySql})
     SELECT * FROM eligible_delivery`,
    values,
  );
  if (!currentDelivery.rows[0] || !canCurrentlyAccess(currentDelivery.rows[0])) return null;

  const result = await db.query<SubscriberMediaReactionWriteResult>(
    `WITH eligible_delivery AS (${eligibleDeliverySql}),
     authorized_delivery AS (
       SELECT * FROM eligible_delivery WHERE ${currentlyAccessibleSql}
     ),
     saved_reaction AS (
       INSERT INTO subscriber_media_reactions
         (relationship_id, media_id, delivery_message_id, reaction)
       SELECT relationship_id, media_id, delivery_message_id, 'LIKE'
       FROM authorized_delivery
       ON CONFLICT (relationship_id, media_id)
       DO UPDATE SET
         delivery_message_id = EXCLUDED.delivery_message_id,
         reaction = 'LIKE',
         updated_at = now()
       RETURNING media_id, reaction
     )
     SELECT media_id::text AS "mediaId", reaction
     FROM saved_reaction`,
     values,
  );
  return result.rows[0] ?? null;
}

export async function removeSubscriberMediaLike(
  input: SubscriberMediaReactionWrite,
  db: ReactionQueryable = getDb(),
): Promise<SubscriberMediaReactionRemoveResult | null> {
  const values = [input.deliveryMessageId, input.relationshipId, input.creatorId];
  const currentDelivery = await db.query<ReactionAccessRow>(
    `WITH eligible_delivery AS (${eligibleDeliverySql})
     SELECT * FROM eligible_delivery`,
    values,
  );
  if (!currentDelivery.rows[0] || !canCurrentlyAccess(currentDelivery.rows[0])) return null;

  const result = await db.query<{
    media_id: string;
    was_liked: boolean;
  }>(
    `WITH eligible_delivery AS (${eligibleDeliverySql}),
     authorized_delivery AS (
       SELECT * FROM eligible_delivery WHERE ${currentlyAccessibleSql}
     ),
     removed_reaction AS (
       DELETE FROM subscriber_media_reactions reaction
       USING authorized_delivery
       WHERE reaction.relationship_id = authorized_delivery.relationship_id
         AND reaction.media_id = authorized_delivery.media_id
       RETURNING reaction.media_id
     )
     SELECT authorized_delivery.media_id::text AS media_id,
            EXISTS (SELECT 1 FROM removed_reaction) AS was_liked
     FROM authorized_delivery`,
    values,
  );
  const row = result.rows[0];
  return row ? { mediaId: row.media_id, wasLiked: row.was_liked } : null;
}