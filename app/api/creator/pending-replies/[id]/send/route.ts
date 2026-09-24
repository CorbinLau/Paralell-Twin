import { NextResponse } from "next/server";
import { sendPendingHumanReply } from "@/lib/pendingHumanReplies";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Invalid reply ID." }, { status: 400 });
  }
  let body: { reply?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body.reply !== "string" || !body.reply.trim() || body.reply.length > 5000) {
    return NextResponse.json({ error: "Reply must be between 1 and 5000 characters." }, { status: 400 });
  }
  try {
    const result = await sendPendingHumanReply(id, body.reply);
    if (!result) return NextResponse.json({ error: "Already sent or no longer available. Refresh replies." }, { status: 409 });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not send the creator reply.");
    return NextResponse.json({ error: "Reply could not be sent. Please try again." }, { status: 503 });
  }
}