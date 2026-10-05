import { validateProtectedAudio } from "./protectedAudio";
import type { CreatorContentVisibility, CreatorTwinPermission, SubscriptionProjection } from "./creatorPlatform";

export const PROTECTED_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const PROTECTED_MEDIA_MAX_BYTES = PROTECTED_IMAGE_MAX_BYTES;

const protectedMediaTypes = {
  "image/jpeg": { extension: "jpg", mediaType: "PHOTO" },
  "image/png": { extension: "png", mediaType: "PHOTO" },
  "image/webp": { extension: "webp", mediaType: "PHOTO" },
  "video/mp4": { extension: "mp4", mediaType: "VIDEO" },
  "video/webm": { extension: "webm", mediaType: "VIDEO" },
  "audio/wav": { extension: "wav", mediaType: "RECORDED_VOICE" },
} as const;

const imageExtensions: Record<string, string> = {
  "image/jpeg": protectedMediaTypes["image/jpeg"].extension,
  "image/png": protectedMediaTypes["image/png"].extension,
  "image/webp": protectedMediaTypes["image/webp"].extension,
};

const mediaIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ProtectedImageValidation =
  | { ok: true; mimeType: keyof typeof imageExtensions; extension: string }
  | { ok: false; reason: "unsupported_mime_type" | "invalid_signature" | "invalid_size" };

export type ProtectedMediaValidation =
  | {
    ok: true;
    mimeType: keyof typeof protectedMediaTypes;
    extension: string;
    mediaType: "PHOTO" | "VIDEO" | "RECORDED_VOICE";
  }
  | { ok: false; reason: "unsupported_mime_type" | "invalid_signature" | "invalid_size" };

export function detectProtectedImageMime(bytes: Uint8Array): string | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  ) return "image/webp";
  return null;
}

export function validateProtectedImage(
  declaredMimeType: string,
  size: number,
  bytes: Uint8Array,
): ProtectedImageValidation {
  if (!Object.hasOwn(imageExtensions, declaredMimeType)) {
    return { ok: false, reason: "unsupported_mime_type" };
  }
  if (!Number.isInteger(size) || size < 1 || size > PROTECTED_IMAGE_MAX_BYTES || bytes.byteLength !== size) {
    return { ok: false, reason: "invalid_size" };
  }
  if (detectProtectedImageMime(bytes) !== declaredMimeType) {
    return { ok: false, reason: "invalid_signature" };
  }
  return {
    ok: true,
    mimeType: declaredMimeType as keyof typeof imageExtensions,
    extension: imageExtensions[declaredMimeType],
  };
}

export function detectProtectedMediaMime(bytes: Uint8Array): string | null {
  if (validateProtectedAudio("audio/wav", bytes.byteLength, bytes).ok) return "audio/wav";
  const imageMime = detectProtectedImageMime(bytes);
  if (imageMime) return imageMime;
  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(4, 8)) === "ftyp"
  ) return "video/mp4";
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3
  ) return "video/webm";
  return null;
}

export function validateProtectedMedia(
  declaredMimeType: string,
  size: number,
  bytes: Uint8Array,
): ProtectedMediaValidation {
  const definition = protectedMediaTypes[declaredMimeType as keyof typeof protectedMediaTypes];
  if (!definition) return { ok: false, reason: "unsupported_mime_type" };
  if (!Number.isInteger(size) || size < 1 || size > PROTECTED_MEDIA_MAX_BYTES || bytes.byteLength !== size) {
    return { ok: false, reason: "invalid_size" };
  }
  if (detectProtectedMediaMime(bytes) !== declaredMimeType) {
    return { ok: false, reason: "invalid_signature" };
  }
  return {
    ok: true,
    mimeType: declaredMimeType as keyof typeof protectedMediaTypes,
    extension: definition.extension,
    mediaType: definition.mediaType,
  };
}

export function sanitizeOriginalFilename(filename: string, extension: string): string {
  const leaf = filename
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    ?.replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();
  const stem = leaf?.replace(/\.[^.]*$/, "").replace(/\.+$/g, "").slice(0, 240);
  return `${stem || "creator-upload"}.${extension}`;
}

export function protectedMediaObjectKey(mediaId: string, mimeType: string): string {
  const extension = protectedMediaTypes[mimeType as keyof typeof protectedMediaTypes]?.extension;
  if (!mediaIdPattern.test(mediaId) || !extension) throw new Error("Invalid protected media identifier.");
  return `protected-creator-content/${mediaId}.${extension}`;
}

export function protectedMediaReference(mediaId: string): string {
  if (!mediaIdPattern.test(mediaId)) throw new Error("Invalid protected media identifier.");
  return `/api/media/${mediaId}`;
}

export function protectedMediaNotFoundPayload() {
  return { error: "Media not found." };
}

export function protectedMediaIdFromReference(reference: string): string | null {
  const match = /^\/api\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(reference);
  return match?.[1] ?? null;
}

export type ProtectedMediaHeroAccessRecord = ProtectedMediaAccessRecord & {
  id: string;
};

export const protectedMediaHeroAccessQuery = `
  SELECT pm.id::text AS id, pm.creator_id AS "creatorId", ci.visibility,
         ci.publication_state AS "publicationState",
         ci.deletion_requested_at AS "deletionRequestedAt",
         cp.publication_status AS "creatorPublicationStatus",
         ci.specific_relationship_id AS "specificRelationshipId"
  FROM creator_protected_media pm
  JOIN creator_content_items ci
    ON ci.id = pm.content_item_id AND ci.creator_id = pm.creator_id
  LEFT JOIN creator_profiles cp ON cp.creator_id = pm.creator_id
  WHERE lower(pm.id::text) = ANY($1::text[])
`;

