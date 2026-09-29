import { NextResponse } from "next/server";
import { Readable } from "node:stream";
import { optionalCurrentUserId } from "@/lib/actor";
import { getDb } from "@/lib/db";
import {
  decideProtectedMediaAccess,
  protectedMediaNotFoundPayload,
  type ProtectedMediaActor,
} from "@/lib/protectedMedia";
import { getProtectedMediaStorage } from "@/lib/protectedMediaStorage";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type ProtectedMediaRow = {
  id: string;
  creator_id: string;
  content_item_id: string;
  storage_object_key: string;
  mime_type: string;
  size_bytes: number;
  visibility: "PUBLIC" | "SUBSCRIBER" | "APP_ELIGIBLE" | "SPECIFIC_RELATIONSHIP" | "CREATOR_ONLY";
  publication_state: string;
  deletion_requested_at: Date | null;
  specific_relationship_id: string | null;
  creator_publication_status: string | null;
};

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
    const mediaResult = await getDb().query<ProtectedMediaRow>(
      `SELECT pm.id, pm.creator_id, pm.content_item_id, pm.storage_object_key,
              pm.mime_type, pm.size_bytes, ci.visibility, ci.publication_state,
              ci.deletion_requested_at, ci.specific_relationship_id,
              cp.publication_status AS creator_publication_status
       FROM creator_protected_media pm
       JOIN creator_content_items ci
         ON ci.id = pm.content_item_id AND ci.creator_id = pm.creator_id
       JOIN creators c ON c.id = pm.creator_id
       LEFT JOIN creator_profiles cp ON cp.creator_id = c.id
       WHERE pm.id = $1`,
      [mediaId],
    );
    const row = mediaResult.rows[0];
    if (!row) return notFound();

    const userId = await optionalCurrentUserId();
    let actor: ProtectedMediaActor = {
      creatorId: null,
      subscriberId: null,
      relationshipId: null,
      subscriptions: [],
    };
    if (userId) {
      const actorResult = await getDb().query<{ creator_id: string | null; subscriber_id: string | null }>(
        "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
        [userId],
      );
      const link = actorResult.rows[0];
      if (link?.creator_id || link?.subscriber_id) {
        actor = {
          ...actor,
          creatorId: link.creator_id,
          subscriberId: link.subscriber_id,
        };
      }
      if (actor.subscriberId) {
        const [subscriptionResult, relationshipResult] = await Promise.all([
          getDb().query<{ creator_id: string; subscriber_id: string; status: string }>(
            `SELECT creator_id, subscriber_id, status FROM relationship_subscriptions
             WHERE creator_id = $1 AND subscriber_id = $2`,
            [row.creator_id, actor.subscriberId],
          ),
          getDb().query<{ id: string }>(
            "SELECT id FROM relationships WHERE creator_id = $1 AND subscriber_id = $2",
            [row.creator_id, actor.subscriberId],
          ),
        ]);
        actor = {
          ...actor,
          relationshipId: relationshipResult.rows[0]?.id ?? null,
          subscriptions: subscriptionResult.rows.map((subscription) => ({
            creatorId: subscription.creator_id,
            subscriberId: subscription.subscriber_id,
            status: subscription.status,
          })),
        };
      }
    }

    const decision = decideProtectedMediaAccess({
      creatorId: row.creator_id,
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
    if (!["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm"].includes(row.mime_type)) return notFound();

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
