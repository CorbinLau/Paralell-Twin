BEGIN;

-- One current, explicit positive reaction per Subscriber relationship and
-- protected media item. Preview and fixture deliveries are never eligible.
CREATE TABLE IF NOT EXISTS subscriber_media_reactions (
  relationship_id text NOT NULL REFERENCES relationships(id) ON DELETE CASCADE,
  media_id uuid NOT NULL REFERENCES creator_protected_media(id) ON DELETE CASCADE,
  delivery_message_id uuid NOT NULL REFERENCES conversation_messages(id) ON DELETE CASCADE,
  reaction text NOT NULL DEFAULT 'LIKE' CHECK (reaction = 'LIKE'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (relationship_id, media_id)
);

CREATE INDEX IF NOT EXISTS subscriber_media_reactions_by_delivery
  ON subscriber_media_reactions (delivery_message_id);
CREATE INDEX IF NOT EXISTS subscriber_media_reactions_by_media
  ON subscriber_media_reactions (media_id);

COMMIT;