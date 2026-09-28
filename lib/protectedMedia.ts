import type { CreatorContentVisibility, CreatorTwinPermission, SubscriptionProjection } from "./creatorPlatform";

export const PROTECTED_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const imageExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const mediaIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type ProtectedImageValidation =
  | { ok: true; mimeType: keyof typeof imageExtensions; extension: string }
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
  const extension = imageExtensions[mimeType];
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

export function isProtectedMediaContentTypeCompatible(
  mediaType: string,
  protectedMediaId: string | null,
): boolean {
  return protectedMediaId === null || mediaType === "PHOTO";
}

export type ProtectedMediaAccessRecord = {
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
  if (actor.creatorId === record.creatorId) return { allowed: true, reasonCode: "creator_owner" };
  if (record.deletionRequestedAt !== null) return { allowed: false, reasonCode: "deletion_requested" };
  if (record.publicationState !== "PUBLISHED" || record.creatorPublicationStatus !== "PUBLISHED") {
    return { allowed: false, reasonCode: "unpublished" };
  }
  if (record.visibility === "PUBLIC") return { allowed: true, reasonCode: "public" };
  if (record.visibility === "SUBSCRIBER") {
    const entitled = actor.subscriberId !== null && actor.subscriptions.some((subscription) =>
      subscription.subscriberId === actor.subscriberId &&
      subscription.creatorId === record.creatorId &&
      subscription.status === "ACTIVE",
    );
    return entitled
      ? { allowed: true, reasonCode: "active_subscription" }
      : { allowed: false, reasonCode: "subscription_required" };
  }
  if (record.visibility === "SPECIFIC_RELATIONSHIP") {
    const matches = actor.subscriberId !== null &&
      actor.relationshipId !== null &&
      actor.relationshipId === record.specificRelationshipId;
    return matches
      ? { allowed: true, reasonCode: "matching_relationship" }
      : { allowed: false, reasonCode: "relationship_mismatch" };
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
