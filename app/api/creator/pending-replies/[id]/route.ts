import { NextResponse } from "next/server";
import { savePendingHumanReplyDraft } from "@/lib/pendingHumanReplies";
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
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid reply ID." }, { status: 400 });
  }

  let body: { draftReply?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const draftReply = typeof body.draftReply === "string" ? body.draftReply.trim() : "";
  if (!draftReply || draftReply.length > 5000) {
    return NextResponse.json({ error: "Draft must be between 1 and 5000 characters." }, { status: 400 });
  }

  try {
    const reply = await savePendingHumanReplyDraft(creatorId, id, draftReply);
    if (!reply) return NextResponse.json({ error: "Pending reply not found." }, { status: 404 });
    return NextResponse.json({ reply }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not save a creator draft to persistent storage.");
    return NextResponse.json({ error: "Draft could not be saved. Please try again." }, { status: 503 });
  }
}