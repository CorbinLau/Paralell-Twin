-- Creator-owned Gift menu items and configurable mock Gift event snapshots.
-- Apply only to Development while building this prototype. Production changes
-- are applied through the normal Publish schema diff.
BEGIN;

ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_gift_type_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_gift_type_check
  CHECK (length(trim(gift_type)) BETWEEN 1 AND 80);
ALTER TABLE gift_events
  DROP CONSTRAINT IF EXISTS gift_events_amount_cents_check;
ALTER TABLE gift_events
  ADD CONSTRAINT gift_events_amount_cents_check
  CHECK (amount_cents BETWEEN 100 AND 10000);

CREATE TABLE IF NOT EXISTS creator_gift_menu_items (
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  item_id text NOT NULL CHECK (item_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
  emoji text NOT NULL CHECK (length(trim(emoji)) BETWEEN 1 AND 16),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 100 AND 10000),
  active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL CHECK (display_order >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, item_id),
  UNIQUE (creator_id, display_order)
);
CREATE INDEX IF NOT EXISTS creator_gift_menu_items_by_creator
  ON creator_gift_menu_items (creator_id, active, display_order);

COMMIT;