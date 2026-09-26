import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";

export const CREATOR_ATTRIBUTION_COOKIE = "jume_creator_attribution";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CommercialEventType =
  | "CAMPAIGN_VISIT"
  | "PROFILE_VIEW"
  | "RELATIONSHIP_START"
  | "TREAT_VIEW"
  | "PROMOTION_VIEW"
  | "SUBSCRIPTION_STARTED"
  | "SUBSCRIPTION_REACTIVATED"
  | "GIFT_SENT"
  | "SUBSCRIPTION_CANCELLED";

export type CommercialTouch = {
  campaignId: string | null;
  promotionId: string | null;
  campaignSlug: string | null;
  campaignLabel: string | null;
  sourceLabel: string | null;
  promotionType: "FIRST_MONTH" | "COME_BACK" | null;
  promotionalPriceCents: number | null;
  normalMonthlyPriceCents: number | null;
  currency: string | null;
};

export function persistedSubscriberIdForCommercialEvent(
  subscriber: { subscriberId: string; developmentPreview: boolean } | null | undefined,
): string | null {
  if (!subscriber || subscriber.developmentPreview) return null;
  return subscriber.subscriberId;
}

type QueryExecutor = {
  query: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};

export function validAttributionKey(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function attributionKeyForRequest(request: Request): { key: string; shouldSetCookie: boolean } {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const existing = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${CREATOR_ATTRIBUTION_COOKIE}=`))
    ?.slice(CREATOR_ATTRIBUTION_COOKIE.length + 1);
  if (validAttributionKey(existing)) return { key: existing, shouldSetCookie: false };
  return { key: randomUUID(), shouldSetCookie: true };
}

export function setAttributionCookie(response: NextResponse, key: string, shouldSetCookie: boolean): void {
  if (!shouldSetCookie) return;
  response.cookies.set(CREATOR_ATTRIBUTION_COOKIE, key, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function latestCampaignTouch(
  client: QueryExecutor,
  creatorId: string,
  attributionKey: string,
): Promise<CommercialTouch | null> {
  const result = await client.query(
    `SELECT e.campaign_id, COALESCE(e.promotion_id, ca.promotion_id) AS promotion_id,
            e.campaign_slug_snapshot, e.campaign_label_snapshot, e.source_label_snapshot,
            e.promotion_type_snapshot, e.promotional_price_cents,
            e.normal_monthly_price_cents, e.currency
     FROM creator_commercial_events e
     LEFT JOIN creator_campaigns ca ON ca.id = e.campaign_id
     WHERE e.creator_id = $1 AND e.attribution_key = $2 AND e.campaign_id IS NOT NULL
       AND e.created_at >= now() - interval '30 days'
     ORDER BY e.event_order DESC LIMIT 1`,
    [creatorId, attributionKey],
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    campaignId: typeof row.campaign_id === "string" ? row.campaign_id : null,
    promotionId: typeof row.promotion_id === "string" ? row.promotion_id : null,
    campaignSlug: typeof row.campaign_slug_snapshot === "string" ? row.campaign_slug_snapshot : null,
    campaignLabel: typeof row.campaign_label_snapshot === "string" ? row.campaign_label_snapshot : null,
    sourceLabel: typeof row.source_label_snapshot === "string" ? row.source_label_snapshot : null,
    promotionType: row.promotion_type_snapshot === "FIRST_MONTH" || row.promotion_type_snapshot === "COME_BACK"
      ? row.promotion_type_snapshot
      : null,
    promotionalPriceCents: typeof row.promotional_price_cents === "number" ? row.promotional_price_cents : null,
    normalMonthlyPriceCents: typeof row.normal_monthly_price_cents === "number"
      ? row.normal_monthly_price_cents
      : null,
    currency: typeof row.currency === "string" ? row.currency : null,
  };
}

export async function hasRecentCommercialEvent(
  client: QueryExecutor,
  creatorId: string,
  attributionKey: string,
  eventType: CommercialEventType,
  campaignId: string | null,
  withinMinutes = 30,
): Promise<boolean> {
  const result = await client.query(
    `SELECT EXISTS (
       SELECT 1 FROM creator_commercial_events
       WHERE creator_id = $1 AND attribution_key = $2 AND event_type = $3
         AND campaign_id IS NOT DISTINCT FROM $4::uuid
         AND created_at >= now() - ($5::integer * interval '1 minute')
     ) AS found`,
    [creatorId, attributionKey, eventType, campaignId, withinMinutes],
  );
  return Boolean(result.rows[0]?.found);
}

export async function recordCommercialEvent(
  client: QueryExecutor,
  event: {
    id: string;
    eventType: CommercialEventType;
    creatorId: string;
    attributionKey: string;
    subscriberId?: string | null;
    relationshipId?: string | null;
    touch?: CommercialTouch | null;
    surface: string;
    details?: Record<string, unknown>;
  },
): Promise<void> {
  const touch = event.touch ?? null;
  await client.query(
    `INSERT INTO creator_commercial_events (
       id, event_type, creator_id, attribution_key, subscriber_id, relationship_id,
       campaign_id, promotion_id, surface, campaign_slug_snapshot, campaign_label_snapshot,
       source_label_snapshot, promotion_type_snapshot, promotional_price_cents,
       normal_monthly_price_cents, currency, details
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb
     )`,
    [
      event.id,
      event.eventType,
      event.creatorId,
      event.attributionKey,
      event.subscriberId ?? null,
      event.relationshipId ?? null,
      touch?.campaignId ?? null,
      touch?.promotionId ?? null,
      event.surface,
      touch?.campaignSlug ?? null,
      touch?.campaignLabel ?? null,
      touch?.sourceLabel ?? null,
      touch?.promotionType ?? null,
      touch?.promotionalPriceCents ?? null,
      touch?.normalMonthlyPriceCents ?? null,
      touch?.currency ?? null,
      JSON.stringify(event.details ?? {}),
    ],
  );
}