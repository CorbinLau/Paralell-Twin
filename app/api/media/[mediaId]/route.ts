import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { optionalCurrentUserId } from "@/lib/actor";
import {
  getProtectedMediaActor,
  getProtectedMediaRecord,
  type ProtectedMediaRow,
} from "@/lib/protectedMediaAccessStore";
import {
  decideProtectedMediaAccess,
  protectedMediaNotFoundPayload,
} from "@/lib/protectedMedia";
import { getProtectedMediaStorage } from "@/lib/protectedMediaStorage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const notFound = () => NextResponse.json(
  protectedMediaNotFoundPayload(),
  { status: 404, headers: { "Cache-Control": "private, no-store" } },
);

function auditAccess(
  row: ProtectedMediaRow,
  actorType: string,
  decision: { allowed: boolean; reasonCode: string },
) {
  if (process.env.NODE_ENV !== "development") return;
  console.info("[protected-media-access]", {
    mediaId: row.id,
    actorType,
    creatorId: row.creator_id,
    contentItemId: row.content_item_id,
    decision: decision.allowed ? "allowed" : "denied",
    reasonCode: decision.reasonCode,
    timestamp: new Date().toISOString(),
  });
}

export async function GET(_request: Request, context: { params: Promise<{ mediaId: string }> }) {
  const { mediaId } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(mediaId)) {
    return notFound();
  }

  try {
    const row = await getProtectedMediaRecord(mediaId);
    if (!row) return notFound();

    const userId = await optionalCurrentUserId();
    const actor = await getProtectedMediaActor(userId, row.creator_id);

    const decision = decideProtectedMediaAccess({
      creatorId: row.creator_id,
      mediaType: row.media_type, twinPermission: row.twin_permission, routingStatus: row.routing_status,
      voiceDeliveryAvailable: row.voice_delivery_available,
      visibility: row.visibility,
      publicationState: row.publication_state,
      deletionRequestedAt: row.deletion_requested_at,
      creatorPublicationStatus: row.creator_publication_status,
      specificRelationshipId: row.specific_relationship_id,
    }, actor);
    const actorType = actor.creatorId === row.creator_id
      ? "CREATOR"
      : actor.subscriberId
        ? "SUBSCRIBER"
        : userId
          ? "OTHER_AUTHENTICATED"
          : "ANONYMOUS";
    auditAccess(row, actorType, decision);
    if (!decision.allowed) return notFound();
    if (!["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "audio/wav"].includes(row.mime_type)) return notFound();

    const objectStream = getProtectedMediaStorage().downloadAsStream(row.storage_object_key);
    if (process.env.NODE_ENV === "development") {
      objectStream.on("error", () => {
        console.warn("[protected-media-stream-error]", {
          mediaId: row.id,
          timestamp: new Date().toISOString(),
        });
      });
    }
    const body = Readable.toWeb(objectStream) as unknown as ReadableStream<Uint8Array>;
    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": row.mime_type,
        "Content-Length": String(row.size_bytes),
        "Content-Disposition": "inline; filename=\"creator-media\"",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "Cross-Origin-Resource-Policy": "same-origin",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Media is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
