import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, currentUserId, subscriberForUser } from "@/lib/actor";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (Object.keys(body).some((key) => key !== "slug") || typeof body.slug !== "string" ||
      !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.slug)) {
    return NextResponse.json({ error: "Creator not found." }, { status: 400 });
  }
  const subscriber = await subscriberForUser(userId);
  if (!subscriber) return NextResponse.json({ error: "Subscriber access is not linked to this account." }, { status: 403 });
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
    await client.query(
      `INSERT INTO relationships (id, creator_id, subscriber_id, stage)
       VALUES ($1,$2,$3,'New') ON CONFLICT (creator_id, subscriber_id) DO NOTHING`,
      [relationshipId, creator.id, subscriber.subscriberId],
    );
    const relationship = await client.query(
      "SELECT id FROM relationships WHERE creator_id = $1 AND subscriber_id = $2",
      [creator.id, subscriber.subscriberId],
    );
    const persistedRelationshipId = (relationship.rows[0] as { id: string }).id;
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
      [randomUUID(), creator.id, subscriber.subscriberId, persistedRelationshipId, creator.monthly_price_cents, creator.currency],
    );
    await client.query("COMMIT");
    return NextResponse.json({
      subscribed: true, noRealPayment: true, developmentPreview: subscriber.developmentPreview,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Mock subscription could not be saved." }, { status: 503 });
  } finally { client.release(); }
}