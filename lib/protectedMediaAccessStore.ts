import type { Pool } from "pg";
import { getDb } from "./db";
import type { ProtectedMediaActor } from "./protectedMedia";

type AccessQueryable = Pick<Pool, "query">;

export type ProtectedMediaRow = {
  id: string;
  creator_id: string;
  content_item_id: string;
  storage_object_key: string;
  mime_type: string;
  size_bytes: number;
  visibility: "PUBLIC" | "SUBSCRIBER" | "APP_ELIGIBLE" | "SPECIFIC_RELATIONSHIP" | "CREATOR_ONLY";
  publication_state: string;
  deletion_requested_at: Date | null;
  specific_relationship_id: string | null;
  creator_publication_status: string | null;
};

// Query injection selects a connection, never an identity or an authorization override.
// The HTTP caller still obtains the user ID from the existing authentication layer.
export async function getProtectedMediaRecord(mediaId: string, db: AccessQueryable = getDb()) {
  const result = await db.query<ProtectedMediaRow>(
    `SELECT pm.id, pm.creator_id, pm.content_item_id, pm.storage_object_key,
            pm.mime_type, pm.size_bytes, ci.visibility, ci.publication_state,
            ci.deletion_requested_at, ci.specific_relationship_id,
            cp.publication_status AS creator_publication_status
     FROM creator_protected_media pm
     JOIN creator_content_items ci
       ON ci.id = pm.content_item_id AND ci.creator_id = pm.creator_id
     JOIN creators c ON c.id = pm.creator_id
     LEFT JOIN creator_profiles cp ON cp.creator_id = c.id
     WHERE pm.id = $1`,
    [mediaId],
  );
  return result.rows[0] ?? null;
}

export async function getProtectedMediaActor(
  userId: string | null,
  creatorId: string,
  db: AccessQueryable = getDb(),
): Promise<ProtectedMediaActor> {
  let actor: ProtectedMediaActor = {
    creatorId: null, subscriberId: null, relationshipId: null, subscriptions: [],
  };
  if (!userId) return actor;
  const result = await db.query<{ creator_id: string | null; subscriber_id: string | null }>(
    "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
    [userId],
  );
  const link = result.rows[0];
  if (link?.creator_id || link?.subscriber_id) {
    actor = { ...actor, creatorId: link.creator_id, subscriberId: link.subscriber_id };
  }
  if (actor.subscriberId) {
    const [subscriptionResult, relationshipResult] = await Promise.all([
      db.query<{ creator_id: string; subscriber_id: string; status: string }>(
        `SELECT creator_id, subscriber_id, status FROM relationship_subscriptions
         WHERE creator_id = $1 AND subscriber_id = $2`,
        [creatorId, actor.subscriberId],
      ),
      db.query<{ id: string }>(
        "SELECT id FROM relationships WHERE creator_id = $1 AND subscriber_id = $2",
        [creatorId, actor.subscriberId],
      ),
    ]);
    actor = {
      ...actor,
      relationshipId: relationshipResult.rows[0]?.id ?? null,
      subscriptions: subscriptionResult.rows.map((subscription) => ({
        creatorId: subscription.creator_id,
        subscriberId: subscription.subscriber_id,
        status: subscription.status,
      })),
    };
  }
  return actor;
}