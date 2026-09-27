import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  assertCreatorOwnsResource,
  isValidMediaReference,
  type CreatorContentVisibility,
  type CreatorTwinPermission,
} from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";
const visibilities: readonly string[] = ["PUBLIC", "SUBSCRIBER", "APP_ELIGIBLE", "SPECIFIC_RELATIONSHIP", "CREATOR_ONLY"];
const twinPermissions: readonly string[] = ["TWIN_ALLOWED", "HUMAN_ONLY"];
const mediaTypes = ["PHOTO", "VIDEO"];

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
  try {
    const existing = await getDb().query<{ creator_id: string }>(
      "SELECT creator_id FROM creator_content_items WHERE id = $1", [id],
    );
    if (!existing.rows[0]) return NextResponse.json({ error: "Content item not found." }, { status: 404 });
    assertCreatorOwnsResource(creatorId, existing.rows[0].creator_id);
    if (body.visibility === "SPECIFIC_RELATIONSHIP") {
      const target = await getDb().query(
        "SELECT id FROM relationships WHERE id = $1 AND creator_id = $2",
        [body.specificRelationshipId, creatorId],
      );
      if (!target.rows[0]) return NextResponse.json({ error: "Choose a relationship belonging to your Creator profile." }, { status: 400 });
    }
    await getDb().query(
      `UPDATE creator_content_items SET media_type=$1, media_reference=$2, caption=$3, teaser=$4,
        visibility=$5, twin_permission=$6, publication_state=$7, specific_relationship_id=$8, sort_order=$9, updated_at=now()
       WHERE id=$10 AND creator_id=$11`,
      [body.mediaType, body.mediaReference.trim(), body.caption.trim(), body.teaser.trim(), body.visibility,
        body.twinPermission, body.publicationState, body.specificRelationshipId, body.sortOrder, id, creatorId],
    );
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
    const existing = await getDb().query<{ creator_id: string }>(
      "SELECT creator_id FROM creator_content_items WHERE id = $1", [id],
    );
    if (!existing.rows[0]) return NextResponse.json({ error: "Content item not found." }, { status: 404 });
    assertCreatorOwnsResource(creatorId, existing.rows[0].creator_id);
    await getDb().query("DELETE FROM creator_content_items WHERE id = $1 AND creator_id = $2", [id, creatorId]);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Content item could not be removed." }, { status: 503 });
  }
}