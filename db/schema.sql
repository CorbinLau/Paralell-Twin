-- Development schema for the Emma/Alex handoff prototype.
-- Applied to the Replit development database; do not run as app startup DDL.
BEGIN;

CREATE TABLE IF NOT EXISTS creators (
  id text PRIMARY KEY,
  display_name text NOT NULL
);

ALTER TABLE creators ADD COLUMN IF NOT EXISTS slug text;
CREATE UNIQUE INDEX IF NOT EXISTS creators_slug_unique ON creators (slug);


CREATE TABLE IF NOT EXISTS creator_profiles (
  creator_id text PRIMARY KEY REFERENCES creators(id),
  bio text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS creator_canon_items (
  id text PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id),
  category text NOT NULL CHECK (category IN ('stable_fact', 'like', 'dislike', 'value', 'boundary')),
  content text NOT NULL CHECK (length(trim(content)) > 0),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_canon_items_by_creator ON creator_canon_items (creator_id, category, active);

CREATE TABLE IF NOT EXISTS creator_personas (
  id text PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id),
  key text NOT NULL CHECK (key IN ('real_me', 'midnight_me', 'parallel_me')),
  name text NOT NULL CHECK (length(trim(name)) > 0),
  tagline text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  warmth integer NOT NULL CHECK (warmth BETWEEN 0 AND 100),
  playfulness integer NOT NULL CHECK (playfulness BETWEEN 0 AND 100),
  flirtation integer NOT NULL CHECK (flirtation BETWEEN 0 AND 100),
  directness integer NOT NULL CHECK (directness BETWEEN 0 AND 100),
  humour integer NOT NULL CHECK (humour BETWEEN 0 AND 100),
  emoji_level text NOT NULL CHECK (emoji_level IN ('low', 'medium', 'high')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, key)
);

CREATE TABLE IF NOT EXISTS subscribers (
  id text PRIMARY KEY,
  display_name text NOT NULL
);

-- Provisioned by an operator after verifying the Clerk user, never by public sign-up.
-- Existing Emma/Alex records remain unclaimed until explicitly linked.
CREATE TABLE IF NOT EXISTS account_links (
  auth_user_id text PRIMARY KEY,
  creator_id text UNIQUE REFERENCES creators(id),
  subscriber_id text UNIQUE REFERENCES subscribers(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT account_links_one_role CHECK ((creator_id IS NOT NULL) <> (subscriber_id IS NOT NULL))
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
  draft_updated_at timestamptz,
  resolved_at timestamptz
);

ALTER TABLE pending_human_replies ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS pending_human_replies_active_question
  ON pending_human_replies (relationship_id, original_question)
  WHERE status IN ('pending', 'drafted');

CREATE TABLE IF NOT EXISTS conversation_messages (
  id uuid PRIMARY KEY,
  message_order bigint GENERATED ALWAYS AS IDENTITY,
  relationship_id text NOT NULL REFERENCES relationships(id),
  role text NOT NULL CHECK (role IN ('subscriber', 'creator')),
  source text NOT NULL CHECK (source IN ('human', 'twin')),
  content text NOT NULL CHECK (length(content) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  pending_reply_id uuid UNIQUE REFERENCES pending_human_replies(id),
  request_id uuid,
  reply_to_message_id uuid UNIQUE REFERENCES conversation_messages(id)
);

ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS message_order bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS request_id uuid;
ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS reply_to_message_id uuid UNIQUE REFERENCES conversation_messages(id);

CREATE UNIQUE INDEX IF NOT EXISTS conversation_messages_relationship_request
  ON conversation_messages (relationship_id, request_id);
ALTER TABLE conversation_messages DROP CONSTRAINT IF EXISTS conversation_messages_request_id_key;

CREATE INDEX IF NOT EXISTS conversation_messages_relationship_sequence
  ON conversation_messages (relationship_id, message_order);

-- Creator-authored style samples are intentionally separate from Canon and relationship memory.
CREATE TABLE IF NOT EXISTS creator_expression_samples (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id),
  sample_text text NOT NULL CHECK (length(trim(sample_text)) BETWEEN 1 AND 2000),
  source_kind text NOT NULL DEFAULT 'creator_provided' CHECK (source_kind = 'creator_provided'),
  context_category text NOT NULL CHECK (
    context_category IN ('casual', 'excited', 'caring', 'teasing', 'flirty', 'uncomfortable', 'serious')
  ),
  emotional_context text NOT NULL DEFAULT 'unspecified' CHECK (
    emotional_context IN ('positive', 'neutral', 'negative', 'unspecified')
  ),
  relationship_stage text CHECK (
    relationship_stage IS NULL OR relationship_stage IN ('New', 'Familiar', 'Close', 'Intimate')
  ),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS creator_expression_samples_by_creator
  ON creator_expression_samples (creator_id, created_at DESC);

-- Calibration evidence is Creator-scoped and deliberately separate from Canon
-- and relationship_memories. Twin-generated text is recorded for feedback only.
CREATE TABLE IF NOT EXISTS creator_calibration_sessions (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id),
  current_step text NOT NULL DEFAULT 'probe_01'
    CHECK (length(trim(current_step)) BETWEEN 1 AND 60),
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'complete')),
  calibration_version smallint NOT NULL DEFAULT 1
    CONSTRAINT creator_calibration_sessions_version_check
    CHECK (calibration_version IN (1, 2)),
  adaptive_plan jsonb
    CONSTRAINT creator_calibration_sessions_adaptive_plan_check
    CHECK (adaptive_plan IS NULL OR jsonb_typeof(adaptive_plan) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (id, creator_id),
  CHECK ((status = 'complete') = (completed_at IS NOT NULL))
);

