import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDb } from "../lib/db";

const dbAvailable = Boolean(process.env.DATABASE_URL);

test("Smart Media Library metadata persists with Creator scope and monotonic routing revocation", {
  skip: !dbAvailable
    ? "DATABASE_URL is not configured; a disposable migrated Development database was not confirmed"
    : false,
}, async () => {
  const db = getDb();
  const suffix = randomUUID();
  const creatorId = `media-pilot-creator-${suffix}`;
  const otherCreatorId = `media-pilot-other-${suffix}`;
  const contentId = randomUUID();
  const mediaId = randomUUID();

  try {
    await db.query(
      `INSERT INTO creators (id, display_name, slug)
       VALUES ($1, 'Media Pilot Creator', $2), ($3, 'Media Pilot Other', $4)`,
      [creatorId, `media-pilot-${suffix}`, otherCreatorId, `media-pilot-other-${suffix}`],
    );
    await db.query(
      `INSERT INTO creator_content_items
        (id, creator_id, media_type, media_reference, visibility, publication_state,
         theme, access_mode, ppv_price_cents, routing_status)
       VALUES ($1, $2, 'VIDEO', $3, 'CREATOR_ONLY', 'DRAFT',
         'studio', 'SUBSCRIBER_PPV', 799, 'READY_FOR_ROUTING')`,
      [contentId, creatorId, `/api/media/${mediaId}`],
    );
    await db.query(
      `INSERT INTO creator_protected_media
        (id, creator_id, content_item_id, storage_object_key, media_type, mime_type,
         original_filename, size_bytes)
       VALUES ($1, $2, $3, $4, 'VIDEO', 'video/mp4', 'pilot.mp4', 12)`,
      [mediaId, creatorId, contentId, `protected-creator-content/${mediaId}.mp4`],
    );

    const stored = await db.query<{
      theme: string;
      access_mode: string;
      ppv_price_cents: number;
      routing_status: string;
      media_type: string;
    }>(
      `SELECT theme, access_mode, ppv_price_cents, routing_status, media_type
       FROM creator_content_items WHERE id = $1 AND creator_id = $2`,
      [contentId, creatorId],
    );
    assert.deepEqual(stored.rows[0], {
      theme: "studio",
      access_mode: "SUBSCRIBER_PPV",
      ppv_price_cents: 799,
      routing_status: "READY_FOR_ROUTING",
      media_type: "VIDEO",
    });

    const foreignUpdate = await db.query(
      `UPDATE creator_content_items SET theme = 'stolen'
       WHERE id = $1 AND creator_id = $2`,
      [contentId, otherCreatorId],
    );
    assert.equal(foreignUpdate.rowCount, 0);

    const revoked = await db.query<{ routing_status: string; deletion_requested_at: Date | null }>(
      `UPDATE creator_content_items
       SET deletion_requested_at = now(), publication_state = 'DRAFT', routing_status = 'INACTIVE'
       WHERE id = $1 AND creator_id = $2
       RETURNING routing_status, deletion_requested_at`,
      [contentId, creatorId],
    );
    assert.equal(revoked.rows[0].routing_status, "INACTIVE");
    assert.ok(revoked.rows[0].deletion_requested_at);
  } finally {
    await db.query("DELETE FROM creators WHERE id = ANY($1::text[])", [[creatorId, otherCreatorId]]).catch(() => undefined);
  }
});
