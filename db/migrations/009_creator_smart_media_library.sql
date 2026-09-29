BEGIN;

ALTER TABLE creator_content_items
  ADD COLUMN IF NOT EXISTS theme text NOT NULL DEFAULT ''
    CHECK (length(theme) <= 80),
  ADD COLUMN IF NOT EXISTS access_mode text NOT NULL DEFAULT 'SUBSCRIBER'
    CHECK (access_mode IN ('PUBLIC', 'FOLLOWER', 'SUBSCRIBER', 'PPV', 'SUBSCRIBER_PPV')),
  ADD COLUMN IF NOT EXISTS ppv_price_cents integer,
  ADD COLUMN IF NOT EXISTS routing_status text NOT NULL DEFAULT 'INACTIVE'
    CHECK (routing_status IN ('INACTIVE', 'READY_FOR_ROUTING'));

ALTER TABLE creator_content_items
  DROP CONSTRAINT IF EXISTS creator_content_items_ppv_price_check,
  DROP CONSTRAINT IF EXISTS creator_content_items_routing_deletion_check;

ALTER TABLE creator_content_items
  ADD CONSTRAINT creator_content_items_ppv_price_check CHECK (
    (access_mode IN ('PPV', 'SUBSCRIBER_PPV') AND ppv_price_cents IS NOT NULL
      AND ppv_price_cents BETWEEN 100 AND 100000)
    OR (access_mode NOT IN ('PPV', 'SUBSCRIBER_PPV') AND ppv_price_cents IS NULL)
  ),
  ADD CONSTRAINT creator_content_items_routing_deletion_check CHECK (
    routing_status <> 'READY_FOR_ROUTING' OR deletion_requested_at IS NULL
  );

ALTER TABLE creator_protected_media
  DROP CONSTRAINT IF EXISTS creator_protected_media_media_type_check,
  DROP CONSTRAINT IF EXISTS creator_protected_media_mime_type_check;

ALTER TABLE creator_protected_media
  ADD CONSTRAINT creator_protected_media_media_type_check
    CHECK (media_type IN ('PHOTO', 'VIDEO')),
  ADD CONSTRAINT creator_protected_media_mime_type_check
    CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm'));

COMMIT;
