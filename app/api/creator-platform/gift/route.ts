import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, currentUserId, subscriberForUser } from "@/lib/actor";
import { buildMockGiftRecord } from "@/lib/creatorPlatform";
import { activeCreatorGiftOptions, isCreatorGiftMenuItemId } from "@/lib/creatorGiftMenuModel";
import { getCreatorGiftMenu } from "@/lib/creatorGiftMenuStore";
import {
  attributionKeyForRequest,
  latestCampaignTouch,
  recordCommercialEvent,
  setAttributionCookie,
} from "@/lib/creatorCommercialEvents";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const giftRequest = body as Record<string, unknown>;
  if (Object.keys(giftRequest).some((key) => !["slug", "giftId"].includes(key)) ||
      typeof giftRequest.slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(giftRequest.slug) ||
      !isCreatorGiftMenuItemId(giftRequest.giftId)) {
    return NextResponse.json({ error: "Choose an available Gift." }, { status: 400 });
  }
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
    const giftMenu = await getCreatorGiftMenu(String(row.creator_id), client);
    const selectedGift = activeCreatorGiftOptions(giftMenu.items).find((item) => item.id === giftRequest.giftId);
    if (!selectedGift) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "That Gift is no longer available." }, { status: 400 });
    }
    const gift = buildMockGiftRecord(
      String(row.creator_id),
      subscriber.subscriberId,
      typeof row.relationship_id === "string" ? row.relationship_id : null,
      selectedGift.id,
      selectedGift.amountCents,
    );
    await client.query(
      `INSERT INTO gift_events (id, creator_id, subscriber_id, relationship_id, gift_type, amount_cents, currency)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [randomUUID(), gift.creatorId, gift.subscriberId, gift.relationshipId,
        gift.giftType, gift.amountCents, gift.currency],
    );
    const touch = await latestCampaignTouch(client, gift.creatorId, attribution.key);
    await recordCommercialEvent(client, {
      id: randomUUID(),
      eventType: "GIFT_SENT",
      creatorId: gift.creatorId,
      attributionKey: attribution.key,
      subscriberId: gift.subscriberId,
      relationshipId: gift.relationshipId,
      touch,
      surface: "PUBLIC_PROFILE",
      details: { giftType: gift.giftType, amountCents: gift.amountCents, currency: gift.currency },
    });
    await client.query("COMMIT");
    const response = NextResponse.json({ sent: true, amountCents: gift.amountCents, noRealPayment: true }, { status: 201 });
    setAttributionCookie(response, attribution.key, attribution.shouldSetCookie);
    return response;
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Mock Gift could not be saved." }, { status: 503 });
  } finally { client.release(); }
}