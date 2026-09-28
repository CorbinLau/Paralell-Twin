import type { CreatorGiftSourceSurface } from "./creatorGiftMenuModel";

export type CreatorGiftIntent = {
  creatorId: string;
  giftItemId: string;
  sourceSurface: CreatorGiftSourceSurface | null;
  contextTag: string | null;
};

export type PersistedCreatorGift = CreatorGiftIntent & {
  id: string;
  amountCents: number;
  currency: string;
};

export type CreatorGiftPersistenceResult =
  | { status: "created"; gift: PersistedCreatorGift }
  | { status: "replayed"; gift: PersistedCreatorGift }
  | { status: "conflict"; gift: PersistedCreatorGift };

export type CreatorGiftPersistenceDependencies = {
  findExistingGift: () => Promise<PersistedCreatorGift | null>;
  insertGift: () => Promise<PersistedCreatorGift | null>;
  recordCommercialEvent: (gift: PersistedCreatorGift) => Promise<void>;
};

export function creatorGiftMatchesIntent(
  gift: PersistedCreatorGift,
  intent: CreatorGiftIntent,
): boolean {
  return gift.creatorId === intent.creatorId &&
    gift.giftItemId === intent.giftItemId &&
    gift.sourceSurface === intent.sourceSurface &&
    gift.contextTag === intent.contextTag;
}

export function classifyExistingCreatorGift(
  gift: PersistedCreatorGift,
  intent: CreatorGiftIntent,
): CreatorGiftPersistenceResult {
  return creatorGiftMatchesIntent(gift, intent)
    ? { status: "replayed", gift }
    : { status: "conflict", gift };
}

export async function persistIdempotentCreatorGift(
  intent: CreatorGiftIntent,
  dependencies: CreatorGiftPersistenceDependencies,
): Promise<CreatorGiftPersistenceResult> {
  const existing = await dependencies.findExistingGift();
  if (existing) return classifyExistingCreatorGift(existing, intent);

  const inserted = await dependencies.insertGift();
  if (!inserted) {
    const winner = await dependencies.findExistingGift();
    if (!winner) throw new Error("Gift idempotency winner could not be recovered.");
    return classifyExistingCreatorGift(winner, intent);
  }

  await dependencies.recordCommercialEvent(inserted);
  return { status: "created", gift: inserted };
}

export type CreatorGiftClientIntent = {
  slug: string;
  giftId: string;
  sourceSurface: CreatorGiftSourceSurface | null;
  contextTag: string | null;
};

export function creatorGiftClientIntentKey(intent: CreatorGiftClientIntent): string {
  return JSON.stringify([
    intent.slug,
    intent.giftId,
    intent.sourceSurface,
    intent.contextTag,
  ]);
}

export function retainCreatorGiftIdempotencyKey(
  pendingKeys: Map<string, string>,
  intentKey: string,
  createKey: () => string,
): string {
  const existing = pendingKeys.get(intentKey);
  if (existing) return existing;
  const created = createKey();
  pendingKeys.set(intentKey, created);
  return created;
}

export function clearCreatorGiftIdempotencyKey(
  pendingKeys: Map<string, string>,
  intentKey: string,
  confirmedKey: string,
): void {
  if (pendingKeys.get(intentKey) === confirmedKey) pendingKeys.delete(intentKey);
}
