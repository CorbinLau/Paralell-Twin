import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { acquireChatTurn, releaseChatTurn } from "@/lib/chatBudget";
import { hasCanonConflict } from "@/lib/humanMemory";
import { getDb } from "@/lib/db";
import { getLiveMessages, persistCreatorRelationshipMessage } from "@/lib/conversation";
import { getRelationshipRhythmSummary } from "@/lib/relationshipEvents";

export const dynamic = "force-dynamic";

async function ownedRelationship(creatorId: string, relationshipId: string) {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(relationshipId)) return null;
  const result = await getDb().query<{
    id: string; creator_name: string; subscriber_name: string; stage: string;
  }>(
    `SELECT r.id, c.display_name AS creator_name, s.display_name AS subscriber_name, r.stage
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     JOIN subscribers s ON s.id = r.subscriber_id
     WHERE r.id = $1 AND r.creator_id = $2`,
    [relationshipId, creatorId],
  );
  return result.rows[0] ?? null;
}

export async function GET(_request: Request, { params }: { params: Promise<{ relationshipId: string }> }) {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  const { relationshipId } = await params;
  try {
    const relationship = await ownedRelationship(creatorId, relationshipId);
    if (!relationship) return NextResponse.json({ error: "Relationship not found." }, { status: 404 });
     const [messages, rhythm] = await Promise.all([
       getLiveMessages(relationship.id),
       getRelationshipRhythmSummary(getDb(), relationship.id, creatorId),
     ]);
    return NextResponse.json({
      relationship: {
        id: relationship.id,
        creatorName: relationship.creator_name,
        subscriberName: relationship.subscriber_name,
        stage: relationship.stage,
      },
      messages,
       rhythm,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Relationship conversation unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ relationshipId: string }> }) {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  const { relationshipId } = await params;
  let relationship;
  try {
    relationship = await ownedRelationship(creatorId, relationshipId);
  } catch {
    return NextResponse.json({ error: "Relationship conversation unavailable." }, { status: 503 });
  }
  if (!relationship) return NextResponse.json({ error: "Relationship not found." }, { status: 404 });

  let body: { message?: unknown; requestId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > 2000) {
    return NextResponse.json({ error: "Message must be between 1 and 2000 characters." }, { status: 400 });
  }
  if (typeof body.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId)) {
    return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
  }
  let lock: Awaited<ReturnType<typeof acquireChatTurn>>;
  try {
    lock = await acquireChatTurn(relationship.id);
  } catch {
    return NextResponse.json({ error: "Creator message could not be saved." }, { status: 503 });
  }
  if (!lock) {
    return NextResponse.json({ error: "Conversation is active; send your message after it settles." }, { status: 409 });
  }
  try {
    const canon = await getActiveCreatorCanon(creatorId);
    const messageRow = await persistCreatorRelationshipMessage(
      relationship.id,
      message,
      body.requestId,
      hasCanonConflict(message, canon) ? "canon_conflict" : "clear",
    );
    return NextResponse.json({ message: messageRow }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Creator message could not be saved." }, { status: 503 });
  } finally {
    await releaseChatTurn(lock, relationship.id);
  }
}