import { NextResponse } from "next/server";
import { getPendingHumanReplies, getRecentResolvedReplies } from "@/lib/pendingHumanReplies";

export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const [replies, resolved] = await Promise.all([getPendingHumanReplies(), getRecentResolvedReplies()]);
    return NextResponse.json(
      { count: replies.length, replies, resolved },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    console.error("Could not load pending replies from persistent storage.");
    return NextResponse.json({ error: "Pending replies unavailable." }, { status: 503 });
  }
}