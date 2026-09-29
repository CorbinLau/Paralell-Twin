import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";
import {
  PROTECTED_MEDIA_MAX_BYTES,
  protectedMediaObjectKey,
  protectedMediaReference,
  sanitizeOriginalFilename,
  validateProtectedMedia,
} from "@/lib/protectedMedia";
import { getProtectedMediaStorage } from "@/lib/protectedMediaStorage";
import type { CreatorContentVisibility, CreatorTwinPermission } from "@/lib/creatorPlatform";
import {
  creatorMediaAccessModeRequiresFutureRouting,
  isCreatorMediaRoutingPermissionValid,
  parseCreatorMediaMetadata,
} from "@/lib/creatorMediaLibrary";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const visibilityValues: readonly CreatorContentVisibility[] = [
  "PUBLIC", "SUBSCRIBER", "APP_ELIGIBLE", "SPECIFIC_RELATIONSHIP", "CREATOR_ONLY",
];
const twinPermissionValues: readonly CreatorTwinPermission[] = ["TWIN_ALLOWED", "HUMAN_ONLY"];
const maximumFormBytes = PROTECTED_MEDIA_MAX_BYTES + 64 * 1024;
const allowedFields = new Set([
  "file", "mediaType", "caption", "teaser", "visibility", "twinPermission",
  "publicationState", "specificRelationshipId", "sortOrder", "theme", "accessMode",
  "ppvPriceCents", "routingStatus",
]);

function readText(form: FormData, key: string, fallback = ""): string | null {
  const values = form.getAll(key);
  if (values.length === 0) return fallback;
  return values.length === 1 && typeof values[0] === "string" ? values[0] : null;
}

