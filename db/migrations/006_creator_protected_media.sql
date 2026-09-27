BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS creator_content_items_id_creator_unique
  ON creator_content_items (id, creator_id);

CREATE TABLE IF NOT EXISTS creator_protected_media (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  content_item_id uuid NOT NULL UNIQUE,
  storage_object_key text NOT NULL UNIQUE
    CHECK (length(trim(storage_object_key)) BETWEEN 1 AND 500),
  media_type text NOT NULL CHECK (media_type = 'PHOTO'),
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  original_filename text NOT NULL
    CHECK (length(trim(original_filename)) BETWEEN 1 AND 255),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (content_item_id, creator_id)
    REFERENCES creator_content_items (id, creator_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS creator_protected_media_by_creator
  ON creator_protected_media (creator_id, created_at DESC);

COMMIT;