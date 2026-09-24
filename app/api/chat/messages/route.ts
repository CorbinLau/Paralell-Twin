import { NextResponse } from "next/server";
import { getLiveMessages } from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [messages, canon] = await Promise.all([getLiveMessages(), getActiveCreatorCanon()]);
    return NextResponse.json({ messages, creatorDisplayName: canon.name }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not load persistent conversation messages.");
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
}