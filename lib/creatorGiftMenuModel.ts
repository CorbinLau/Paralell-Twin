import { CREATOR_GIFT_OPTIONS } from "./creatorGifts";

export const CREATOR_GIFT_MENU_MAX_ITEMS = 20;
export const CREATOR_GIFT_MENU_MAX_ACTIVE_ITEMS = 5;
export const CREATOR_GIFT_MENU_MIN_PRICE_CENTS = 100;
export const CREATOR_GIFT_MENU_MAX_PRICE_CENTS = 10_000;

export type CreatorGiftMenuInputItem = {
  id: string;
  label: string;
  emoji: string;
  amountCents: number;
  active: boolean;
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

const giftMenuIdPattern = /^[A-Za-z0-9_-]{1,80}$/;

export function isCreatorGiftMenuItemId(value: unknown): value is string {
  return typeof value === "string" && giftMenuIdPattern.test(value);
}

export function createDefaultCreatorGiftMenu(): CreatorGiftMenuItem[] {
  return CREATOR_GIFT_OPTIONS.map((gift, displayOrder) => ({
    ...gift,
    active: true,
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
    if (Object.keys(item).some((key) => !["id", "label", "emoji", "amountCents", "active"].includes(key))) {
      return { ok: false, error: "Gift options can only include an ID, label, emoji, price, and active status." };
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

    ids.add(item.id);
    items.push({
      id: item.id,
      label,
      emoji,
      amountCents: Number(item.amountCents),
      active: item.active,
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