export async function POST(request: Request) {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json(
      { error: "Creator access unavailable." },
      { status: 503 },
    );
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength && /^\d+$/.test(contentLength) && Number(contentLength) > maximumFormBytes) {
    return NextResponse.json({ error: "Choose a photo or video smaller than 10 MB." }, { status: 413 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Choose a photo or video to upload." }, { status: 400 });
  }
  for (const key of form.keys()) {
    if (!allowedFields.has(key)) return NextResponse.json({ error: "Invalid upload fields." }, { status: 400 });
  }

  const fileValues = form.getAll("file");
  const file = fileValues.length === 1 ? fileValues[0] : null;
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose one photo or video file." }, { status: 400 });
  }
  if (file.size > PROTECTED_MEDIA_MAX_BYTES || file.size < 1) {
    return NextResponse.json({ error: "Choose a photo or video smaller than 10 MB." }, { status: 413 });
  }

  const declaredMediaType = readText(form, "mediaType");
  const caption = readText(form, "caption");
  const teaser = readText(form, "teaser");
  const visibility = readText(form, "visibility");
  const twinPermission = readText(form, "twinPermission");
  const publicationState = readText(form, "publicationState");
  const specificRelationshipId = readText(form, "specificRelationshipId");
  const sortOrderValue = readText(form, "sortOrder", "0");
  const sortOrder = sortOrderValue === null ? Number.NaN : Number(sortOrderValue);
  const metadata = parseCreatorMediaMetadata({
    theme: readText(form, "theme"),
    accessMode: readText(form, "accessMode"),
    ppvPriceCents: readText(form, "ppvPriceCents"),
    routingStatus: readText(form, "routingStatus"),
  });

  if (
    (declaredMediaType !== "PHOTO" && declaredMediaType !== "VIDEO") ||
    caption === null || caption.length > 500 ||
    teaser === null || teaser.length > 500 ||
    visibility === null || !visibilityValues.includes(visibility as CreatorContentVisibility) ||
    twinPermission === null || !twinPermissionValues.includes(twinPermission as CreatorTwinPermission) ||
    publicationState === null || !["DRAFT", "PUBLISHED"].includes(publicationState) ||
    specificRelationshipId === null ||
    !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000 ||
    (visibility === "SPECIFIC_RELATIONSHIP" ? !specificRelationshipId : specificRelationshipId !== "")
  ) {
    return NextResponse.json({ error: "Check the content sharing and Twin permission settings." }, { status: 400 });
  }
  if (!metadata.ok) {
    return NextResponse.json({ error: "Check the media theme, access mode, price, and routing status." }, { status: 400 });
  }
  if (!isCreatorMediaRoutingPermissionValid({
    routingStatus: metadata.value.routingStatus,
    twinPermission: twinPermission as CreatorTwinPermission,
  })) {
    return NextResponse.json({
      error: "Allow your JUME to share this before making it ready for routing.",
    }, { status: 400 });
  }
  if (
    creatorMediaAccessModeRequiresFutureRouting(metadata.value.accessMode) &&
    (visibility !== "CREATOR_ONLY" || publicationState !== "DRAFT")
  ) {
    return NextResponse.json({ error: "That pilot access mode must remain private until Content Routing is implemented." }, { status: 400 });
  }

  if (visibility === "SPECIFIC_RELATIONSHIP") {
    try {
      const target = await getDb().query(
        "SELECT id FROM relationships WHERE id = $1 AND creator_id = $2",
        [specificRelationshipId, creatorId],
      );
      if (!target.rows[0]) {
        return NextResponse.json(
          { error: "Choose a relationship belonging to your Creator profile." },
          { status: 400 },
        );
      }
    } catch {
      return NextResponse.json({ error: "The relationship could not be checked." }, { status: 503 });
    }
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return NextResponse.json({ error: "The media could not be read." }, { status: 400 });
  }
  const validation = validateProtectedMedia(file.type, file.size, bytes);
  if (!validation.ok) {
    const message = validation.reason === "unsupported_mime_type"
      ? "Use a JPEG, PNG, WebP, MP4, or WebM file."
      : validation.reason === "invalid_size"
        ? "Choose a photo or video smaller than 10 MB."
        : "The media contents do not match the selected file type.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  if (validation.mediaType !== declaredMediaType) {
    return NextResponse.json({ error: "The selected media type does not match the uploaded file." }, { status: 400 });
  }

  const mediaId = randomUUID();
  const contentItemId = randomUUID();
  const storageObjectKey = protectedMediaObjectKey(mediaId, validation.mimeType);
  const filename = sanitizeOriginalFilename(file.name, validation.extension);
  const mediaReference = protectedMediaReference(mediaId);
  const storage = getProtectedMediaStorage();

  try {
    const upload = await storage.uploadFromBytes(storageObjectKey, Buffer.from(bytes));
    if (!upload.ok) {
      return NextResponse.json({ error: "Private media storage is temporarily unavailable." }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ error: "Private media storage is temporarily unavailable." }, { status: 503 });
  }

  const db = getDb();
  let client: PoolClient | null = null;
  let transactionStarted = false;
  try {
    client = await db.connect();
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query(
      `INSERT INTO creator_content_items
        (id, creator_id, media_type, media_reference, caption, teaser, visibility, twin_permission,
         publication_state, specific_relationship_id, sort_order, theme, access_mode,
         ppv_price_cents, routing_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        contentItemId, creatorId, validation.mediaType, mediaReference, caption.trim(), teaser.trim(),
        visibility, twinPermission, publicationState, specificRelationshipId || null, sortOrder,
        metadata.value.theme, metadata.value.accessMode, metadata.value.ppvPriceCents,
        metadata.value.routingStatus,
      ],
    );
    await client.query(
      `INSERT INTO creator_protected_media
        (id, creator_id, content_item_id, storage_object_key, media_type, mime_type, original_filename, size_bytes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [mediaId, creatorId, contentItemId, storageObjectKey, validation.mediaType,
        validation.mimeType, filename, bytes.byteLength],
    );
    await client.query("COMMIT");
    transactionStarted = false;
    return NextResponse.json({ id: contentItemId }, { status: 201 });
  } catch {
    if (client && transactionStarted) await client.query("ROLLBACK").catch(() => undefined);
    const cleanup = await storage.delete(storageObjectKey, { ignoreNotFound: true }).catch(() => null);
    if (!cleanup?.ok && process.env.NODE_ENV === "development") {
      console.warn("[protected-media-upload-cleanup]", { mediaId, cleanupFailed: true });
    }
    return NextResponse.json({ error: "The media could not be saved." }, { status: 503 });
  } finally {
    client?.release();
  }
}
