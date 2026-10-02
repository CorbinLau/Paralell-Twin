import { getDb } from "./db";
import type { Pool } from "pg";
import type { SubscriptionProjection } from "./creatorPlatform";
import {
  decideProtectedMediaAccess,
  type ProtectedMediaAccessRecord,
  type ProtectedMediaActor,
} from "./protectedMedia";
import type { LiveMessage } from "./conversation";

export type SubscriberConversationMediaScope = {
  creatorId: string;
  subscriberId: string;
  relationshipId: string;
};

export type HistoricalMediaAccessRecord = ProtectedMediaAccessRecord & {
  mediaId: string;
};

type HistoricalMediaAccessRow = {
  id: string;
  creator_id: string;
  visibility: ProtectedMediaAccessRecord["visibility"];
  publication_state: string;
  deletion_requested_at: Date | string | null;
  creator_publication_status: string | null;
  specific_relationship_id: string | null;
};

const mediaIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function projectHistoricalMediaMessages(
  messages: LiveMessage[],
  records: HistoricalMediaAccessRecord[],
  actor: ProtectedMediaActor,
): LiveMessage[] {
  const recordsById = new Map(records.map((record) => [record.mediaId, record]));
  return messages.map((message) => {
    const delivery = message.delivery;
    const mediaId = delivery?.mediaId;
    if (!mediaId) return message;

    const record = recordsById.get(mediaId);
    if (record && decideProtectedMediaAccess(record, actor).allowed) return message;

    const redactedDelivery = { ...delivery };
    delete redactedDelivery.mediaId;
    return { ...message, delivery: redactedDelivery };
  });
}

export function projectHistoricalMediaExchange<T extends { messages: LiveMessage[] }>(
  exchange: T,
  records: HistoricalMediaAccessRecord[],
  actor: ProtectedMediaActor,
): T {
  return {
    ...exchange,
    messages: projectHistoricalMediaMessages(exchange.messages, records, actor),
  };
}

function subscriberActor(
  scope: SubscriberConversationMediaScope,
  subscriptions: SubscriptionProjection[],
): ProtectedMediaActor {
  return {
    creatorId: null,
    subscriberId: scope.subscriberId,
    relationshipId: scope.relationshipId,
    subscriptions,
  };
}

export async function reauthorizeHistoricalMediaMessages(
  messages: LiveMessage[],
  scope: SubscriberConversationMediaScope,
  db?: Pick<Pool, "query">,
): Promise<LiveMessage[]> {
  const mediaIds = [...new Set(messages.flatMap((message) =>
    message.delivery?.mediaId ? [message.delivery.mediaId] : [],
  ))];
  if (mediaIds.length === 0) return messages;

  const validMediaIds = mediaIds.filter((mediaId) => mediaIdPattern.test(mediaId));
  if (validMediaIds.length === 0) {
    return projectHistoricalMediaMessages(messages, [], subscriberActor(scope, []));
  }

  const source = db ?? getDb();
  const [mediaResult, subscriptionResult] = await Promise.all([
    source.query<HistoricalMediaAccessRow>(
      `SELECT pm.id, pm.creator_id, ci.visibility, ci.publication_state,
              ci.deletion_requested_at, ci.specific_relationship_id,
              cp.publication_status AS creator_publication_status
       FROM creator_protected_media pm
       JOIN creator_content_items ci
         ON ci.id = pm.content_item_id AND ci.creator_id = pm.creator_id
       LEFT JOIN creator_profiles cp ON cp.creator_id = pm.creator_id
       WHERE pm.id = ANY($1::uuid[]) AND pm.creator_id = $2`,
      [validMediaIds, scope.creatorId],
    ),
    source.query<SubscriptionProjection>(
      `SELECT creator_id AS "creatorId", subscriber_id AS "subscriberId", status
       FROM relationship_subscriptions
       WHERE creator_id = $1 AND subscriber_id = $2`,
      [scope.creatorId, scope.subscriberId],
    ),
  ]);

  const records = mediaResult.rows.map((row) => ({
    mediaId: row.id,
    creatorId: row.creator_id,
    visibility: row.visibility,
    publicationState: row.publication_state,
    deletionRequestedAt: row.deletion_requested_at,
    creatorPublicationStatus: row.creator_publication_status,
    specificRelationshipId: row.specific_relationship_id,
  }));
  return projectHistoricalMediaMessages(
    messages,
    records,
    subscriberActor(scope, subscriptionResult.rows),
  );
}

export async function reauthorizeHistoricalMediaExchange<T extends { messages: LiveMessage[] }>(
  exchange: T,
  scope: SubscriberConversationMediaScope,
  db?: Pick<Pool, "query">,
): Promise<T> {
  const messages = await reauthorizeHistoricalMediaMessages(exchange.messages, scope, db);
  return { ...exchange, messages };
}