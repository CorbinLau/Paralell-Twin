import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, currentUserId, subscriberForUser } from "@/lib/actor";
import {
  attributionKeyForRequest,
  latestCampaignTouch,
  recordCommercialEvent,
  setAttributionCookie,
} from "@/lib/creatorCommercialEvents";
import { isPromotionEligible, mapCreatorPromotionRow } from "@/lib/creatorPromotions";
import { isDevelopmentMockCommercialWriteAllowed } from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isDevelopmentMockCommercialWriteAllowed()) {
    return NextResponse.json({
      error: "Mock Subscription writes are available only in Development.",
      code: "MOCK_SUBSCRIPTION_DEVELOPMENT_ONLY",
    }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (
    Object.keys(body).some((key) => !["slug", "promotionId", "campaignSlug"].includes(key)) ||
    typeof body.slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.slug) ||
    (body.promotionId !== undefined && body.promotionId !== null &&
      (typeof body.promotionId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.promotionId))) ||
    (body.campaignSlug !== undefined && body.campaignSlug !== null &&
      (typeof body.campaignSlug !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.campaignSlug)))
  ) {
    return NextResponse.json({ error: "Creator not found." }, { status: 400 });
  }
  const subscriber = await subscriberForUser(userId);
  if (!subscriber) return NextResponse.json({ error: "Subscriber access is not linked to this account." }, { status: 403 });
  const attribution = attributionKeyForRequest(request);
  const db = getDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const creatorResult = await client.query(
      `SELECT c.id, c.slug, t.monthly_price_cents, t.currency
       FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       JOIN creator_treats t ON t.creator_id = c.id
       WHERE c.slug = $1 AND p.publication_status = 'PUBLISHED' AND t.active = true`,
      [body.slug],
    );
    const creator = creatorResult.rows[0] as Record<string, unknown> | undefined;
    if (!creator) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "This Creator Treat is not currently available." }, { status: 404 });
    }
    const creatorId = String(creator.id);
    const regularPriceCents = Number(creator.monthly_price_cents);
    const currency = String(creator.currency);
    if (subscriber.developmentPreview) {
      await client.query(
        `INSERT INTO subscribers (id, display_name) VALUES ($1, 'Development review subscriber')
         ON CONFLICT (id) DO NOTHING`,
        [subscriber.subscriberId],
      );
    }
    const existingSubscriber = await client.query("SELECT id FROM subscribers WHERE id = $1", [subscriber.subscriberId]);
    if (!existingSubscriber.rows[0]) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Subscriber account is not available." }, { status: 403 });
    }
    const relationshipId = randomUUID();
    const relationshipInsert = await client.query(
      `INSERT INTO relationships (id, creator_id, subscriber_id, stage)
       VALUES ($1,$2,$3,'New') ON CONFLICT (creator_id, subscriber_id) DO NOTHING
       RETURNING id`,
      [relationshipId, creatorId, subscriber.subscriberId],
    );
    const relationship = await client.query(
      "SELECT id FROM relationships WHERE creator_id = $1 AND subscriber_id = $2 FOR UPDATE",
      [creatorId, subscriber.subscriberId],
    );
    const persistedRelationshipId = (relationship.rows[0] as { id: string }).id;
    const touch = await latestCampaignTouch(client, creatorId, attribution.key);
    if (relationshipInsert.rows[0]) {
      await recordCommercialEvent(client, {
        id: randomUUID(),
        eventType: "RELATIONSHIP_START",
        creatorId,
        attributionKey: attribution.key,
        subscriberId: subscriber.subscriberId,
        relationshipId: persistedRelationshipId,
        touch,
        surface: "PUBLIC_PROFILE",
        details: { developmentPreview: subscriber.developmentPreview },
      });
    }

    const existingSubscriptionResult = await client.query(
      `SELECT status FROM relationship_subscriptions
       WHERE creator_id = $1 AND subscriber_id = $2 FOR UPDATE`,
      [creatorId, subscriber.subscriberId],
    );
    const existingSubscription = existingSubscriptionResult.rows[0] as { status: string } | undefined;
    if (existingSubscription?.status === "ACTIVE") {
      await client.query("COMMIT");
      const response = NextResponse.json({
        subscribed: true,
        alreadyEntitled: true,
        noRealPayment: true,
        developmentPreview: subscriber.developmentPreview,
      }, { headers: { "Cache-Control": "no-store" } });
      setAttributionCookie(response, attribution.key, attribution.shouldSetCookie);
      return response;
    }

    let appliedPromotion: ReturnType<typeof mapCreatorPromotionRow> | null = null;
    if (typeof body.promotionId === "string") {
      const promotionResult = await client.query(
        `SELECT * FROM creator_promotions
         WHERE id = $1 AND creator_id = $2 FOR UPDATE`,
        [body.promotionId, creatorId],
      );
      const promotionRow = promotionResult.rows[0] as Record<string, unknown> | undefined;
      if (!promotionRow) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "This offer is no longer available. Reload the Creator profile." }, { status: 409 });
      }
      const candidate = mapCreatorPromotionRow(promotionRow);
      if (body.campaignSlug) {
        const campaignResult = await client.query(
          `SELECT promotion_id FROM creator_campaigns
           WHERE creator_id = $1 AND slug = $2`,
          [creatorId, body.campaignSlug],
        );
        const campaign = campaignResult.rows[0] as { promotion_id: string | null } | undefined;
        if (!campaign || campaign.promotion_id !== candidate.id) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "This invite offer is no longer available. Reload the Creator profile." }, { status: 409 });
        }
      }
      const currentSubscriptionResult = await client.query(
        `SELECT status FROM relationship_subscriptions
         WHERE creator_id = $1 AND subscriber_id = $2 FOR UPDATE`,
        [creatorId, subscriber.subscriberId],
      );
      const currentSubscription = currentSubscriptionResult.rows[0] as { status: string } | undefined;
      if (
        candidate.normalMonthlyPriceCents !== regularPriceCents ||
        !isPromotionEligible(candidate, {
          hasPreviousPaidSubscription: Boolean(currentSubscription),
          currentlyEntitled: currentSubscription?.status === "ACTIVE",
        })
      ) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "This offer is not available for this relationship. Reload the Creator profile for the current offer." }, { status: 409 });
      }
      const claimResult = await client.query(
        `UPDATE creator_promotions
         SET redemptions_used = redemptions_used + 1, updated_at = now()
         WHERE id = $1 AND status = 'ACTIVE'
           AND starts_at <= now() AND (ends_at IS NULL OR ends_at > now())
           AND (redemption_limit IS NULL OR redemptions_used < redemption_limit)
         RETURNING id`,
        [candidate.id],
      );
      if (!claimResult.rows[0]) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "This offer has ended or reached its limit. Reload the Creator profile." }, { status: 409 });
      }
      appliedPromotion = candidate;
    }

    await client.query(
      `INSERT INTO relationship_subscriptions
        (id, creator_id, subscriber_id, relationship_id, status, monthly_price_cents, currency)
       VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6)
       ON CONFLICT (creator_id, subscriber_id) DO UPDATE SET
         relationship_id = EXCLUDED.relationship_id, status = 'ACTIVE',
         monthly_price_cents = EXCLUDED.monthly_price_cents, currency = EXCLUDED.currency,
         started_at = CASE WHEN relationship_subscriptions.status = 'ACTIVE'
                           THEN relationship_subscriptions.started_at ELSE now() END,
         ended_at = NULL, updated_at = now()`,
       [randomUUID(), creatorId, subscriber.subscriberId, persistedRelationshipId, regularPriceCents, currency],
    );
    const eventTouch = {
      ...(touch ?? {
        campaignId: null, promotionId: null, campaignSlug: null, campaignLabel: null, sourceLabel: null,
        promotionType: null, promotionalPriceCents: null, normalMonthlyPriceCents: null, currency: null,
      }),
      promotionId: appliedPromotion?.id ?? null,
      promotionType: appliedPromotion?.type ?? null,
      promotionalPriceCents: appliedPromotion?.promotionalPriceCents ?? null,
      normalMonthlyPriceCents: appliedPromotion?.normalMonthlyPriceCents ?? null,
      currency: appliedPromotion?.currency ?? null,
    };
    await recordCommercialEvent(client, {
      id: randomUUID(),
      eventType: existingSubscription ? "SUBSCRIPTION_REACTIVATED" : "SUBSCRIPTION_STARTED",
      creatorId,
      attributionKey: attribution.key,
      subscriberId: subscriber.subscriberId,
      relationshipId: persistedRelationshipId,
      touch: eventTouch,
      surface: "PUBLIC_PROFILE",
      details: {
        eventMode: "MOCK_DEVELOPMENT",
        noRealPayment: true,
        promotionalPriceCents: appliedPromotion?.promotionalPriceCents ?? regularPriceCents,
        normalMonthlyPriceCents: regularPriceCents,
        currency,
      },
    });
    await client.query("COMMIT");
    const response = NextResponse.json({
      subscribed: true,
      noRealPayment: true,
      developmentPreview: subscriber.developmentPreview,
      promotionApplied: appliedPromotion !== null,
    }, { headers: { "Cache-Control": "no-store" } });
    setAttributionCookie(response, attribution.key, attribution.shouldSetCookie);
    return response;
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Mock subscription could not be saved." }, { status: 503 });
  } finally { client.release(); }
}
