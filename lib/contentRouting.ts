import type { Pool } from "pg";
import { getDb } from "./db";
import {
  decideProtectedMediaAccess,
  protectedMediaReference,
  type ProtectedMediaActor,
  type ProtectedMediaDecision,
} from "./protectedMedia";
import type {
  CreatorContentVisibility,
  CreatorTwinPermission,
  SubscriptionProjection,
} from "./creatorPlatform";
import type { CreatorMediaAccessMode, CreatorMediaRoutingStatus } from "./creatorMediaLibrary";

export type ContentRoutingMediaType = "PHOTO" | "VIDEO";

export type ContentRoutingRequest = {
  creatorId: string;
  relationshipId: string;
  subscriberId: string;
  requestedTheme: string;
  requestedMediaType: ContentRoutingMediaType;
};

export type ContentRoutingCandidate = {
  id: string;
  creatorId: string;
  mediaType: ContentRoutingMediaType;
  theme: string;
  accessMode: CreatorMediaAccessMode;
  ppvPriceCents: number | null;
  routingStatus: CreatorMediaRoutingStatus;
  deletionRequestedAt: Date | string | null;
  protectedMediaId: string | null;
  previouslyDelivered: boolean;
  caption: string;
  teaser: string;
  visibility: CreatorContentVisibility;
  twinPermission: CreatorTwinPermission;
  publicationState: string;
  specificRelationshipId: string | null;
  creatorPublicationStatus: string | null;
  sortOrder: number;
  createdAt: Date | string;
};

type RoutedMediaPresentationBase = {
  mediaType: ContentRoutingMediaType;
  theme: string;
  caption: string;
  teaser: string;
  accessMode: CreatorMediaAccessMode;
  ppvPriceCents: number | null;
};

export type RoutedMediaPresentation = RoutedMediaPresentationBase & (
  | { locked: true; mediaReference?: never }
  | { locked: false; mediaReference: string }
);

export type ContentRoutingResult =
  | {
    status: "MATCH";
    requestedTheme: string;
    requestedMediaType: ContentRoutingMediaType;
    match: RoutedMediaPresentation;
  }
  | {
    status: "NO_MATCH";
    requestedTheme: string;
    requestedMediaType: ContentRoutingMediaType;
    reason: "NO_ELIGIBLE_MEDIA";
  };

type ContentRoutingQueryable = Pick<Pool, "query">;

type ContentRoutingRow = {
  id: string;
  creator_id: string;
  media_type: ContentRoutingMediaType;
  theme: string;
  access_mode: CreatorMediaAccessMode;
  ppv_price_cents: number | null;
  routing_status: CreatorMediaRoutingStatus;
  deletion_requested_at: Date | null;
  protected_media_id: string | null;
  caption: string;
  teaser: string;
  visibility: CreatorContentVisibility;
  twin_permission: CreatorTwinPermission;
  publication_state: string;
  specific_relationship_id: string | null;
  creator_publication_status: string | null;
  sort_order: number;
  created_at: Date;
};

export function normalizeContentTheme(theme: string): string {
  return theme.trim().toLocaleLowerCase("en-US");
}

function createdAtValue(value: Date | string): number {
  const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
}

export function selectCreatorMediaCandidate(
  candidates: readonly ContentRoutingCandidate[],
  request: Pick<ContentRoutingRequest, "creatorId" | "requestedTheme" | "requestedMediaType">,
  canDeliver: (candidate: ContentRoutingCandidate) => boolean = () => true,
): ContentRoutingCandidate | null {
  const theme = normalizeContentTheme(request.requestedTheme);
  if (!theme) return null;

  const eligible = candidates.filter((candidate) =>
    candidate.creatorId === request.creatorId &&
    candidate.mediaType === request.requestedMediaType &&
    normalizeContentTheme(candidate.theme) === theme &&
    candidate.routingStatus === "READY_FOR_ROUTING" &&
    candidate.deletionRequestedAt === null &&
    candidate.protectedMediaId !== null &&
    candidate.twinPermission === "TWIN_ALLOWED" &&
    canDeliver(candidate),
  );
  eligible.sort((left, right) =>
    Number(left.previouslyDelivered) - Number(right.previouslyDelivered) ||
    left.sortOrder - right.sortOrder ||
    createdAtValue(left.createdAt) - createdAtValue(right.createdAt) ||
    left.id.localeCompare(right.id),
  );
  return eligible[0] ?? null;
}

function accessModeHasImplementedDelivery(accessMode: CreatorMediaAccessMode): boolean {
  return accessMode === "PUBLIC" || accessMode === "SUBSCRIBER";
}

export function projectRoutedMediaForSubscriber(
  candidate: ContentRoutingCandidate,
  actor: ProtectedMediaActor,
): RoutedMediaPresentation {
  const decision: ProtectedMediaDecision = decideProtectedMediaAccess({
    creatorId: candidate.creatorId,
    visibility: candidate.visibility,
    publicationState: candidate.publicationState,
    deletionRequestedAt: candidate.deletionRequestedAt,
    creatorPublicationStatus: candidate.creatorPublicationStatus,
    specificRelationshipId: candidate.specificRelationshipId,
  }, actor);
  const unlocked = accessModeHasImplementedDelivery(candidate.accessMode) && decision.allowed;
  const common = {
    mediaType: candidate.mediaType,
    theme: candidate.theme,
    caption: candidate.caption,
    teaser: candidate.teaser,
    accessMode: candidate.accessMode,
    ppvPriceCents: candidate.ppvPriceCents,
    locked: !unlocked,
  };
  return unlocked && candidate.protectedMediaId
    ? { ...common, locked: false, mediaReference: protectedMediaReference(candidate.protectedMediaId) }
    : { ...common, locked: true };
}

