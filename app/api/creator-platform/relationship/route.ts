import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, currentUserId, subscriberForUser } from "@/lib/actor";
import {
  attributionKeyForRequest,
  latestCampaignTouch,
  recordCommercialEvent,
  setAttributionCookie,
} from "@/lib/creatorCommercialEvents";
import { isConversationReady } from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const isDevelopment = process.env.NODE_ENV === "development";
  return new NextResponse(null, {
    status: isDevelopment ? 204 : 405,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (Object.keys(body).some((key) => key !== "slug") || typeof body.slug !== "string" ||
      !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.slug)) return NextResponse.json({ error: "Creator not found." }, { status: 400 });
  const subscriber = await subscriberForUser(userId);
  if (!subscriber) return NextResponse.json({ error: "Subscriber access is not linked to this account." }, { status: 403 });
  const attribution = attributionKeyForRequest(request);
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    const creator = await client.query(
      `SELECT c.id FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       WHERE c.slug = $1 AND p.publication_status = 'PUBLISHED'`,
      [body.slug],
    );
    if (!creator.rows[0]) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Creator not found." }, { status: 404 });
    }
    if (subscriber.developmentPreview) {
      await client.query(
        `INSERT INTO subscribers (id, display_name) VALUES ($1, 'Development review subscriber')
         ON CONFLICT (id) DO NOTHING`,
        [subscriber.subscriberId],
      );
    }
    const creatorId = String((creator.rows[0] as { id: string }).id);
    const personas = await client.query<{ active: boolean }>(
      "SELECT active FROM creator_personas WHERE creator_id = $1",
      [creatorId],
    );
    if (!isConversationReady("PUBLISHED", personas.rows)) {
      await client.query("ROLLBACK");
      return NextResponse.json({
        error: "At least one active Persona is required before conversations can be opened.",
        code: "ACTIVE_PERSONA_REQUIRED",
      }, { status: 409 });
    }
    const relationshipResult = await client.query(
      `INSERT INTO relationships (id, creator_id, subscriber_id, stage)
       VALUES ($1,$2,$3,'New') ON CONFLICT (creator_id, subscriber_id) DO NOTHING
       RETURNING id`,
      [randomUUID(), creatorId, subscriber.subscriberId],
    );
    const relationship = relationshipResult.rows[0] as { id: string } | undefined;
    if (relationship) {
      const touch = await latestCampaignTouch(client, creatorId, attribution.key);
      await recordCommercialEvent(client, {
        id: randomUUID(),
        eventType: "RELATIONSHIP_START",
        creatorId,
        attributionKey: attribution.key,
        subscriberId: subscriber.subscriberId,
        relationshipId: relationship.id,
        touch,
        surface: "PUBLIC_PROFILE",
        details: { developmentPreview: subscriber.developmentPreview },
      });
    }
    await client.query("COMMIT");
    const response = NextResponse.json({ ready: true, developmentPreview: subscriber.developmentPreview });
    setAttributionCookie(response, attribution.key, attribution.shouldSetCookie);
    return response;
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Conversation could not be opened." }, { status: 503 });
  } finally { client.release(); }
}