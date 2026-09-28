import type { Pool } from "pg";
import type { PersistedCreatorGift } from "./creatorGiftIdempotency";
import type { CreatorGiftSourceSurface } from "./creatorGiftMenuModel";

type GiftEventQueryable = Pick<Pool, "query">;

export type CreatorGiftEventRecord = {
  id: string;
  idempotencyKey: string;
  creatorId: string;
  subscriberId: string;
  relationshipId: string | null;
  giftItemId: string;
  giftLabel: string;
  amountCents: number;
  currency: "USD";
  sourceSurface: CreatorGiftSourceSurface | null;
  contextTag: string | null;
  campaignId: string | null;
  campaignSlug: string | null;
};

type CreatorGiftEventRow = {
  id: string;
  creator_id: string;
  gift_item_id: string | null;
  gift_type: string;
  amount_cents: number;
  currency: string;
  source_surface: CreatorGiftSourceSurface | null;
  context_tag: string | null;
};

function toPersistedCreatorGift(row: CreatorGiftEventRow): PersistedCreatorGift {
  return {
    id: row.id,
    creatorId: row.creator_id,
    giftItemId: row.gift_item_id ?? row.gift_type,
    amountCents: Number(row.amount_cents),
    currency: row.currency,
    sourceSurface: row.source_surface,
    contextTag: row.context_tag,
  };
}

export async function getCreatorGiftEventByIdempotencyKey(
  db: GiftEventQueryable,
  subscriberId: string,
  idempotencyKey: string,
): Promise<PersistedCreatorGift | null> {
  const result = await db.query<CreatorGiftEventRow>(
    `SELECT id, creator_id, gift_item_id, gift_type, amount_cents, currency,
            source_surface, context_tag
     FROM gift_events
     WHERE subscriber_id = $1 AND idempotency_key = $2::uuid`,
    [subscriberId, idempotencyKey],
  );
  return result.rows[0] ? toPersistedCreatorGift(result.rows[0]) : null;
}

export async function recordCreatorGiftEvent(
  db: GiftEventQueryable,
  event: CreatorGiftEventRecord,
): Promise<PersistedCreatorGift | null> {
  const result = await db.query<CreatorGiftEventRow>(
    `INSERT INTO gift_events (
       id, creator_id, subscriber_id, relationship_id, gift_type, amount_cents, currency,
       gift_item_id, gift_label_snapshot, source_surface, context_tag, campaign_id,
       campaign_slug_snapshot, idempotency_key
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$5,$8,$9,$10,$11,$12,$13::uuid)
     ON CONFLICT (subscriber_id, idempotency_key)
       WHERE idempotency_key IS NOT NULL
       DO NOTHING
     RETURNING id, creator_id, gift_item_id, gift_type, amount_cents, currency,
               source_surface, context_tag`,
    [
      event.id,
      event.creatorId,
      event.subscriberId,
      event.relationshipId,
      event.giftItemId,
      event.amountCents,
      event.currency,
      event.giftLabel,
      event.sourceSurface,
      event.contextTag,
      event.campaignId,
      event.campaignSlug,
      event.idempotencyKey,
    ],
  );
  return result.rows[0] ? toPersistedCreatorGift(result.rows[0]) : null;
}
