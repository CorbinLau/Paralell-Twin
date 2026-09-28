import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, currentUserId, subscriberForUser } from "@/lib/actor";
import {
  buildMockGiftRecord,
  isDevelopmentMockCommercialWriteAllowed,
} from "@/lib/creatorPlatform";
import {
  classifyExistingCreatorGift,
  persistIdempotentCreatorGift,
  type CreatorGiftIntent,
  type PersistedCreatorGift,
} from "@/lib/creatorGiftIdempotency";
import {
  getCreatorGiftEventByIdempotencyKey,
  recordCreatorGiftEvent,
} from "@/lib/creatorGiftEventStore";
import {
  selectContextualCreatorGift,
  validateCreatorGiftSendPayload,
} from "@/lib/creatorGiftMenuModel";
import { getCreatorGiftMenu } from "@/lib/creatorGiftMenuStore";
import {
  attributionKeyForRequest,
  latestCampaignTouch,
  recordCommercialEvent,
  setAttributionCookie,
} from "@/lib/creatorCommercialEvents";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

function successfulGiftResponse(
  gift: PersistedCreatorGift,
  status: 200 | 201,
  attribution: ReturnType<typeof attributionKeyForRequest>,
) {
  const response = NextResponse.json({
    sent: true,
    amountCents: gift.amountCents,
    noRealPayment: true,
  }, { status });
  setAttributionCookie(response, attribution.key, attribution.shouldSetCookie);
  return response;
}

export async function POST(request: Request) {
  if (!isDevelopmentMockCommercialWriteAllowed()) {
    return NextResponse.json({
      error: "Mock Gift writes are available only in Development.",
      code: "MOCK_GIFT_DEVELOPMENT_ONLY",
    }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const requestValidation = validateCreatorGiftSendPayload(body);
  if (!requestValidation.ok) return NextResponse.json({ error: requestValidation.error }, { status: 400 });
  const giftRequest = requestValidation.payload;
  const subscriber = await subscriberForUser(userId);
  if (!subscriber) return NextResponse.json({ error: "Subscriber access is not linked to this account." }, { status: 403 });
  const attribution = attributionKeyForRequest(request);
  const db = getDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    if (subscriber.developmentPreview) {
      await client.query(
        `INSERT INTO subscribers (id, display_name) VALUES ($1, 'Development review subscriber')
         ON CONFLICT (id) DO NOTHING`,
        [subscriber.subscriberId],
      );
    }
    const pair = await client.query(
      `SELECT c.id AS creator_id, r.id AS relationship_id
       FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       JOIN relationship_subscriptions rs ON rs.creator_id = c.id AND rs.subscriber_id = $2 AND rs.status = 'ACTIVE'
       LEFT JOIN relationships r ON r.creator_id = c.id AND r.subscriber_id = $2
       WHERE c.slug = $1 AND p.publication_status = 'PUBLISHED'`,
      [giftRequest.slug, subscriber.subscriberId],
    );
    const row = pair.rows[0] as Record<string, unknown> | undefined;
    if (!row) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Mock Gifts are available after joining this Creator relationship." }, { status: 403 });
    }
    const creatorId = String(row.creator_id);
    const intent: CreatorGiftIntent = {
      creatorId,
      giftItemId: giftRequest.giftId,
      sourceSurface: giftRequest.sourceSurface ?? null,
      contextTag: giftRequest.contextTag ?? null,
    };
    const existing = await getCreatorGiftEventByIdempotencyKey(
      client,
      subscriber.subscriberId,
      giftRequest.idempotencyKey,
    );
    if (existing) {
      const recovery = classifyExistingCreatorGift(existing, intent);
      await client.query("ROLLBACK");
      if (recovery.status === "conflict") {
        return NextResponse.json({
          error: "Gift idempotency key was already used for a different Gift.",
          code: "GIFT_IDEMPOTENCY_CONFLICT",
        }, { status: 409 });
      }
      return successfulGiftResponse(recovery.gift, 200, attribution);
    }
    const giftMenu = await getCreatorGiftMenu(creatorId, client);
    const selection = selectContextualCreatorGift({
      creatorId,
      menuCreatorId: creatorId,
      items: giftMenu.items,
      giftId: giftRequest.giftId,
      contextTag: giftRequest.contextTag,
      selectionBasis: "user_selected",
    });
    if (!selection.ok) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: selection.error }, { status: 400 });
    }
    const selectedGift = selection.gift;
    const gift = buildMockGiftRecord(
      creatorId,
      subscriber.subscriberId,
      typeof row.relationship_id === "string" ? row.relationship_id : null,
      selectedGift.id,
      selectedGift.amountCents,
    );
    const touch = await latestCampaignTouch(client, gift.creatorId, attribution.key);
    const persistence = await persistIdempotentCreatorGift(intent, {
      findExistingGift: () => getCreatorGiftEventByIdempotencyKey(
        client,
        gift.subscriberId,
        giftRequest.idempotencyKey,
      ),
      insertGift: () => recordCreatorGiftEvent(client, {
        id: randomUUID(),
        idempotencyKey: giftRequest.idempotencyKey,
        creatorId: gift.creatorId,
        subscriberId: gift.subscriberId,
        relationshipId: gift.relationshipId,
        giftItemId: selectedGift.id,
        giftLabel: selectedGift.label,
        amountCents: selectedGift.amountCents,
        currency: selectedGift.currency,
        sourceSurface: giftRequest.sourceSurface ?? null,
        contextTag: selection.contextTag,
        campaignId: touch?.campaignId ?? null,
        campaignSlug: touch?.campaignSlug ?? null,
      }),
      recordCommercialEvent: () => recordCommercialEvent(client, {
        id: randomUUID(),
        eventType: "GIFT_SENT",
        creatorId: gift.creatorId,
        attributionKey: attribution.key,
        subscriberId: gift.subscriberId,
        relationshipId: gift.relationshipId,
        touch,
        surface: "PUBLIC_PROFILE",
        details: {
          giftItemId: selectedGift.id,
          giftLabel: selectedGift.label,
          amountCents: gift.amountCents,
          currency: gift.currency,
          sourceSurface: giftRequest.sourceSurface ?? null,
          contextTag: selection.contextTag,
          campaignSlug: touch?.campaignSlug ?? null,
        },
      }),
    });
    if (persistence.status !== "created") {
      await client.query("ROLLBACK");
      if (persistence.status === "conflict") {
        return NextResponse.json({
          error: "Gift idempotency key was already used for a different Gift.",
          code: "GIFT_IDEMPOTENCY_CONFLICT",
        }, { status: 409 });
      }
      return successfulGiftResponse(persistence.gift, 200, attribution);
    }
    await client.query("COMMIT");
    return successfulGiftResponse(persistence.gift, 201, attribution);
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Mock Gift could not be saved." }, { status: 503 });
  } finally { client.release(); }
}
