BEGIN;

-- Aggregated Creator-facing demand signals from content-routing misses.
-- No subscriber message text or direct subscriber identifier is stored here.
CREATE TABLE IF NOT EXISTS creator_content_demands (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  relationship_id text NOT NULL REFERENCES relationships(id) ON DELETE CASCADE,
  theme text NOT NULL CHECK (length(trim(theme)) BETWEEN 1 AND 80),
  media_type text NOT NULL CHECK (media_type IN ('PHOTO', 'VIDEO')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_content_demands_by_creator_time
  ON creator_content_demands (creator_id, created_at DESC);

CREATE INDEX IF NOT EXISTS creator_content_demands_by_creator_theme_type
  ON creator_content_demands (creator_id, theme, media_type, created_at DESC);

CREATE INDEX IF NOT EXISTS creator_content_demands_dedupe_lookup
  ON creator_content_demands (
    creator_id,
    relationship_id,
    theme,
    media_type,
    created_at DESC
  );

COMMIT;
