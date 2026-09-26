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
      !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.slug)) return NextResponse.json({ error: "Creator not found." }, { status: 400 });
  const subscriber = await subscriberForUser(userId);
  if (!subscriber) return NextResponse.json({ error: "Subscriber access is not linked to this account." }, { status: 403 });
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
    await client.query(
      `INSERT INTO relationships (id, creator_id, subscriber_id, stage)
       VALUES ($1,$2,$3,'New') ON CONFLICT (creator_id, subscriber_id) DO NOTHING`,
      [randomUUID(), (creator.rows[0] as { id: string }).id, subscriber.subscriberId],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ready: true, developmentPreview: subscriber.developmentPreview });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Conversation could not be opened." }, { status: 503 });
  } finally { client.release(); }
}