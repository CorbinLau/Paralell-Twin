import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { optionalCurrentUserId, subscriberForUser } from "@/lib/actor";
import {
  canViewCreatorMediaReference,
  hasActiveEntitlementFor,
  isPublishedCreator,
} from "@/lib/creatorPlatform";
import {
  projectProtectedMediaContent,
  projectPublicHeroMediaReference,
  protectedMediaHeroAccessQuery,
  protectedMediaIdFromReference,
  protectedMediaReference,
  type ProtectedMediaHeroAccessRecord,
} from "@/lib/protectedMedia";
import { activeCreatorGiftOptions } from "@/lib/creatorGiftMenuModel";
import { getCreatorGiftMenu } from "@/lib/creatorGiftMenuStore";
import {
  attributionKeyForRequest,
  hasRecentCommercialEvent,
  latestCampaignTouch,
  persistedSubscriberIdForCommercialEvent,
  recordCommercialEvent,
  setAttributionCookie,
} from "@/lib/creatorCommercialEvents";
import {
  chooseEligiblePromotion,
  canChooseUnattributedPromotion,
  isPublicCampaignMatch,
  isPromotionEligible,
  mapCreatorPromotionRow,
} from "@/lib/creatorPromotions";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return NextResponse.json({ error: "Creator not found." }, { status: 404 });
  let stage = "public Creator lookup";
  try {
    stage = "public Creator lookup";
    const profileResult = await getDb().query(
      `SELECT c.id, c.display_name, c.slug, p.bio, p.short_line, p.presence_line,
              p.hero_media_reference, p.publication_status,
              t.monthly_price_cents, t.currency, t.invitation_copy, t.cta_copy, t.active AS treat_active
       FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       LEFT JOIN creator_treats t ON t.creator_id = c.id
       WHERE c.slug = $1`,
      [slug],
    );
    const profile = profileResult.rows[0] as Record<string, unknown> | undefined;
    stage = "publication gate";
    if (!profile || !isPublishedCreator(profile.publication_status)) {
      return NextResponse.json({ error: "Creator not found." }, { status: 404 });
    }
    stage = "public Creator hero media projection";
    const heroReference = profile.hero_media_reference;
    const heroMediaId = typeof heroReference === "string"
      ? protectedMediaIdFromReference(heroReference)
      : null;
    const heroAccessResult = heroMediaId
      ? await getDb().query<ProtectedMediaHeroAccessRecord>(
          protectedMediaHeroAccessQuery,
          [[heroMediaId.toLowerCase()]],
        )
      : null;
    const heroAccess = heroAccessResult?.rows[0] ?? null;
    stage = "Creator Gift menu lookup";
    const giftMenu = await getCreatorGiftMenu(String(profile.id));

    stage = "visitor identity resolution";
    const userId = await optionalCurrentUserId();
    const subscriber = userId ? await subscriberForUser(userId) : null;
    const eventSubscriberId = persistedSubscriberIdForCommercialEvent(subscriber);
    let entitled = false;
    let relationshipId: string | null = null;
    let subscribedAt: string | null = null;
    let entitlementStatus: "ACTIVE" | "ENDED" | "NONE" = "NONE";
    let hasPreviousPaidSubscription = false;
    if (subscriber) {
      stage = "relationship and subscription lookup";
      const [subscriptionResult, relationshipResult] = await Promise.all([
        getDb().query(
          `SELECT creator_id, subscriber_id, status, started_at FROM relationship_subscriptions
           WHERE creator_id = $1 AND subscriber_id = $2`,
          [profile.id, subscriber.subscriberId],
        ),
        getDb().query(
          "SELECT id FROM relationships WHERE creator_id = $1 AND subscriber_id = $2",
          [profile.id, subscriber.subscriberId],
        ),
      ]);
      const subscription = subscriptionResult.rows[0] as
        | { creator_id: string; subscriber_id: string; status: string; started_at: Date | string }
        | undefined;
      hasPreviousPaidSubscription = Boolean(subscription);
      entitled = hasActiveEntitlementFor(
        subscriptionResult.rows.map((row) => {
          const item = row as { creator_id: string; subscriber_id: string; status: string };
          return { creatorId: item.creator_id, subscriberId: item.subscriber_id, status: item.status };
        }),
        subscriber.subscriberId,
        String(profile.id),
      );
      if (entitled) entitlementStatus = "ACTIVE";
      else if (subscription?.status === "ENDED") entitlementStatus = "ENDED";
      if (subscription?.started_at) {
        const startedAt = subscription.started_at instanceof Date
          ? subscription.started_at
          : new Date(subscription.started_at);
        if (Number.isFinite(startedAt.getTime())) subscribedAt = startedAt.toISOString();
      }
      relationshipId = (relationshipResult.rows[0] as { id: string } | undefined)?.id ?? null;
    }
    stage = "content lookup and media entitlement filtering";
    const contentResult = await getDb().query(
       `SELECT i.id, i.media_type, i.media_reference, i.caption, i.teaser, i.visibility,
               pm.id AS protected_media_id
       FROM creator_content_items i
       LEFT JOIN creator_protected_media pm
         ON pm.content_item_id = i.id AND pm.creator_id = i.creator_id
       WHERE i.creator_id = $1 AND i.publication_state = 'PUBLISHED'
          AND i.visibility = 'PUBLIC'
         AND i.deletion_requested_at IS NULL
       ORDER BY i.sort_order, i.created_at DESC LIMIT 100`,
      [profile.id],
    );
    const content = contentResult.rows.flatMap((raw) => {
      const item = raw as Record<string, unknown>;
      const visibility = String(item.visibility) as "PUBLIC" | "SUBSCRIBER" | "APP_ELIGIBLE" | "SPECIFIC_RELATIONSHIP" | "CREATOR_ONLY";
       if (visibility !== "PUBLIC") return [];
      const canView = canViewCreatorMediaReference({
        visibility, published: true, entitled,
         isSpecificRelationship: false, matchesSpecificRelationship: false,
      });
      return [projectProtectedMediaContent({
        id: String(item.id),
        mediaType: String(item.media_type),
        caption: String(item.caption ?? ""),
        teaser: String(item.teaser ?? ""),
        visibility,
        protectedMediaId: item.protected_media_id == null ? null : String(item.protected_media_id),
        legacyMediaReference: item.media_reference == null ? "" : String(item.media_reference),
      }, canView)];
    });
    stage = "Treat normalization";
    const treat = profile.treat_active ? {
      monthlyPriceCents: Number(profile.monthly_price_cents),
      currency: String(profile.currency),
      invitationCopy: String(profile.invitation_copy ?? ""),
      ctaCopy: String(profile.cta_copy ?? "Stay a little closer"),
    } : null;
    stage = "visitor attribution identity";
    const attribution = attributionKeyForRequest(request);
    const visitorKey = attribution.key;
    stage = "attribution transaction acquisition";
    const client = await getDb().connect();
    let touch = null as Awaited<ReturnType<typeof latestCampaignTouch>>;
    let promotion = null as ReturnType<typeof mapCreatorPromotionRow> | null;
    try {
      stage = "attribution transaction begin";
      await client.query("BEGIN");
      const requestUrl = new URL(request.url);
      const requestedCampaign = requestUrl.searchParams.get("campaign");
      const campaignParameterPresent = requestUrl.searchParams.has("campaign");
      let campaignRow: Record<string, unknown> | undefined;
      if (requestedCampaign && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(requestedCampaign)) {
        stage = "campaign lookup";
        const campaignResult = await client.query(
          `SELECT ca.id, ca.creator_id, ca.slug, ca.status, ca.label, ca.source_label, ca.promotion_id,
                  p.promotion_type, p.promotional_price_cents, p.normal_monthly_price_cents, p.currency
           FROM creator_campaigns ca
           LEFT JOIN creator_promotions p ON p.id = ca.promotion_id
           WHERE ca.creator_id = $1 AND ca.slug = $2 AND ca.status = 'ACTIVE'`,
          [profile.id, requestedCampaign],
        );
        campaignRow = campaignResult.rows[0] as Record<string, unknown> | undefined;
      }
      const campaignMatchesProfile = isPublicCampaignMatch(
        campaignRow ? {
          creatorId: String(campaignRow.creator_id),
          slug: String(campaignRow.slug),
          status: String(campaignRow.status),
        } : null,
        String(profile.id),
        requestedCampaign,
      );
      if (campaignRow && campaignMatchesProfile) {
        touch = {
          campaignId: String(campaignRow.id),
          promotionId: campaignRow.promotion_id == null ? null : String(campaignRow.promotion_id),
          campaignSlug: String(campaignRow.slug),
          campaignLabel: String(campaignRow.label),
          sourceLabel: String(campaignRow.source_label),
          promotionType: campaignRow.promotion_type === "FIRST_MONTH" || campaignRow.promotion_type === "COME_BACK"
            ? campaignRow.promotion_type
            : null,
          promotionalPriceCents: campaignRow.promotional_price_cents == null ? null : Number(campaignRow.promotional_price_cents),
          normalMonthlyPriceCents: campaignRow.normal_monthly_price_cents == null
            ? null
            : Number(campaignRow.normal_monthly_price_cents),
          currency: campaignRow.currency == null ? null : String(campaignRow.currency),
        };
        stage = "campaign visit deduplication and event write";
        if (!await hasRecentCommercialEvent(client, String(profile.id), visitorKey, "CAMPAIGN_VISIT", touch.campaignId)) {
          await recordCommercialEvent(client, {
            id: randomUUID(),
            eventType: "CAMPAIGN_VISIT",
            creatorId: String(profile.id),
            attributionKey: visitorKey,
            touch,
            surface: "PUBLIC_PROFILE",
          });
        }
      } else if (!campaignParameterPresent) {
        stage = "existing campaign attribution lookup";
        touch = await latestCampaignTouch(client, String(profile.id), visitorKey);
      }
      stage = "profile view deduplication and event write";
      if (!await hasRecentCommercialEvent(client, String(profile.id), visitorKey, "PROFILE_VIEW", touch?.campaignId ?? null)) {
        await recordCommercialEvent(client, {
          id: randomUUID(),
          eventType: "PROFILE_VIEW",
          creatorId: String(profile.id),
          attributionKey: visitorKey,
            subscriberId: eventSubscriberId,
          relationshipId,
          touch,
          surface: "PUBLIC_PROFILE",
        });
      }

      const relationshipState = {
        hasPreviousPaidSubscription,
        currentlyEntitled: entitled,
      };
      if (treat) {
        if (touch?.campaignId && touch.promotionId) {
          stage = "campaign offer lookup";
          const promotionResult = await client.query(
            `SELECT * FROM creator_promotions
             WHERE id = $1 AND creator_id = $2 AND status = 'ACTIVE'`,
            [touch.promotionId, profile.id],
          );
          const candidate = promotionResult.rows[0]
            ? mapCreatorPromotionRow(promotionResult.rows[0] as Record<string, unknown>)
            : null;
          stage = "campaign offer eligibility";
          if (candidate && isPromotionEligible(candidate, relationshipState)) promotion = candidate;
        } else if (canChooseUnattributedPromotion(campaignParameterPresent, touch?.campaignId ?? null)) {
          stage = "unattributed offer lookup and eligibility";
          const promotionResult = await client.query(
            `SELECT * FROM creator_promotions
             WHERE creator_id = $1 AND status = 'ACTIVE'
             ORDER BY created_at DESC, id DESC`,
            [profile.id],
          );
          const candidates = promotionResult.rows.map((row) => mapCreatorPromotionRow(row as Record<string, unknown>));
          promotion = chooseEligiblePromotion(candidates, relationshipState);
        }
      }
      if (!entitled && treat) {
        const treatTouch = promotion ? touch : touch ? {
          ...touch,
          promotionId: null,
          promotionType: null,
          promotionalPriceCents: null,
          normalMonthlyPriceCents: null,
          currency: null,
        } : null;
        stage = "Treat view deduplication and event write";
        if (!await hasRecentCommercialEvent(client, String(profile.id), visitorKey, "TREAT_VIEW", touch?.campaignId ?? null)) {
          await recordCommercialEvent(client, {
            id: randomUUID(),
            eventType: "TREAT_VIEW",
            creatorId: String(profile.id),
            attributionKey: visitorKey,
            subscriberId: eventSubscriberId,
            relationshipId,
            touch: treatTouch,
            surface: "PUBLIC_PROFILE",
          });
        }
      }
      if (!entitled && promotion) {
        touch = {
          ...(touch ?? {
            campaignId: null, campaignSlug: null, campaignLabel: null, sourceLabel: null,
            promotionId: null, promotionType: null, promotionalPriceCents: null,
            normalMonthlyPriceCents: null, currency: null,
          }),
          promotionId: promotion.id,
          promotionType: promotion.type,
          promotionalPriceCents: promotion.promotionalPriceCents,
          normalMonthlyPriceCents: promotion.normalMonthlyPriceCents,
          currency: promotion.currency,
        };
        stage = "offer view deduplication and event write";
        if (!await hasRecentCommercialEvent(client, String(profile.id), visitorKey, "PROMOTION_VIEW", touch?.campaignId ?? null)) {
          await recordCommercialEvent(client, {
            id: randomUUID(),
            eventType: "PROMOTION_VIEW",
            creatorId: String(profile.id),
            attributionKey: visitorKey,
            subscriberId: eventSubscriberId,
            relationshipId,
            touch,
            surface: "PUBLIC_PROFILE",
          });
        }
      }
      stage = "attribution transaction commit";
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    stage = "public response construction";
    const response = NextResponse.json({
      profile: {
        creatorId: profile.id, displayName: profile.display_name, slug: profile.slug, bio: profile.bio,
        shortLine: profile.short_line, presenceLine: profile.presence_line,
        heroMediaReference: projectPublicHeroMediaReference(
          profile.hero_media_reference,
          String(profile.id),
          heroAccess,
        ),
      },
      treat,
      promotion: !entitled && promotion ? promotion : null,
      campaignSlug: touch?.campaignSlug ?? null,
      content, entitled,
      relationshipStarted: relationshipId !== null,
      entitlementStatus,
      subscribedAt,
      developmentPreview: subscriber?.developmentPreview ?? false,
      gifts: activeCreatorGiftOptions(giftMenu.items),
      storageConnected: true,
    }, { headers: { "Cache-Control": "no-store", "Vary": "Cookie" } });
    setAttributionCookie(response, visitorKey, attribution.shouldSetCookie);
    return response;
  } catch (error) {
    const details = error && typeof error === "object"
      ? error as { name?: unknown; code?: unknown; message?: unknown }
      : null;
    console.error("[public-creator-profile] GET failed", {
      stage,
      name: typeof details?.name === "string" ? details.name : "UnknownError",
      code: typeof details?.code === "string" ? details.code : undefined,
      message: typeof details?.message === "string" ? details.message.slice(0, 500) : String(error).slice(0, 500),
    });
    return NextResponse.json({ error: "Creator profile is temporarily unavailable." }, { status: 503 });
  }
}
