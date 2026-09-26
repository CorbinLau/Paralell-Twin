import { NextResponse } from "next/server";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { getPendingHumanReplies, getRecentResolvedReplies } from "@/lib/pendingHumanReplies";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";
import { getCreatorActivitySummary } from "@/lib/relationshipContinuityStore";

export const dynamic = "force-dynamic";

export async function GET() {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    const response = accessErrorResponse(error);
    if (response) return response;
    throw error;
  }
  try {
    const [replies, resolved, canon, activity] = await Promise.all([
      getPendingHumanReplies(creatorId),
      getRecentResolvedReplies(creatorId),
      getActiveCreatorCanon(creatorId),
      getCreatorActivitySummary(getDb(), creatorId),
    ]);
    return NextResponse.json(
      { count: replies.length, replies, resolved, activity, creatorDisplayName: canon.name },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    console.error("Could not load pending replies from persistent storage.");
    return NextResponse.json({ error: "Pending replies unavailable." }, { status: 503 });
  }
}