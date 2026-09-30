import { AccessError } from "./actor";

export type CreatorContentVisibility =
  | "PUBLIC"
  | "SUBSCRIBER"
  | "APP_ELIGIBLE"
  | "SPECIFIC_RELATIONSHIP"
  | "CREATOR_ONLY";

export type CreatorTwinPermission = "TWIN_ALLOWED" | "HUMAN_ONLY";

export function isDevelopmentMockCommercialWriteAllowed(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv === "development";
}

export type CreatorContentAccess = {
  visibility: CreatorContentVisibility;
  published: boolean;
  entitled: boolean;
  isSpecificRelationship: boolean;
  matchesSpecificRelationship: boolean;
};

export type SubscriptionProjection = {
  creatorId: string;
  subscriberId: string;
  status: string;
};

export type MockGiftRecord = {
  creatorId: string;
  subscriberId: string;
  relationshipId: string | null;
  giftType: string;
  amountCents: number;
  currency: "USD";
};

export function isPublishedCreator(publicationStatus: unknown): boolean {
  return publicationStatus === "PUBLISHED";
}

export function isConversationReady(
  publicationStatus: unknown,
  personas: readonly { active: boolean }[],
): boolean {
  return isPublishedCreator(publicationStatus) && personas.some((persona) => persona.active);
}

export function publicCreatorProfileUrl(
  creatorSlug: string,
  publicationStatus: unknown,
  campaignSlug?: string,
): string | null {
  if (!isPublishedCreator(publicationStatus)) return null;
  const profileUrl = `/c/${encodeURIComponent(creatorSlug)}`;
  return campaignSlug === undefined
    ? profileUrl
    : `${profileUrl}?campaign=${encodeURIComponent(campaignSlug)}`;
}

export function buildMockGiftRecord(
  creatorId: string,
  subscriberId: string,
  relationshipId: string | null,
  giftType: string,
  amountCents: number,
): MockGiftRecord {
  return {
    creatorId,
    subscriberId,
    relationshipId,
    giftType,
    amountCents,
    currency: "USD",
  };
}

export function hasActiveEntitlementFor(
  subscriptions: SubscriptionProjection[],
  subscriberId: string,
  creatorId: string,
): boolean {
  return subscriptions.some((subscription) =>
    subscription.subscriberId === subscriberId &&
    subscription.creatorId === creatorId &&
    subscription.status === "ACTIVE",
  );
}

export function canViewCreatorMediaReference(access: CreatorContentAccess): boolean {
  if (!access.published || access.visibility === "CREATOR_ONLY") return false;
  if (access.visibility === "PUBLIC") return true;
  if (access.visibility === "SUBSCRIBER") return access.entitled;
  if (access.visibility === "SPECIFIC_RELATIONSHIP") {
    return access.entitled && access.isSpecificRelationship && access.matchesSpecificRelationship;
  }
  // APP_ELIGIBLE is deliberately closed until JUME has an app eligibility model.
  return false;
}

export function canTwinUseCreatorContent(
  access: CreatorContentAccess & { twinPermission: CreatorTwinPermission },
): boolean {
  return access.twinPermission === "TWIN_ALLOWED" && canViewCreatorMediaReference(access);
}

export function assertCreatorOwnsResource(
  authenticatedCreatorId: string,
  resourceCreatorId: string,
): void {
  if (authenticatedCreatorId !== resourceCreatorId) {
    throw new AccessError(404, "Creator resource not found.");
  }
}

export function normalizeCreatorSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function isValidMediaReference(value: string): boolean {
  if (!value || value.length > 500 || value.trim() !== value) return false;
  if (/[\s"'()<>\\]/.test(value)) return false;
  if (value.startsWith("/")) {
    return !value.startsWith("//") && !value.split("/").includes("..") &&
      /^\/[A-Za-z0-9._/?=&%-]+$/.test(value);
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function formatMonthlyPrice(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
  }).format(cents / 100);
}
