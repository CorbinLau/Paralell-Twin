import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";
const types = ["CASUAL", "WARM", "FLIRTY", "SUGGESTIVE"] as const;
const scopes = ["ALL_ELIGIBLE", "RELATIONSHIP_STAGE", "SPECIFIC_SUBSCRIBER", "HUMAN_ONLY"] as const;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) { return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 }); }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Media item not found." }, { status: 404 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const allowed = ["active", "twinDeliveryAllowed", "reuseAllowed", "intensity", "subscriberScope", "relationshipStage", "subscriberId"];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return NextResponse.json({ error: "Unknown media setting." }, { status: 400 });
  if (typeof body.active !== "boolean" || typeof body.twinDeliveryAllowed !== "boolean" ||
      typeof body.reuseAllowed !== "boolean" || !types.includes(body.intensity as typeof types[number]) ||
      !scopes.includes(body.subscriberScope as typeof scopes[number])) return NextResponse.json({ error: "Media settings are invalid." }, { status: 400 });
  if (body.subscriberScope === "HUMAN_ONLY" && body.twinDeliveryAllowed === true) return NextResponse.json({ error: "Human-only media cannot be enabled for Twin delivery." }, { status: 400 });
  if (body.subscriberScope === "RELATIONSHIP_STAGE" &&
      !["New", "Familiar", "Close", "Intimate"].includes(String(body.relationshipStage))) {
    return NextResponse.json({ error: "Choose a relationship stage." }, { status: 400 });
  }
  if (body.subscriberScope === "SPECIFIC_SUBSCRIBER" &&
      (typeof body.subscriberId !== "string" || body.subscriberId.length < 1 || body.subscriberId.length > 160)) {
    return NextResponse.json({ error: "Choose a Subscriber with a relationship to this Creator." }, { status: 400 });
  }
  if (body.subscriberScope !== "SPECIFIC_SUBSCRIBER" && body.subscriberId != null) {
    return NextResponse.json({ error: "A Subscriber can only be set for specific-subscriber scope." }, { status: 400 });
  }
  if (body.subscriberScope !== "RELATIONSHIP_STAGE" && body.relationshipStage != null) {
    return NextResponse.json({ error: "A relationship stage can only be set for stage scope." }, { status: 400 });
  }
  try {
    const db = getDb();
    if (body.subscriberScope === "SPECIFIC_SUBSCRIBER") {
      const relationship = await db.query(
        "SELECT 1 FROM relationships WHERE creator_id = $1 AND subscriber_id = $2",
        [creatorId, body.subscriberId],
      );
      if (!relationship.rows[0]) {
        return NextResponse.json({ error: "Choose a Subscriber with a relationship to this Creator." }, { status: 400 });
      }
    }
    const result = await db.query(`UPDATE creator_media_assets SET active=$1, twin_delivery_allowed=$2,
      reuse_allowed=$3, intensity=$4, subscriber_scope=$5, relationship_stage=$6, subscriber_id=$7, updated_at=now()
      WHERE id=$8::uuid AND creator_id=$9
      RETURNING id, media_type, internal_description, intensity, twin_delivery_allowed, reuse_allowed,
        subscriber_scope, relationship_stage, active, updated_at`, [
      body.active, body.twinDeliveryAllowed, body.reuseAllowed, body.intensity, body.subscriberScope,
      body.subscriberScope === "RELATIONSHIP_STAGE" ? body.relationshipStage : null,
      body.subscriberScope === "SPECIFIC_SUBSCRIBER" ? body.subscriberId : null, id, creatorId,
    ]);
    if (!result.rows[0]) return NextResponse.json({ error: "Media item not found." }, { status: 404 });
    return NextResponse.json({ media: result.rows[0] }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Media settings could not be saved." }, { status: 503 }); }
}