function toCandidate(row: ContentRoutingRow): ContentRoutingCandidate {
  return {
    id: row.id,
    creatorId: row.creator_id,
    mediaType: row.media_type,
    theme: row.theme,
    accessMode: row.access_mode,
    ppvPriceCents: row.ppv_price_cents,
    routingStatus: row.routing_status,
    deletionRequestedAt: row.deletion_requested_at,
    protectedMediaId: row.protected_media_id,
    previouslyDelivered: false,
    caption: row.caption,
    teaser: row.teaser,
    visibility: row.visibility,
    twinPermission: row.twin_permission,
    publicationState: row.publication_state,
    specificRelationshipId: row.specific_relationship_id,
    creatorPublicationStatus: row.creator_publication_status,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

export async function routeCreatorMedia(
  request: ContentRoutingRequest,
  db: ContentRoutingQueryable = getDb(),
): Promise<ContentRoutingResult> {
  const requestedTheme = normalizeContentTheme(request.requestedTheme);
  const noMatch = (): ContentRoutingResult => ({
    status: "NO_MATCH",
    requestedTheme,
    requestedMediaType: request.requestedMediaType,
    reason: "NO_ELIGIBLE_MEDIA",
  });
  const inventory = await db.query<ContentRoutingRow>(
    `SELECT i.id, i.creator_id, i.media_type, i.theme, i.access_mode, i.ppv_price_cents,
            i.routing_status, i.deletion_requested_at, i.caption, i.teaser, i.visibility,
            i.twin_permission, i.publication_state, i.specific_relationship_id,
            i.sort_order, i.created_at, pm.id AS protected_media_id,
            cp.publication_status AS creator_publication_status
     FROM creator_content_items i
     JOIN relationships r ON r.id = $2 AND r.creator_id = i.creator_id
     JOIN creator_protected_media pm
       ON pm.content_item_id = i.id AND pm.creator_id = i.creator_id
     LEFT JOIN creator_profiles cp ON cp.creator_id = i.creator_id
     WHERE i.creator_id = $1
       AND i.routing_status = 'READY_FOR_ROUTING'
       AND i.deletion_requested_at IS NULL
       AND i.twin_permission = 'TWIN_ALLOWED'
       AND lower(trim(i.theme)) = $3
       AND i.media_type = $4
     ORDER BY i.sort_order ASC, i.created_at ASC, i.id ASC
     `,
    [request.creatorId, request.relationshipId, requestedTheme, request.requestedMediaType],
  );
  const candidates = inventory.rows.map(toCandidate);
  if (candidates.length === 0) return noMatch();

  const candidateMediaIds = candidates
    .map((candidate) => candidate.protectedMediaId)
    .filter((mediaId): mediaId is string => mediaId !== null);
  const [subscriptionResult, deliveredMediaResult] = await Promise.all([
    db.query<{
      creator_id: string;
      subscriber_id: string;
      status: string;
    }>(
      `SELECT creator_id, subscriber_id, status
       FROM relationship_subscriptions
       WHERE creator_id = $1 AND subscriber_id = $2`,
      [request.creatorId, request.subscriberId],
    ),
    db.query<{ media_id: string }>(
      `SELECT DISTINCT delivery_payload->>'mediaId' AS media_id
       FROM conversation_messages
       WHERE relationship_id = $1
         AND role = 'creator'
         AND source = 'twin'
         AND delivery_payload->>'mediaId' = ANY($2::text[])
         AND delivery_payload->>'modality' = $3
         AND delivery_payload->>'creatorPreview' IS DISTINCT FROM 'true'`,
      [
        request.relationshipId,
        candidateMediaIds,
        request.requestedMediaType === "VIDEO" ? "SHORT_VIDEO" : "PHOTO",
      ],
    ),
  ]);
  const deliveredMediaIds = new Set(deliveredMediaResult.rows.map((row) => row.media_id));
  for (const candidate of candidates) {
    candidate.previouslyDelivered = candidate.protectedMediaId !== null &&
      deliveredMediaIds.has(candidate.protectedMediaId);
  }
  const subscriptions: SubscriptionProjection[] = subscriptionResult.rows.map((subscription) => ({
    creatorId: subscription.creator_id,
    subscriberId: subscription.subscriber_id,
    status: subscription.status,
  }));
  const actor: ProtectedMediaActor = {
    creatorId: null,
    subscriberId: request.subscriberId,
    relationshipId: request.relationshipId,
    subscriptions,
  };
  const candidate = selectCreatorMediaCandidate(candidates, {
    creatorId: request.creatorId,
    requestedTheme,
    requestedMediaType: request.requestedMediaType,
  }, (item) => !projectRoutedMediaForSubscriber(item, actor).locked);
  if (!candidate) return noMatch();

  const match = projectRoutedMediaForSubscriber(candidate, actor);
  if (match.locked) return noMatch();
  return {
    status: "MATCH",
    requestedTheme,
    requestedMediaType: request.requestedMediaType,
    match,
  };
}
