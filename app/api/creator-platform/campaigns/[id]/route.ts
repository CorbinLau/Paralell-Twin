import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (Object.keys(body).length !== 1 || typeof body.active !== "boolean") {
    return NextResponse.json({ error: "Choose whether this invite link is active." }, { status: 400 });
  }
  try {
    const result = await getDb().query(
      `UPDATE creator_campaigns SET status = $3, updated_at = now()
       WHERE id = $1 AND creator_id = $2 RETURNING id, status`,
      [id, creatorId, body.active ? "ACTIVE" : "DISABLED"],
    );
    if (!result.rows[0]) return NextResponse.json({ error: "Campaign not found." }, { status: 404 });
    return NextResponse.json({ active: (result.rows[0] as { status: string }).status === "ACTIVE" });
  } catch {
    return NextResponse.json({ error: "The invite link status could not be changed." }, { status: 503 });
  }
}