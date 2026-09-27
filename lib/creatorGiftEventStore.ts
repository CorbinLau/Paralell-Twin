import type { Pool } from "pg";
import type { CreatorGiftSourceSurface } from "./creatorGiftMenuModel";

type GiftEventQueryable = Pick<Pool, "query">;

export type CreatorGiftEventRecord = {
  id: string;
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

export async function recordCreatorGiftEvent(
  db: GiftEventQueryable,
  event: CreatorGiftEventRecord,
): Promise<void> {
  await db.query(
    `INSERT INTO gift_events (
       id, creator_id, subscriber_id, relationship_id, gift_type, amount_cents, currency,
       gift_item_id, gift_label_snapshot, source_surface, context_tag, campaign_id,
       campaign_slug_snapshot
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$5,$8,$9,$10,$11,$12)`,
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
    ],
  );
}