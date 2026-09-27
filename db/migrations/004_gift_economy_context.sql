-- Optional, Creator-private Gift context tags and send-time event snapshots.
-- Apply only to Development while building this prototype. Production changes
-- are applied through the normal Publish schema diff.
BEGIN;

ALTER TABLE creator_gift_menu_items
  ADD COLUMN IF NOT EXISTS context_tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE creator_gift_menu_items
  DROP CONSTRAINT IF EXISTS creator_gift_menu_items_context_tags_check;
ALTER TABLE creator_gift_menu_items
  ADD CONSTRAINT creator_gift_menu_items_context_tags_check
  CHECK (
    cardinality(context_tags) <= 5
    AND array_position(context_tags, NULL) IS NULL
    AND (
      cardinality(context_tags) = 0
      OR array_to_string(context_tags, ',') ~
        '^[a-z0-9]{1,32}(-[a-z0-9]{1,32})*(,[a-z0-9]{1,32}(-[a-z0-9]{1,32})*){0,4}$'
    )
  );

ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS gift_item_id text;
ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS gift_label_snapshot text;
ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS source_surface text;
ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS context_tag text;
ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS campaign_id uuid;
ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS campaign_slug_snapshot text;

ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_gift_item_id_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_gift_item_id_check
  CHECK (gift_item_id IS NULL OR gift_item_id ~ '^[A-Za-z0-9_-]{1,80}$');
ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_gift_label_snapshot_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_gift_label_snapshot_check
  CHECK (
    gift_label_snapshot IS NULL OR length(trim(gift_label_snapshot)) BETWEEN 1 AND 80
  );
ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_source_surface_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_source_surface_check
  CHECK (
    source_surface IS NULL OR source_surface IN (
      'relationship_home', 'creator_profile', 'creator_preview/dev', 'campaign'
    )
  );
ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_context_tag_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_context_tag_check
  CHECK (
    context_tag IS NULL OR context_tag ~ '^[a-z0-9]{1,32}(-[a-z0-9]{1,32})*$'
  );
ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_campaign_slug_snapshot_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_campaign_slug_snapshot_check
  CHECK (
    campaign_slug_snapshot IS NULL OR campaign_slug_snapshot ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  );

COMMIT;