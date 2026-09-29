import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";
import { getCreatorContentDemandSummary } from "@/lib/creatorContentDemand";

export const dynamic = "force-dynamic";

export async function GET() {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  try {
    const [profileResult, summaryResult, supportersResult, activityResult, contentDemand] = await Promise.all([
      getDb().query("SELECT display_name, slug FROM creators WHERE id = $1", [creatorId]),
      getDb().query(
        `WITH active_subscriptions AS (
           SELECT subscriber_id, monthly_price_cents, currency, started_at
           FROM relationship_subscriptions WHERE creator_id = $1 AND status = 'ACTIVE'
         ), gifts AS (
           SELECT subscriber_id, SUM(amount_cents)::bigint AS gift_cents
           FROM gift_events WHERE creator_id = $1 GROUP BY subscriber_id
         )
         SELECT count(*)::int AS active_subscribers,
           COALESCE(sum(s.monthly_price_cents),0)::bigint AS subscription_value_cents,
           COALESCE((SELECT sum(amount_cents) FROM gift_events WHERE creator_id=$1),0)::bigint AS gift_value_cents,
           COALESCE(sum(s.monthly_price_cents),0) +
             COALESCE((SELECT sum(amount_cents) FROM gift_events WHERE creator_id=$1),0) AS total_value_cents,
           COALESCE(max(s.currency), 'USD') AS currency
         FROM active_subscriptions s`,
        [creatorId],
      ),
      getDb().query(
        `WITH subscriptions AS (
           SELECT subscriber_id, sum(monthly_price_cents)::bigint AS subscription_cents
           FROM relationship_subscriptions
           WHERE creator_id = $1 AND status = 'ACTIVE' GROUP BY subscriber_id
         ), gifts AS (
           SELECT subscriber_id, sum(amount_cents)::bigint AS gift_cents
           FROM gift_events WHERE creator_id = $1 GROUP BY subscriber_id
         )
         SELECT s.id AS subscriber_id, s.display_name,
           COALESCE(subscriptions.subscription_cents,0)::bigint AS subscription_cents,
           COALESCE(gifts.gift_cents,0)::bigint AS gift_cents,
           (COALESCE(subscriptions.subscription_cents,0)+COALESCE(gifts.gift_cents,0))::bigint AS total_cents
         FROM subscribers s
         LEFT JOIN subscriptions ON subscriptions.subscriber_id = s.id
         LEFT JOIN gifts ON gifts.subscriber_id = s.id
         WHERE subscriptions.subscriber_id IS NOT NULL OR gifts.subscriber_id IS NOT NULL
         ORDER BY total_cents DESC, s.display_name LIMIT 20`,
        [creatorId],
      ),
      getDb().query(
        `(
          SELECT 'SUBSCRIPTION' AS activity_type, s.display_name AS subscriber_name,
                 rs.monthly_price_cents AS amount_cents, rs.currency, rs.started_at AS occurred_at,
                 NULL::text AS gift_label, NULL::text AS relationship_id,
                 NULL::text AS source_surface, NULL::text AS campaign_slug_snapshot
          FROM relationship_subscriptions rs JOIN subscribers s ON s.id = rs.subscriber_id
          WHERE rs.creator_id = $1 AND rs.status = 'ACTIVE'
        ) UNION ALL (
          SELECT 'GIFT', s.display_name, g.amount_cents, g.currency, g.created_at,
                 COALESCE(g.gift_label_snapshot, g.gift_type), g.relationship_id,
                 g.source_surface, g.campaign_slug_snapshot
          FROM gift_events g JOIN subscribers s ON s.id = g.subscriber_id
          WHERE g.creator_id = $1
        )
        ORDER BY occurred_at DESC LIMIT 30`,
        [creatorId],
      ),
      getCreatorContentDemandSummary(getDb(), creatorId),
    ]);
    const summary = summaryResult.rows[0] as Record<string, unknown>;
    return NextResponse.json({
      creator: profileResult.rows[0] ?? null,
      summary,
      topSupporters: supportersResult.rows,
      recentActivity: activityResult.rows,
      contentDemand,
      private: true,
      payoutLogic: false,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Creator commercial data is temporarily unavailable." }, { status: 503 });
  }
}