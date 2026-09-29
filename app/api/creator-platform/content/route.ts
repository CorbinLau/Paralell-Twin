import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  isValidMediaReference,
  type CreatorContentVisibility,
  type CreatorTwinPermission,
} from "@/lib/creatorPlatform";
import {
  creatorMediaAccessModeRequiresFutureRouting,
  isCreatorMediaRoutable,
  parseCreatorMediaMetadata,
} from "@/lib/creatorMediaLibrary";
import { getDb } from "@/lib/db";
import { protectedMediaIdFromReference, protectedMediaReference } from "@/lib/protectedMedia";

export const dynamic = "force-dynamic";
const visibilities: readonly string[] = ["PUBLIC", "SUBSCRIBER", "APP_ELIGIBLE", "SPECIFIC_RELATIONSHIP", "CREATOR_ONLY"];
const twinPermissions: readonly string[] = ["TWIN_ALLOWED", "HUMAN_ONLY"];
const mediaTypes = ["PHOTO", "VIDEO"];

type ContentBody = {
  mediaType: "PHOTO" | "VIDEO";
  mediaReference: string;
  caption: string;
  teaser: string;
  visibility: CreatorContentVisibility;
  twinPermission: CreatorTwinPermission;
  publicationState: "DRAFT" | "PUBLISHED";
  specificRelationshipId: string | null;
  sortOrder: number;
  theme: string;
  accessMode: string;
  ppvPriceCents: number | null;
  routingStatus: string;
};

function validate(body: Record<string, unknown>): body is ContentBody {
  return Object.keys(body).every((key) => [
    "mediaType", "mediaReference", "caption", "teaser", "visibility", "twinPermission",
    "publicationState", "specificRelationshipId", "sortOrder", "theme", "accessMode",
    "ppvPriceCents", "routingStatus",
  ].includes(key)) &&
    mediaTypes.includes(String(body.mediaType)) &&
    typeof body.mediaReference === "string" && isValidMediaReference(body.mediaReference) &&
      protectedMediaIdFromReference(body.mediaReference) === null &&
     typeof body.caption === "string" && body.caption.length <= 500 &&
    typeof body.teaser === "string" && body.teaser.length <= 500 &&
    visibilities.includes(String(body.visibility)) &&
     twinPermissions.includes(String(body.twinPermission)) &&
    ["DRAFT", "PUBLISHED"].includes(String(body.publicationState)) &&
    Number.isInteger(body.sortOrder) && Number(body.sortOrder) >= 0 && Number(body.sortOrder) <= 10000 &&
    (body.visibility === "SPECIFIC_RELATIONSHIP"
      ? typeof body.specificRelationshipId === "string" && body.specificRelationshipId.length > 0
      : body.specificRelationshipId === null);
}

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const [items, relationships] = await Promise.all([
      getDb().query(
        `SELECT i.id, i.media_type, i.media_reference, i.caption, i.teaser, i.visibility,
                i.twin_permission, i.publication_state, i.deletion_requested_at,
                i.theme, i.access_mode, i.ppv_price_cents, i.routing_status,
                i.specific_relationship_id, i.sort_order, i.created_at, i.updated_at,
                pm.id AS protected_media_id
         FROM creator_content_items i
         LEFT JOIN creator_protected_media pm
           ON pm.content_item_id = i.id AND pm.creator_id = i.creator_id
         WHERE i.creator_id = $1
         ORDER BY i.sort_order, i.created_at DESC LIMIT 200`,
        [creatorId],
      ),
      getDb().query(
        `SELECT r.id, s.display_name AS subscriber_name, c.slug
         FROM relationships r JOIN subscribers s ON s.id = r.subscriber_id
         JOIN creators c ON c.id = r.creator_id WHERE r.creator_id = $1
         ORDER BY s.display_name LIMIT 500`,
        [creatorId],
      ),
    ]);
    return NextResponse.json({
      items: items.rows.map((row) => {
        const item = row as Record<string, unknown>;
        const protectedMediaId = item.protected_media_id == null ? null : String(item.protected_media_id);
        return {
          id: item.id, mediaType: item.media_type,
          mediaReference: protectedMediaId
            ? protectedMediaReference(protectedMediaId)
            : item.media_reference,
          caption: item.caption, teaser: item.teaser, visibility: item.visibility,
          twinPermission: item.twin_permission,
          publicationState: item.publication_state, specificRelationshipId: item.specific_relationship_id,
          theme: item.theme, accessMode: item.access_mode, ppvPriceCents: item.ppv_price_cents,
          routingStatus: item.routing_status,
          routable: isCreatorMediaRoutable({
            routingStatus: item.routing_status === "READY_FOR_ROUTING" ? "READY_FOR_ROUTING" : "INACTIVE",
            deletionRequestedAt: item.deletion_requested_at as Date | string | null,
            hasProtectedMedia: protectedMediaId !== null,
          }),
          deletionRequested: item.deletion_requested_at !== null,
          sortOrder: item.sort_order, createdAt: item.created_at,
        };
      }),
      relationships: relationships.rows.map((row) => {
        const item = row as Record<string, unknown>;
        return { id: item.id, subscriberName: item.subscriber_name, slug: item.slug };
      }),
      storageConnected: true,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator content unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (!validate(body)) return NextResponse.json({ error: "Check the content sharing and Twin permission settings." }, { status: 400 });
  const metadata = parseCreatorMediaMetadata(body);
  if (!metadata.ok) return NextResponse.json({ error: "Check the media theme, access mode, price, and routing status." }, { status: 400 });
  if (metadata.value.routingStatus === "READY_FOR_ROUTING") {
    return NextResponse.json({ error: "Upload a private media file before making it ready for routing." }, { status: 400 });
  }
  if (
    creatorMediaAccessModeRequiresFutureRouting(metadata.value.accessMode) &&
    (body.visibility !== "CREATOR_ONLY" || body.publicationState !== "DRAFT")
  ) {
    return NextResponse.json({ error: "That pilot access mode must remain private until Content Routing is implemented." }, { status: 400 });
  }
  try {
    if (body.visibility === "SPECIFIC_RELATIONSHIP") {
      const target = await getDb().query(
        "SELECT id FROM relationships WHERE id = $1 AND creator_id = $2",
        [body.specificRelationshipId, creatorId],
      );
      if (!target.rows[0]) return NextResponse.json({ error: "Choose a relationship belonging to your Creator profile." }, { status: 400 });
    }
    const id = randomUUID();
    await getDb().query(
      `INSERT INTO creator_content_items
        (id, creator_id, media_type, media_reference, caption, teaser, visibility, twin_permission,
         publication_state, specific_relationship_id, sort_order, theme, access_mode,
         ppv_price_cents, routing_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [id, creatorId, body.mediaType, body.mediaReference.trim(), body.caption.trim(),
        body.teaser.trim(), body.visibility, body.twinPermission, body.publicationState,
        body.specificRelationshipId, body.sortOrder, metadata.value.theme, metadata.value.accessMode,
        metadata.value.ppvPriceCents, metadata.value.routingStatus],
    );
    return NextResponse.json({ id }, { status: 201 });
  } catch { return NextResponse.json({ error: "Content item could not be saved." }, { status: 503 }); }
}
