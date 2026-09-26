import { AccessError } from "./actor";

export type CreatorContentVisibility =
  | "PUBLIC"
  | "SUBSCRIBER"
  | "APP_ELIGIBLE"
  | "SPECIFIC_RELATIONSHIP"
  | "HUMAN_ONLY";

export type CreatorContentAccess = {
  visibility: CreatorContentVisibility;
  published: boolean;
  entitled: boolean;
  isSpecificRelationship: boolean;
  matchesSpecificRelationship: boolean;
};

export function canViewCreatorMediaReference(access: CreatorContentAccess): boolean {
  if (!access.published || access.visibility === "HUMAN_ONLY") return false;
  if (access.visibility === "PUBLIC") return true;
  if (access.visibility === "SUBSCRIBER") return access.entitled;
  if (access.visibility === "SPECIFIC_RELATIONSHIP") {
    return access.isSpecificRelationship && access.matchesSpecificRelationship;
  }
  // APP_ELIGIBLE is deliberately closed until JUME has an app eligibility model.
  return false;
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
  if (value.startsWith("/")) return !value.startsWith("//") && !value.includes("\\");
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname);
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