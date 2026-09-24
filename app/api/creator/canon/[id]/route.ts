import { NextResponse } from "next/server";
import { updateCreatorCanonItem } from "@/lib/creatorCanon";
import { accessErrorResponse, requireCreator } from "@/lib/actor";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    const response = accessErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const { id } = await params;
  if (!/^[a-z0-9-]{1,64}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid detail." }, { status: 400 });
  }
  let body: { content?: unknown; active?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body.content !== "string" || !body.content.trim() ||
      body.content.trim().length > 300 || typeof body.active !== "boolean") {
    return NextResponse.json({ error: "Write up to 300 characters and choose whether this detail is active." }, { status: 400 });
  }
  try {
    const item = await updateCreatorCanonItem(creatorId, id, body.content.trim(), body.active);
    if (!item) return NextResponse.json({ error: "Detail not found." }, { status: 404 });
    return NextResponse.json({ item }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not update Creator Canon item.");
    return NextResponse.json({ error: "Could not save this detail." }, { status: 503 });
  }
}