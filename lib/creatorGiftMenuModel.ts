import { CREATOR_GIFT_OPTIONS } from "./creatorGifts";

export const CREATOR_GIFT_MENU_MAX_ITEMS = 20;
export const CREATOR_GIFT_MENU_MAX_ACTIVE_ITEMS = 5;
export const CREATOR_GIFT_MENU_MAX_CONTEXT_TAGS = 5;
export const CREATOR_GIFT_CONTEXT_TAG_MAX_LENGTH = 32;
export const CREATOR_GIFT_MENU_MIN_PRICE_CENTS = 100;
export const CREATOR_GIFT_MENU_MAX_PRICE_CENTS = 10_000;

export const CREATOR_GIFT_SOURCE_SURFACES = [
  "relationship_home",
  "creator_profile",
  "creator_preview/dev",
  "campaign",
] as const;

export type CreatorGiftSourceSurface = typeof CREATOR_GIFT_SOURCE_SURFACES[number];

export type CreatorGiftMenuInputItem = {
  id: string;
  label: string;
  emoji: string;
  amountCents: number;
  active: boolean;
  contextTags?: string[];
};

export type CreatorGiftMenuItem = CreatorGiftMenuInputItem & {
  currency: "USD";
  displayOrder: number;
};

export type CreatorGiftOption = Pick<
  CreatorGiftMenuItem,
  "id" | "label" | "emoji" | "amountCents" | "currency"
>;

export type GiftMenuValidation =
  | { ok: true; items: CreatorGiftMenuInputItem[] }
  | { ok: false; error: string };

export type CreatorGiftSendPayload = {
  slug: string;
  giftId: string;
  idempotencyKey: string;
  sourceSurface?: CreatorGiftSourceSurface;
  contextTag?: string;
};

export type CreatorGiftSendPayloadValidation =
  | { ok: true; payload: CreatorGiftSendPayload }
  | { ok: false; error: string };

export type ContextualCreatorGiftSelectionInput = {
  creatorId: string;
  menuCreatorId: string;
  items: readonly CreatorGiftMenuItem[];
  giftId: unknown;
  amountCents?: unknown;
  contextTag?: unknown;
  selectionBasis: "user_selected" | "neutral_explicit_context" | "emotional_vulnerability";
  creatorAskedClaim?: boolean;
  humanCreatorEvidence?: { source: "human_creator"; evidenceId: string } | null;
};

export type ContextualCreatorGiftSelection =
  | {
      ok: true;
      gift: CreatorGiftMenuItem;
      contextTag: string | null;
      creatorAskedClaim: boolean;
    }
  | { ok: false; error: string };

const giftMenuIdPattern = /^[A-Za-z0-9_-]{1,80}$/;
const giftContextTagPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const giftIdempotencyKeyPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const vulnerabilityContextWords = new Set([
  "loneliness",
  "lonely",
  "jealousy",
  "jealous",
  "insecurity",
  "insecure",
  "distress",
  "distressed",
]);

export function isCreatorGiftMenuItemId(value: unknown): value is string {
  return typeof value === "string" && giftMenuIdPattern.test(value);
}

export function isCreatorGiftIdempotencyKey(value: unknown): value is string {
  return typeof value === "string" && giftIdempotencyKeyPattern.test(value);
}

export function normalizeCreatorGiftContextTag(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 80 || /[\u0000-\u001f\u007f]/.test(value)) {
    return null;
  }

  const normalized = value.normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  if (normalized.length > CREATOR_GIFT_CONTEXT_TAG_MAX_LENGTH ||
      !giftContextTagPattern.test(normalized)) {
    return null;
  }
  return normalized;
}

export function createDefaultCreatorGiftMenu(): CreatorGiftMenuItem[] {
  return CREATOR_GIFT_OPTIONS.map((gift, displayOrder) => ({
    ...gift,
    active: true,
    contextTags: [],
    displayOrder,
  }));
}

