import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  assertCreatorOwnsResource,
  isValidMediaReference,
  type CreatorContentVisibility,
  type CreatorTwinPermission,
} from "@/lib/creatorPlatform";
import {
  creatorMediaAccessModeRequiresFutureRouting,
  isCreatorMediaRoutingPermissionValid,
  parseCreatorMediaMetadata,
} from "@/lib/creatorMediaLibrary";
import { getDb } from "@/lib/db";
import {
  isProtectedMediaContentTypeCompatible,
  protectedMediaIdFromReference,
} from "@/lib/protectedMedia";
import {
  deleteProtectedMediaWithRevocationFirst,
  type ProtectedMediaDeletionTarget,
} from "@/lib/protectedMediaDeletion";
import { getProtectedMediaStorage } from "@/lib/protectedMediaStorage";

export const dynamic = "force-dynamic";
const visibilities: readonly string[] = ["PUBLIC", "SUBSCRIBER", "APP_ELIGIBLE", "SPECIFIC_RELATIONSHIP", "CREATOR_ONLY"];
const twinPermissions: readonly string[] = ["TWIN_ALLOWED", "HUMAN_ONLY"];
const mediaTypes = ["PHOTO", "VIDEO"];

async function persistDeletionIntent(
  contentItemId: string,
  creatorId: string,
): Promise<ProtectedMediaDeletionTarget | null> {
  const client = await getDb().connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    const target = await client.query<{ storage_object_key: string | null }>(
      `SELECT pm.storage_object_key
       FROM creator_content_items i
       LEFT JOIN creator_protected_media pm
         ON pm.content_item_id = i.id AND pm.creator_id = i.creator_id
       WHERE i.id = $1 AND i.creator_id = $2
       FOR UPDATE OF i`,
      [contentItemId, creatorId],
    );
    if (!target.rows[0]) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return null;
    }
    await client.query(
      `UPDATE creator_content_items
       SET deletion_requested_at = COALESCE(deletion_requested_at, now()),
           publication_state = 'DRAFT', routing_status = 'INACTIVE', updated_at = now()
       WHERE id = $1 AND creator_id = $2`,
      [contentItemId, creatorId],
    );
    await client.query("COMMIT");
    transactionStarted = false;
    return { storageObjectKey: target.rows[0].storage_object_key };
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (Object.keys(body).some((key) => ![
    "mediaType", "mediaReference", "caption", "teaser", "visibility",
    "twinPermission", "publicationState", "specificRelationshipId", "sortOrder",
    "theme", "accessMode", "ppvPriceCents", "routingStatus",
  ].includes(key)) ||
      !mediaTypes.includes(String(body.mediaType)) || typeof body.mediaReference !== "string" || !isValidMediaReference(body.mediaReference) ||
      typeof body.caption !== "string" || body.caption.length > 500 || typeof body.teaser !== "string" || body.teaser.length > 500 ||
      !visibilities.includes(String(body.visibility)) || !twinPermissions.includes(String(body.twinPermission)) ||
      !["DRAFT", "PUBLISHED"].includes(String(body.publicationState)) ||
      !Number.isInteger(body.sortOrder) || Number(body.sortOrder) < 0 || Number(body.sortOrder) > 10000 ||
      (body.visibility === "SPECIFIC_RELATIONSHIP"
        ? typeof body.specificRelationshipId !== "string" || !body.specificRelationshipId
        : body.specificRelationshipId !== null)) {
    return NextResponse.json({ error: "Check the content sharing and Twin permission settings." }, { status: 400 });
  }
  const metadata = parseCreatorMediaMetadata({
    theme: body.theme,
    accessMode: body.accessMode,
    ppvPriceCents: body.ppvPriceCents,
    routingStatus: body.routingStatus,
  });
  if (!metadata.ok) {
    return NextResponse.json({ error: "Check the media theme, access mode, price, and routing status." }, { status: 400 });
  }
  if (!isCreatorMediaRoutingPermissionValid({
    routingStatus: metadata.value.routingStatus,
    twinPermission: body.twinPermission as CreatorTwinPermission,
  })) {
    return NextResponse.json({
      error: "Allow your JUME to share this before making it ready for routing.",
    }, { status: 400 });
  }
  if (
    creatorMediaAccessModeRequiresFutureRouting(metadata.value.accessMode) &&
    (body.visibility !== "CREATOR_ONLY" || body.publicationState !== "DRAFT")
  ) {
    return NextResponse.json({ error: "That pilot access mode must remain private until Content Routing is implemented." }, { status: 400 });
  }
  try {
    const existing = await getDb().query<{
      creator_id: string;
      protected_media_id: string | null;
      protected_media_type: string | null;
      deletion_requested_at: Date | null;
    }>(
      `SELECT i.creator_id, i.deletion_requested_at, pm.id AS protected_media_id,
              pm.media_type AS protected_media_type
       FROM creator_content_items i
       LEFT JOIN creator_protected_media pm ON pm.content_item_id = i.id AND pm.creator_id = i.creator_id
       WHERE i.id = $1`,
      [id],
    );
    if (!existing.rows[0]) return NextResponse.json({ error: "Content item not found." }, { status: 404 });
    assertCreatorOwnsResource(creatorId, existing.rows[0].creator_id);
    if (existing.rows[0].deletion_requested_at !== null) {
      return NextResponse.json({ error: "Content item is being removed." }, { status: 409 });
    }
    const existingProtectedId = existing.rows[0].protected_media_id;
    const requestedProtectedId = protectedMediaIdFromReference(body.mediaReference);
    if (
      (existingProtectedId && requestedProtectedId !== existingProtectedId) ||
      (!existingProtectedId && requestedProtectedId !== null)
    ) {
      return NextResponse.json({ error: "Uploaded media references cannot be changed here." }, { status: 400 });
    }
    if (!isProtectedMediaContentTypeCompatible(
      String(body.mediaType),
      existingProtectedId,
      existing.rows[0].protected_media_type,
    )) {
      return NextResponse.json({ error: "Uploaded media type cannot be changed." }, { status: 400 });
    }
    if (metadata.value.routingStatus === "READY_FOR_ROUTING" && !existingProtectedId) {
      return NextResponse.json({ error: "Upload a private media file before making it ready for routing." }, { status: 400 });
    }
    if (body.visibility === "SPECIFIC_RELATIONSHIP") {
      const target = await getDb().query(
        "SELECT id FROM relationships WHERE id = $1 AND creator_id = $2",
        [body.specificRelationshipId, creatorId],
      );
      if (!target.rows[0]) return NextResponse.json({ error: "Choose a relationship belonging to your Creator profile." }, { status: 400 });
    }
    const saved = await getDb().query(
      `UPDATE creator_content_items SET media_type=$1, media_reference=$2, caption=$3, teaser=$4,
        visibility=$5, twin_permission=$6, publication_state=$7, specific_relationship_id=$8,
        sort_order=$9, theme=$10, access_mode=$11, ppv_price_cents=$12, routing_status=$13,
        updated_at=now()
       WHERE id=$14 AND creator_id=$15 AND deletion_requested_at IS NULL`,
      [body.mediaType, body.mediaReference.trim(), body.caption.trim(), body.teaser.trim(), body.visibility,
        body.twinPermission, body.publicationState, body.specificRelationshipId, body.sortOrder,
        metadata.value.theme, metadata.value.accessMode, metadata.value.ppvPriceCents,
        metadata.value.routingStatus, id, creatorId],
    );
    if (saved.rowCount !== 1) {
      return NextResponse.json({ error: "Content item is being removed." }, { status: 409 });
    }
    return NextResponse.json({ saved: true });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Content item could not be saved." }, { status: 503 });
  }
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  const { id } = await context.params;
  try {
    const result = await deleteProtectedMediaWithRevocationFirst({
      persistDeletionIntent: () => persistDeletionIntent(id, creatorId),
      deleteStorageObject: async (storageObjectKey) => {
        const removal = await getProtectedMediaStorage().delete(
          storageObjectKey,
          { ignoreNotFound: true },
        );
        return removal.ok;
      },
      deleteContentRow: async () => {
        await getDb().query(
          `DELETE FROM creator_content_items
           WHERE id = $1 AND creator_id = $2 AND deletion_requested_at IS NOT NULL`,
          [id, creatorId],
        );
      },
    });
    if (result.status === "not_found") {
      return NextResponse.json({ error: "Content item not found." }, { status: 404 });
    }
    if (result.status === "storage_failed") {
      return NextResponse.json({
        error: "Private media storage is temporarily unavailable.",
        retryable: true,
      }, { status: 503 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({
      error: "Content item could not be removed.",
      retryable: true,
    }, { status: 503 });
  }
}
