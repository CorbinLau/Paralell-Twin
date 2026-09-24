import { NextResponse } from "next/server";
import { getLiveMessages } from "@/lib/conversation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const messages = await getLiveMessages();
    return NextResponse.json({ messages }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not load persistent conversation messages.");
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
}