export function validateCreatorGiftMenuItems(value: unknown): GiftMenuValidation {
  if (!Array.isArray(value) || value.length < 1 || value.length > CREATOR_GIFT_MENU_MAX_ITEMS) {
    return { ok: false, error: "Keep between one and twenty saved Gift options." };
  }

  const items: CreatorGiftMenuInputItem[] = [];
  const ids = new Set<string>();
  for (const rawItem of value) {
    if (!rawItem || typeof rawItem !== "object" || Array.isArray(rawItem)) {
      return { ok: false, error: "Each Gift option must have a label, emoji, price, and active status." };
    }
    const item = rawItem as Record<string, unknown>;
    if (Object.keys(item).some((key) =>
      !["id", "label", "emoji", "amountCents", "active", "contextTags"].includes(key))) {
      return { ok: false, error: "Gift options can only include an ID, label, emoji, price, active status, and context tags." };
    }
    if (!isCreatorGiftMenuItemId(item.id) || ids.has(item.id)) {
      return { ok: false, error: "Each Gift option needs a unique, stable ID." };
    }
    if (typeof item.label !== "string") {
      return { ok: false, error: "Each Gift option needs a label." };
    }
    const label = item.label.trim();
    if (!label || label.length > 80 || /[\u0000-\u001f\u007f]/.test(label)) {
      return { ok: false, error: "Gift labels must be between 1 and 80 characters." };
    }
    if (typeof item.emoji !== "string") {
      return { ok: false, error: "Each Gift option needs an emoji or icon." };
    }
    const emoji = item.emoji.trim();
    const emojiLength = Array.from(emoji).length;
    if (!emoji || emojiLength > 16 || /[\u0000-\u001f\u007f]/.test(emoji)) {
      return { ok: false, error: "Use an emoji or icon that is no more than 16 characters." };
    }
    if (!Number.isSafeInteger(item.amountCents) ||
        Number(item.amountCents) < CREATOR_GIFT_MENU_MIN_PRICE_CENTS ||
        Number(item.amountCents) > CREATOR_GIFT_MENU_MAX_PRICE_CENTS) {
      return { ok: false, error: "Gift prices must be between $1.00 and $100.00 USD." };
    }
    if (typeof item.active !== "boolean") {
      return { ok: false, error: "Each Gift option needs an active status." };
    }
    const rawContextTags = item.contextTags === undefined ? [] : item.contextTags;
    if (!Array.isArray(rawContextTags) || rawContextTags.length > CREATOR_GIFT_MENU_MAX_CONTEXT_TAGS) {
      return { ok: false, error: "Use no more than five context tags per Gift." };
    }
    const contextTags: string[] = [];
    for (const rawTag of rawContextTags) {
      const tag = normalizeCreatorGiftContextTag(rawTag);
      if (!tag) {
        return { ok: false, error: "Context tags must contain safe letters, numbers, and hyphens." };
      }
      if (!contextTags.includes(tag)) contextTags.push(tag);
    }

    ids.add(item.id);
    items.push({
      id: item.id,
      label,
      emoji,
      amountCents: Number(item.amountCents),
      active: item.active,
      contextTags,
    });
  }

  if (!items.some((item) => item.active)) {
    return { ok: false, error: "Keep at least one Gift option active." };
  }
  if (items.filter((item) => item.active).length > CREATOR_GIFT_MENU_MAX_ACTIVE_ITEMS) {
    return { ok: false, error: "Keep no more than five Gift options active." };
  }

  return { ok: true, items };
}

export function validateCreatorGiftMenuPayload(value: unknown): GiftMenuValidation {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Send a Gift menu to save." };
  }
  const payload = value as Record<string, unknown>;
  if (Object.keys(payload).some((key) => key !== "items")) {
    return { ok: false, error: "Only Gift menu items can be updated." };
  }
  return validateCreatorGiftMenuItems(payload.items);
}

