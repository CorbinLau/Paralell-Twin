import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getDb } from "../lib/db";

const dbAvailable = Boolean(process.env.DATABASE_URL);

test("F-05 database lifecycle preserves tenant scope and cascades protected metadata", {
  skip: !dbAvailable
    ? "DATABASE_URL is not configured; disposable Development database is unavailable"
    : false,
}, async () => {
  const db = getDb();
  const suffix = randomUUID();
  const creatorId = `f05-creator-${suffix}`;
  const otherCreatorId = `f05-other-${suffix}`;
  const contentId = randomUUID();
  const mediaId = randomUUID();

  try {
    await db.query(
      `INSERT INTO creators (id, display_name, slug)
       VALUES ($1, 'F-05 Creator', $2), ($3, 'F-05 Other', $4)`,
      [creatorId, `f05-${suffix}`, otherCreatorId, `f05-other-${suffix}`],
    );
    await db.query(
      `INSERT INTO creator_content_items
        (id, creator_id, media_type, media_reference, publication_state)
       VALUES ($1, $2, 'PHOTO', $3, 'PUBLISHED')`,
      [contentId, creatorId, `/api/media/${mediaId}`],
    );
    await db.query(
      `INSERT INTO creator_protected_media
        (id, creator_id, content_item_id, storage_object_key, media_type, mime_type, original_filename, size_bytes)
       VALUES ($1, $2, $3, $4, 'PHOTO', 'image/png', 'f05.png', 8)`,
      [mediaId, creatorId, contentId, `protected-creator-content/${mediaId}.png`],
    );

    const foreignRevocation = await db.query(
      `UPDATE creator_content_items
       SET deletion_requested_at = now(), publication_state = 'DRAFT'
       WHERE id = $1 AND creator_id = $2`,
      [contentId, otherCreatorId],
    );
    assert.equal(foreignRevocation.rowCount, 0);

    const revocation = await db.query<{ publication_state: string; deletion_requested_at: Date | null }>(
      `UPDATE creator_content_items
       SET deletion_requested_at = now(), publication_state = 'DRAFT'
       WHERE id = $1 AND creator_id = $2
       RETURNING publication_state, deletion_requested_at`,
      [contentId, creatorId],
    );
    assert.equal(revocation.rows[0].publication_state, "DRAFT");
    assert.ok(revocation.rows[0].deletion_requested_at);
    assert.equal((await db.query(
      "SELECT id FROM creator_protected_media WHERE id = $1 AND creator_id = $2",
      [mediaId, creatorId],
    )).rowCount, 1);

    await db.query(
      `DELETE FROM creator_content_items
       WHERE id = $1 AND creator_id = $2 AND deletion_requested_at IS NOT NULL`,
      [contentId, creatorId],
    );
    assert.equal((await db.query(
      "SELECT id FROM creator_protected_media WHERE id = $1",
      [mediaId],
    )).rowCount, 0);
  } finally {
    await db.query("DELETE FROM creators WHERE id = ANY($1::text[])", [[creatorId, otherCreatorId]]);
  }
});