ALTER TABLE creator_calibration_sessions
  ADD COLUMN IF NOT EXISTS calibration_version smallint NOT NULL DEFAULT 1;
ALTER TABLE creator_calibration_sessions
  ADD COLUMN IF NOT EXISTS adaptive_plan jsonb;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'creator_calibration_sessions'::regclass
      AND conname = 'creator_calibration_sessions_version_check'
  ) THEN
    ALTER TABLE creator_calibration_sessions
      ADD CONSTRAINT creator_calibration_sessions_version_check
      CHECK (calibration_version IN (1, 2));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'creator_calibration_sessions'::regclass
      AND conname = 'creator_calibration_sessions_adaptive_plan_check'
  ) THEN
    ALTER TABLE creator_calibration_sessions
      ADD CONSTRAINT creator_calibration_sessions_adaptive_plan_check
      CHECK (adaptive_plan IS NULL OR jsonb_typeof(adaptive_plan) = 'array');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS creator_calibration_one_active_session
  ON creator_calibration_sessions (creator_id)
  WHERE status = 'in_progress';

CREATE TABLE IF NOT EXISTS creator_calibration_evidence (
  id uuid PRIMARY KEY,
  session_id uuid NOT NULL,
  creator_id text NOT NULL REFERENCES creators(id),
  step_key text NOT NULL CHECK (length(trim(step_key)) BETWEEN 1 AND 60),
  event_key text NOT NULL CHECK (length(trim(event_key)) BETWEEN 1 AND 100),
  provenance text NOT NULL CHECK (provenance IN (
    'CREATOR_ONBOARDING_SIMULATION',
    'CREATOR_REAL_MESSAGE',
    'CREATOR_CORRECTION',
    'CREATOR_APPROVAL',
    'CREATOR_REJECTION',
    'CREATOR_VERY_ME',
    'CREATOR_NEVER_ME',
    'TWIN_GENERATED'
  )),
  sample_text text CHECK (
    sample_text IS NULL OR length(trim(sample_text)) BETWEEN 1 AND 2000
  ),
  evidence_polarity text NOT NULL CHECK (evidence_polarity IN ('positive', 'negative', 'none')),
  candidate_key text,
  decision text CHECK (decision IS NULL OR decision IN (
    'responded', 'left_on_read', 'A', 'B', 'neither',
    'thats_me', 'not_me', 'id_say'
  )),
  context_category text CHECK (context_category IS NULL OR context_category IN (
    'casual', 'excited', 'caring', 'teasing', 'flirty', 'uncomfortable', 'serious'
  )),
  response_context text CHECK (response_context IS NULL OR response_context IN (
    'good_news', 'criticism', 'question', 'neutral'
  )),
  style_tags text[] NOT NULL DEFAULT '{}'::text[] CHECK (style_tags <@ ARRAY[
    'short_replies', 'more_context', 'reaction_first', 'follow_up_questions',
    'leaves_space', 'playful_pushback', 'warm_reassurance', 'high_emphasis',
    'emoji_friendly', 'casual_punctuation', 'plain_directness'
  ]::text[]),
  interaction_moves jsonb NOT NULL DEFAULT '{}'::jsonb
    CONSTRAINT creator_calibration_evidence_interaction_moves_check
    CHECK (jsonb_typeof(interaction_moves) = 'object'),
  adaptive_metadata jsonb
    CONSTRAINT creator_calibration_evidence_adaptive_metadata_check
    CHECK (adaptive_metadata IS NULL OR jsonb_typeof(adaptive_metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, event_key),
  FOREIGN KEY (session_id, creator_id)
    REFERENCES creator_calibration_sessions (id, creator_id) ON DELETE CASCADE
);

ALTER TABLE creator_calibration_evidence
  ADD COLUMN IF NOT EXISTS interaction_moves jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE creator_calibration_evidence
  ADD COLUMN IF NOT EXISTS adaptive_metadata jsonb;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'creator_calibration_evidence'::regclass
      AND conname = 'creator_calibration_evidence_interaction_moves_check'
  ) THEN
    ALTER TABLE creator_calibration_evidence
      ADD CONSTRAINT creator_calibration_evidence_interaction_moves_check
      CHECK (jsonb_typeof(interaction_moves) = 'object');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'creator_calibration_evidence'::regclass
      AND conname = 'creator_calibration_evidence_adaptive_metadata_check'
  ) THEN
    ALTER TABLE creator_calibration_evidence
      ADD CONSTRAINT creator_calibration_evidence_adaptive_metadata_check
      CHECK (adaptive_metadata IS NULL OR jsonb_typeof(adaptive_metadata) = 'object');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS creator_calibration_evidence_by_creator
  ON creator_calibration_evidence (creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_expression_preferences (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id),
  preference_key text NOT NULL CHECK (preference_key IN (
    'preferred_word', 'avoided_word', 'preferred_emoji', 'avoided_emoji',
    'question_frequency', 'profanity_frequency', 'slang_frequency',
    'punctuation_style', 'capitalization_style', 'avoid_corporate_tone'
  )),
  preference_value text NOT NULL CHECK (length(trim(preference_value)) BETWEEN 1 AND 60),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, preference_key, preference_value)
);

CREATE TABLE IF NOT EXISTS relationship_memories (
  id uuid PRIMARY KEY,
  relationship_id text NOT NULL REFERENCES relationships(id),
  source_message_id uuid NOT NULL UNIQUE REFERENCES conversation_messages(id),
  content text NOT NULL CHECK (length(content) > 0),
  authority text NOT NULL CHECK (authority = 'human_confirmed'),
  review_status text NOT NULL DEFAULT 'clear' CHECK (review_status IN ('clear', 'canon_conflict')),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Request budgets are relationship-scoped and enforced before model generation.
CREATE TABLE IF NOT EXISTS chat_usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  relationship_id text NOT NULL REFERENCES relationships(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_usage_by_relationship_time
  ON chat_usage_events (relationship_id, created_at DESC);

UPDATE creators SET slug = 'emma' WHERE id = 'creator-emma' AND slug IS NULL;

COMMIT;