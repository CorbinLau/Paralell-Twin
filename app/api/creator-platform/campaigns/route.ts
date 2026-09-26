import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { isPublishedCreator, publicCreatorProfileUrl } from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";
import { campaignSlugFromLabel } from "@/lib/creatorPromotions";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const result = await getDb().query(
      `SELECT ca.id, ca.slug, ca.label, ca.source_label, ca.promotion_id, ca.status, ca.created_at,
              p.promotion_type, p.promotional_price_cents,
              count(e.id) FILTER (WHERE e.event_type = 'CAMPAIGN_VISIT') AS visits,
              count(e.id) FILTER (WHERE e.event_type = 'RELATIONSHIP_START') AS relationship_starts,
              count(e.id) FILTER (WHERE e.event_type = 'TREAT_VIEW') AS treat_views,
              count(e.id) FILTER (WHERE e.event_type = 'PROMOTION_VIEW') AS promotion_views,
              count(e.id) FILTER (WHERE e.event_type = 'SUBSCRIPTION_STARTED') AS mock_subscriptions,
              count(e.id) FILTER (WHERE e.event_type = 'SUBSCRIPTION_REACTIVATED') AS mock_reactivations,
              count(e.id) FILTER (WHERE e.event_type = 'GIFT_SENT') AS gifts
       FROM creator_campaigns ca
       LEFT JOIN creator_promotions p ON p.id = ca.promotion_id
       LEFT JOIN creator_commercial_events e ON e.campaign_id = ca.id
       WHERE ca.creator_id = $1
       GROUP BY ca.id, p.id
       ORDER BY ca.created_at DESC, ca.id DESC`,
      [creatorId],
    );
    const creatorResult = await getDb().query(
      `SELECT c.slug, p.publication_status
       FROM creators c
       LEFT JOIN creator_profiles p ON p.creator_id = c.id
       WHERE c.id = $1`,
      [creatorId],
    );
    const creator = creatorResult.rows[0] as
      | { slug: string; publication_status: unknown }
      | undefined;
    const creatorSlug = String(creator?.slug ?? "");
    const creatorPublished = isPublishedCreator(creator?.publication_status);
    const campaigns = result.rows.map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        id: String(row.id),
        slug: String(row.slug),
        label: String(row.label),
        sourceLabel: String(row.source_label),
        promotionId: row.promotion_id == null ? null : String(row.promotion_id),
        promotionType: row.promotion_type == null ? null : String(row.promotion_type),
        promotionalPriceCents: row.promotional_price_cents == null ? null : Number(row.promotional_price_cents),
        active: row.status === "ACTIVE",
        url: publicCreatorProfileUrl(creatorSlug, creator?.publication_status, String(row.slug)),
        metrics: {
          visits: Number(row.visits),
          relationshipStarts: Number(row.relationship_starts),
          treatViews: Number(row.treat_views),
          promotionViews: Number(row.promotion_views),
          mockSubscriptions: Number(row.mock_subscriptions),
          mockReactivations: Number(row.mock_reactivations),
          gifts: Number(row.gifts),
        },
      };
    });
    return NextResponse.json(
      { campaigns, creatorPublished },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Campaigns are temporarily unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    Object.keys(body).some((key) => !["label", "sourceLabel", "promotionId"].includes(key)) ||
    typeof body.label !== "string" || body.label.trim().length < 1 || body.label.trim().length > 100 ||
    typeof body.sourceLabel !== "string" || body.sourceLabel.trim().length < 1 || body.sourceLabel.trim().length > 80 ||
    (body.promotionId !== undefined && body.promotionId !== null &&
      (typeof body.promotionId !== "string" || !/^[0-9a-f-]{36}$/i.test(body.promotionId)))
  ) {
    return NextResponse.json({ error: "Add a campaign name and source label." }, { status: 400 });
  }
  try {
    const db = getDb();
    const creatorResult = await db.query(
      `SELECT c.slug, p.publication_status
       FROM creators c
       LEFT JOIN creator_profiles p ON p.creator_id = c.id
       WHERE c.id = $1`,
      [creatorId],
    );
    const creator = creatorResult.rows[0] as
      | { slug: string; publication_status: unknown }
      | undefined;
    if (!isPublishedCreator(creator?.publication_status)) {
      return NextResponse.json(
        { error: "Publish your Creator profile before creating a shareable invite link." },
        { status: 409 },
      );
    }
    if (body.promotionId) {
      const promotionResult = await db.query(
        `SELECT id FROM creator_promotions
         WHERE id = $1 AND creator_id = $2 AND status = 'ACTIVE'
           AND (ends_at IS NULL OR ends_at > now())
           AND (redemption_limit IS NULL OR redemptions_used < redemption_limit)`,
        [body.promotionId, creatorId],
      );
      if (!promotionResult.rows[0]) {
        return NextResponse.json({ error: "Choose an active offer from your Creator profile." }, { status: 400 });
      }
    }
    const campaignId = randomUUID();
    const slug = campaignSlugFromLabel(String(body.label).trim(), campaignId);
    const campaignUrl = publicCreatorProfileUrl(
      String(creator?.slug ?? ""),
      creator?.publication_status,
      slug,
    );
    if (!campaignUrl) {
      return NextResponse.json(
        { error: "Publish your Creator profile before creating a shareable invite link." },
        { status: 409 },
      );
    }
    const result = await db.query(
      `INSERT INTO creator_campaigns (id, creator_id, slug, label, source_label, promotion_id)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING id, slug, label, source_label, promotion_id, status`,
      [campaignId, creatorId, slug, String(body.label).trim(), String(body.sourceLabel).trim(), body.promotionId ?? null],
    );
    const row = result.rows[0] as Record<string, unknown>;
    return NextResponse.json({
      campaign: {
        id: String(row.id),
        slug: String(row.slug),
        label: String(row.label),
        sourceLabel: String(row.source_label),
        promotionId: row.promotion_id == null ? null : String(row.promotion_id),
        active: row.status === "ACTIVE",
        url: campaignUrl,
        metrics: {
          visits: 0, relationshipStarts: 0, treatViews: 0, promotionViews: 0,
          mockSubscriptions: 0, mockReactivations: 0, gifts: 0,
        },
      },
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "The invite link could not be created." }, { status: 503 });
  }
}