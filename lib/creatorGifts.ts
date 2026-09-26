export const CREATOR_GIFT_OPTIONS = [
  { id: "COFFEE", label: "Coffee", emoji: "☕", amountCents: 500, currency: "USD" },
  { id: "FLOWERS", label: "Flowers", emoji: "💐", amountCents: 1000, currency: "USD" },
] as const;

export type CreatorGiftType = typeof CREATOR_GIFT_OPTIONS[number]["id"];

export function isCreatorGiftType(value: unknown): value is CreatorGiftType {
  return CREATOR_GIFT_OPTIONS.some((gift) => gift.id === value);
}