export function validateCreatorGiftSendPayload(value: unknown): CreatorGiftSendPayloadValidation {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Choose an available Gift." };
  }
  const payload = value as Record<string, unknown>;
  if (payload.idempotencyKey === undefined) {
    return { ok: false, error: "Gift idempotency key is required." };
  }
  if (!isCreatorGiftIdempotencyKey(payload.idempotencyKey)) {
    return { ok: false, error: "Gift idempotency key is invalid." };
  }
  if (Object.keys(payload).some((key) =>
    !["slug", "giftId", "idempotencyKey", "sourceSurface", "contextTag"].includes(key)) ||
      typeof payload.slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(payload.slug) ||
      !isCreatorGiftMenuItemId(payload.giftId)) {
    return { ok: false, error: "Choose an available Gift." };
  }

  let sourceSurface: CreatorGiftSourceSurface | undefined;
  if (payload.sourceSurface !== undefined) {
    if (typeof payload.sourceSurface !== "string" ||
        !CREATOR_GIFT_SOURCE_SURFACES.includes(payload.sourceSurface as CreatorGiftSourceSurface)) {
      return { ok: false, error: "Gift source is invalid." };
    }
    sourceSurface = payload.sourceSurface as CreatorGiftSourceSurface;
  }

  let contextTag: string | undefined;
  if (payload.contextTag !== undefined) {
    const normalized = normalizeCreatorGiftContextTag(payload.contextTag);
    if (!normalized) return { ok: false, error: "Gift context tag is invalid." };
    contextTag = normalized;
  }

  return {
    ok: true,
    payload: {
      slug: payload.slug,
      giftId: payload.giftId,
      idempotencyKey: payload.idempotencyKey,
      ...(sourceSurface ? { sourceSurface } : {}),
      ...(contextTag ? { contextTag } : {}),
    },
  };
}

export function selectContextualCreatorGift(
  input: ContextualCreatorGiftSelectionInput,
): ContextualCreatorGiftSelection {
  if (!input.creatorId || input.creatorId !== input.menuCreatorId) {
    return { ok: false, error: "Gift menu does not belong to this Creator." };
  }
  if (input.selectionBasis === "emotional_vulnerability") {
    return { ok: false, error: "Gift selection cannot target emotional vulnerability." };
  }
  if (input.selectionBasis === "neutral_explicit_context" &&
      (input.contextTag === undefined || input.contextTag === null)) {
    return { ok: false, error: "Contextual Gift selection requires an explicit neutral context tag." };
  }
  if (input.creatorAskedClaim &&
      (!input.humanCreatorEvidence ||
        input.humanCreatorEvidence.source !== "human_creator" ||
        typeof input.humanCreatorEvidence.evidenceId !== "string" ||
        !input.humanCreatorEvidence.evidenceId.trim())) {
    return { ok: false, error: "A Creator request requires real human Creator evidence." };
  }
  if (!isCreatorGiftMenuItemId(input.giftId)) {
    return { ok: false, error: "Choose an available Gift." };
  }

  const gift = input.items.find((item) => item.id === input.giftId && item.active);
  if (!gift) return { ok: false, error: "That Gift is not active in this Creator's menu." };
  if (input.amountCents !== undefined &&
      (!Number.isSafeInteger(input.amountCents) || input.amountCents !== gift.amountCents)) {
    return { ok: false, error: "Gift price must match the Creator's saved price." };
  }

  let contextTag: string | null = null;
  if (input.contextTag !== undefined && input.contextTag !== null) {
    contextTag = normalizeCreatorGiftContextTag(input.contextTag);
    if (!contextTag || !(gift.contextTags ?? []).includes(contextTag)) {
      return { ok: false, error: "That context tag is not attached to this Gift." };
    }
    if (contextTag.split("-").some((word) => vulnerabilityContextWords.has(word))) {
      return { ok: false, error: "Gift selection cannot target emotional vulnerability." };
    }
  }

  return {
    ok: true,
    gift,
    contextTag,
    creatorAskedClaim: Boolean(input.creatorAskedClaim),
  };
}

export function activeCreatorGiftOptions(
  items: readonly CreatorGiftMenuItem[],
): CreatorGiftOption[] {
  return items.filter((item) => item.active).map((item) => ({
    id: item.id,
    label: item.label,
    emoji: item.emoji,
    amountCents: item.amountCents,
    currency: item.currency,
  }));
}