export function isPublicProtectedMediaHero(
  reference: string,
  creatorId: string,
  record: ProtectedMediaHeroAccessRecord,
): boolean {
  const mediaId = protectedMediaIdFromReference(reference);
  if (
    !mediaId ||
    mediaId.toLowerCase() !== record.id.toLowerCase() ||
    record.creatorId !== creatorId
  ) return false;
  return decideProtectedMediaAccess(record, {
    creatorId: null,
    subscriberId: null,
    relationshipId: null,
    subscriptions: [],
  }).allowed;
}

export function projectPublicHeroMediaReference(
  reference: unknown,
  creatorId: string,
  record: ProtectedMediaHeroAccessRecord | null,
): string | null {
  if (typeof reference !== "string") return null;
  if (!protectedMediaIdFromReference(reference)) return reference;
  return record && isPublicProtectedMediaHero(reference, creatorId, record)
    ? reference
    : null;
}

export function isProtectedMediaContentTypeCompatible(
  mediaType: string,
  protectedMediaId: string | null,
  protectedMediaType: string | null = "PHOTO",
): boolean {
  return protectedMediaId === null || mediaType === protectedMediaType;
}

export type ProtectedMediaAccessRecord = {
  mediaType?: string;
  twinPermission?: string;
  routingStatus?: string;
  voiceDeliveryAvailable?: boolean;
  creatorId: string;
  visibility: CreatorContentVisibility;
  publicationState: string;
  deletionRequestedAt: Date | string | null;
  creatorPublicationStatus: string | null;
  specificRelationshipId: string | null;
};

export type ProtectedMediaActor = {
  creatorId: string | null;
  subscriberId: string | null;
  relationshipId: string | null;
  subscriptions: SubscriptionProjection[];
};

export type ProtectedMediaDecision = {
  allowed: boolean;
  reasonCode:
    | "creator_owner"
    | "deletion_requested"
    | "unpublished"
    | "public"
    | "active_subscription"
    | "subscription_required"
    | "matching_relationship"
    | "relationship_mismatch"
    | "creator_only"
    | "unsupported_audience";
};

export function decideProtectedMediaAccess(
  record: ProtectedMediaAccessRecord,
  actor: ProtectedMediaActor,
): ProtectedMediaDecision {
  if (record.mediaType === "RECORDED_VOICE" && (record.visibility !== "SPECIFIC_RELATIONSHIP" ||
      !record.specificRelationshipId || record.twinPermission !== "HUMAN_ONLY" ||
      record.routingStatus !== "INACTIVE" || record.voiceDeliveryAvailable !== true)) {
    return { allowed: false, reasonCode: "unsupported_audience" };
  }
  if (actor.creatorId === record.creatorId) return { allowed: true, reasonCode: "creator_owner" };
  if (record.deletionRequestedAt !== null) return { allowed: false, reasonCode: "deletion_requested" };
  if (record.publicationState !== "PUBLISHED" || record.creatorPublicationStatus !== "PUBLISHED") {
    return { allowed: false, reasonCode: "unpublished" };
  }
  if (record.visibility === "PUBLIC") return { allowed: true, reasonCode: "public" };
  const hasActiveSubscription = actor.subscriberId !== null && actor.subscriptions.some((subscription) =>
    subscription.subscriberId === actor.subscriberId &&
    subscription.creatorId === record.creatorId &&
    subscription.status === "ACTIVE",
  );
  if (record.visibility === "SUBSCRIBER") {
    return hasActiveSubscription
      ? { allowed: true, reasonCode: "active_subscription" }
      : { allowed: false, reasonCode: "subscription_required" };
  }
  if (record.visibility === "SPECIFIC_RELATIONSHIP") {
    const matches = actor.subscriberId !== null &&
      actor.relationshipId !== null &&
      actor.relationshipId === record.specificRelationshipId;
    if (!matches) return { allowed: false, reasonCode: "relationship_mismatch" };
    return hasActiveSubscription
      ? { allowed: true, reasonCode: "matching_relationship" }
      : { allowed: false, reasonCode: "subscription_required" };
  }
  if (record.visibility === "CREATOR_ONLY") return { allowed: false, reasonCode: "creator_only" };
  return { allowed: false, reasonCode: "unsupported_audience" };
}

export function canTwinUseProtectedMedia(
  record: ProtectedMediaAccessRecord & { twinPermission: CreatorTwinPermission },
  actor: ProtectedMediaActor,
): boolean {
  return record.deletionRequestedAt === null &&
    record.twinPermission === "TWIN_ALLOWED" &&
    decideProtectedMediaAccess(record, actor).allowed;
}

export type ProtectedMediaContentProjection = {
  id: string;
  mediaType: string;
  caption: string;
  teaser: string;
  visibility: CreatorContentVisibility;
  protectedMediaId: string | null;
  legacyMediaReference: string;
};

export type ProjectedProtectedMediaContent = {
  id: string;
  mediaType: string;
  caption: string;
  teaser: string;
  visibility: CreatorContentVisibility;
} & (
  | { locked: true; mediaReference?: never }
  | { locked: false; mediaReference: string }
);

export function projectProtectedMediaContent(
  content: ProtectedMediaContentProjection,
  allowed: boolean,
): ProjectedProtectedMediaContent {
  const result = {
    id: content.id,
    mediaType: content.mediaType,
    caption: content.caption,
    teaser: content.teaser,
    visibility: content.visibility,
  };
  if (!allowed) return { ...result, locked: true };
  return {
    ...result,
    locked: false,
    mediaReference: content.protectedMediaId
      ? protectedMediaReference(content.protectedMediaId)
      : content.legacyMediaReference,
  };
}
