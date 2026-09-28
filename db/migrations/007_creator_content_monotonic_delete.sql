BEGIN;

ALTER TABLE creator_content_items
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz;

COMMIT;
