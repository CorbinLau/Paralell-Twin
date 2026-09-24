import { NextResponse } from "next/server";
import { getPendingHumanReplies } from "@/lib/pendingHumanReplies";

export const dynamic = "force-dynamic";

export function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const replies = getPendingHumanReplies().map(({ message, createdAt }) => ({
    message,
    createdAt,
  }));

  return NextResponse.json(
    { count: replies.length, replies },
    { headers: { "Cache-Control": "no-store" } },
  );
}