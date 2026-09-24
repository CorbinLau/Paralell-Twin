-- Development schema for the Emma/Alex handoff prototype.
-- Applied to the Replit development database; do not run as app startup DDL.
BEGIN;

CREATE TABLE IF NOT EXISTS creators (
  id text PRIMARY KEY,
  display_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS subscribers (
  id text PRIMARY KEY,
  display_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS relationships (
  id text PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id),
  subscriber_id text NOT NULL REFERENCES subscribers(id),
  stage text NOT NULL CHECK (stage IN ('New', 'Familiar', 'Close', 'Intimate')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, subscriber_id)
);

CREATE TABLE IF NOT EXISTS pending_human_replies (
  id uuid PRIMARY KEY,
  relationship_id text NOT NULL REFERENCES relationships(id),
  original_question text NOT NULL CHECK (length(original_question) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'drafted', 'resolved')),
  draft_reply text,
  draft_updated_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS pending_human_replies_active_question
  ON pending_human_replies (relationship_id, original_question)
  WHERE status IN ('pending', 'drafted');

COMMIT;