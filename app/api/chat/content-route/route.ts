import { NextResponse } from "next/server";
import {
  accessErrorResponse,
  currentUserId,
  requireCreatorPreviewRelationshipForUser,
  requireSubscriberRelationshipForUser,
} from "@/lib/actor";
import { type ContentRoutingMediaType } from "@/lib/contentRouting";
import { routeCreatorMediaWithDemand } from "@/lib/contentRoutingRequest";

export const dynamic = "force-dynamic";

type RequestBody = {
  relationship?: unknown;
  requestedTheme?: unknown;
  requestedMediaType?: unknown;
  creatorPreview?: unknown;
};

export async function POST(request: Request) {
  let userId: string;
  try {
    userId = await currentUserId();
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json(
      { error: "Authentication unavailable." },
      { status: 503 },
    );
  }

  let body: RequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (body.creatorPreview !== undefined && typeof body.creatorPreview !== "boolean") {
    return NextResponse.json({ error: "Invalid preview mode." }, { status: 400 });
  }
  const relationshipSlug = typeof body.relationship === "string" ? body.relationship : "";
  const requestedTheme = typeof body.requestedTheme === "string" ? body.requestedTheme.trim() : "";
  const requestedMediaType = body.requestedMediaType as ContentRoutingMediaType;
  if (!requestedTheme || requestedTheme.length > 80 ||
      (requestedMediaType !== "PHOTO" && requestedMediaType !== "VIDEO")) {
    return NextResponse.json({ error: "Choose a theme and photo or video." }, { status: 400 });
  }

  try {
    const relationship = body.creatorPreview === true
      ? await requireCreatorPreviewRelationshipForUser(userId, relationshipSlug)
      : await requireSubscriberRelationshipForUser(userId, relationshipSlug);
    const result = await routeCreatorMediaWithDemand({
      creatorId: relationship.creatorId,
      relationshipId: relationship.id,
      subscriberId: relationship.subscriberId,
      requestedTheme,
      requestedMediaType,
      creatorPreview: body.creatorPreview === true,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    const accessError = accessErrorResponse(error);
    if (accessError) return accessError;
    console.error("Could not route Creator media.", error);
    return NextResponse.json(
      { error: "A shared moment could not be found right now." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
