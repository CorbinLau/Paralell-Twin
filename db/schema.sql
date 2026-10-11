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

-- Subscriber-provided continuity is separate from Creator-confirmed authority memories.
CREATE TABLE IF NOT EXISTS relationship_continuity_memories (
  id uuid PRIMARY KEY,
  relationship_id text NOT NULL REFERENCES relationships(id) ON DELETE CASCADE,
  source_message_id uuid REFERENCES conversation_messages(id) ON DELETE CASCADE,
  memory_type text NOT NULL CHECK (memory_type IN (
    'FACT', 'OPEN_LOOP', 'SHARED_MOMENT', 'INSIDE_JOKE',
    'RECURRING_CONTEXT', 'BOUNDARY', 'PENDING_HUMAN_REPLY',
    'MEDIA_HISTORY', 'PRESENCE_HISTORY'
  )),
  source_type text NOT NULL CHECK (source_type IN (
    'SUBSCRIBER_MESSAGE', 'CREATOR_CONFIRMATION', 'TWIN_EVENT', 'MEDIA_EVENT', 'PRESENCE_EVENT'
  )),
  normalized_key text NOT NULL CHECK (length(trim(normalized_key)) BETWEEN 1 AND 180),
  content text NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 1000),
  confidence numeric(4,3) NOT NULL DEFAULT 0.500 CHECK (confidence BETWEEN 0 AND 1),
  share_class text NOT NULL DEFAULT 'RELATIONSHIP_PRIVATE' CHECK (share_class IN (
    'PLATFORM_INTERACTION', 'PLATFORM_GENERAL_INTEREST', 'RELATIONSHIP_PRIVATE', 'SENSITIVE_PRIVATE'
  )),
  evidence_count integer NOT NULL DEFAULT 1 CHECK (evidence_count > 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'resolved', 'inactive')),
  due_at timestamptz,
  last_referenced_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE relationship_continuity_memories
  DROP CONSTRAINT IF EXISTS relationship_continuity_memories_relationship_id_fkey;
ALTER TABLE relationship_continuity_memories
  ADD CONSTRAINT relationship_continuity_memories_relationship_id_fkey
  FOREIGN KEY (relationship_id) REFERENCES relationships(id) ON DELETE CASCADE;
ALTER TABLE relationship_continuity_memories
  DROP CONSTRAINT IF EXISTS relationship_continuity_memories_source_message_id_fkey;
ALTER TABLE relationship_continuity_memories
  ADD CONSTRAINT relationship_continuity_memories_source_message_id_fkey
  FOREIGN KEY (source_message_id) REFERENCES conversation_messages(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX IF NOT EXISTS relationship_continuity_active_key
  ON relationship_continuity_memories (relationship_id, memory_type, normalized_key)
  WHERE status = 'active';
CREATE INDEX IF NOT EXISTS relationship_continuity_recent
  ON relationship_continuity_memories (relationship_id, status, last_referenced_at DESC);

-- Platform-level interaction priors contain bounded aggregates only, never message text.
-- Cross-Creator reuse is opt-in and defaults off.
CREATE TABLE IF NOT EXISTS subscriber_interaction_fingerprints (
  subscriber_id text PRIMARY KEY REFERENCES subscribers(id) ON DELETE CASCADE,
  fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(fingerprint) = 'object'),
  cross_creator_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subscriber_interaction_fingerprints
  DROP CONSTRAINT IF EXISTS subscriber_interaction_fingerprints_subscriber_id_fkey;
ALTER TABLE subscriber_interaction_fingerprints
  ADD CONSTRAINT subscriber_interaction_fingerprints_subscriber_id_fkey
  FOREIGN KEY (subscriber_id) REFERENCES subscribers(id) ON DELETE CASCADE;

-- Presence permissions are independent from relationship sentiment authority.
CREATE TABLE IF NOT EXISTS creator_presence_settings (
  creator_id text PRIMARY KEY REFERENCES creators(id) ON DELETE CASCADE,
  proactive_presence_enabled boolean NOT NULL DEFAULT false,
  presence_intensity text NOT NULL DEFAULT 'NORMAL' CHECK (presence_intensity IN ('QUIET', 'NORMAL', 'CLOSE')),
  quiet_windows jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(quiet_windows) = 'array'),
  timezone_name text NOT NULL DEFAULT 'UTC',
  flirting_permitted boolean NOT NULL DEFAULT false,
  suggestive_media_permitted boolean NOT NULL DEFAULT false,
  synthetic_voice_permitted boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE creator_presence_settings
  DROP CONSTRAINT IF EXISTS creator_presence_settings_creator_id_fkey;
ALTER TABLE creator_presence_settings
  ADD CONSTRAINT creator_presence_settings_creator_id_fkey
  FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE CASCADE;

-- Metadata-only library foundation; object bytes live outside PostgreSQL.
CREATE TABLE IF NOT EXISTS creator_media_assets (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('PHOTO', 'SHORT_VIDEO', 'RECORDED_VOICE')),
  storage_reference text NOT NULL CHECK (length(trim(storage_reference)) BETWEEN 1 AND 500),
  internal_description text NOT NULL CHECK (length(trim(internal_description)) BETWEEN 1 AND 500),
  mood_context_tags text[] NOT NULL DEFAULT '{}',
  persona_eligibility text[] NOT NULL DEFAULT '{}',
  intensity text NOT NULL DEFAULT 'CASUAL' CHECK (intensity IN ('CASUAL', 'WARM', 'FLIRTY', 'SUGGESTIVE')),
  twin_delivery_allowed boolean NOT NULL DEFAULT false,
  reuse_allowed boolean NOT NULL DEFAULT false,
  subscriber_scope text NOT NULL DEFAULT 'HUMAN_ONLY' CHECK (
    subscriber_scope IN ('ALL_ELIGIBLE', 'RELATIONSHIP_STAGE', 'SPECIFIC_SUBSCRIBER', 'HUMAN_ONLY')
  ),
  relationship_stage text,
  subscriber_id text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (creator_id, subscriber_id)
    REFERENCES relationships (creator_id, subscriber_id) ON DELETE CASCADE,
  CONSTRAINT creator_media_assets_scope_check CHECK (
    (subscriber_scope = 'SPECIFIC_SUBSCRIBER' AND subscriber_id IS NOT NULL AND relationship_stage IS NULL)
    OR (subscriber_scope = 'RELATIONSHIP_STAGE' AND relationship_stage IS NOT NULL AND relationship_stage IN ('New', 'Familiar', 'Close', 'Intimate') AND subscriber_id IS NULL)
    OR (subscriber_scope IN ('ALL_ELIGIBLE', 'HUMAN_ONLY') AND subscriber_id IS NULL AND relationship_stage IS NULL)
  )
);
ALTER TABLE creator_media_assets
  DROP CONSTRAINT IF EXISTS creator_media_assets_creator_id_fkey;
ALTER TABLE creator_media_assets
  ADD CONSTRAINT creator_media_assets_creator_id_fkey
  FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE CASCADE;
ALTER TABLE creator_media_assets
  DROP CONSTRAINT IF EXISTS creator_media_assets_creator_id_subscriber_id_fkey;
ALTER TABLE creator_media_assets
  ADD CONSTRAINT creator_media_assets_creator_id_subscriber_id_fkey
  FOREIGN KEY (creator_id, subscriber_id) REFERENCES relationships (creator_id, subscriber_id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS creator_media_assets_by_creator
  ON creator_media_assets (creator_id, active, media_type);

-- Creator Platform Foundation v0.1 uses profile/content/commercial records
-- separately from Creator Learning and Twin-facing media assets.
ALTER TABLE creator_profiles
  ADD COLUMN IF NOT EXISTS short_line text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS presence_line text NOT NULL DEFAULT 'Here, when I can be.',
  ADD COLUMN IF NOT EXISTS hero_media_reference text,
  ADD COLUMN IF NOT EXISTS publication_status text NOT NULL DEFAULT 'DRAFT';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'creator_profiles_publication_status_check'
  ) THEN
    ALTER TABLE creator_profiles
      ADD CONSTRAINT creator_profiles_publication_status_check
      CHECK (publication_status IN ('DRAFT', 'PUBLISHED'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS creator_applications (
  id uuid PRIMARY KEY,
  auth_user_id text NOT NULL,
  creator_name text NOT NULL CHECK (length(trim(creator_name)) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 320),
  social_profile text NOT NULL DEFAULT '',
  audience_size text NOT NULL DEFAULT '',
  content_category text NOT NULL DEFAULT '',
  dm_frequency text NOT NULL DEFAULT '',
  twin_interest text NOT NULL DEFAULT '',
  voice_interest text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'SUBMITTED'
    CHECK (status IN ('SUBMITTED', 'IN_REVIEW', 'APPROVED', 'DECLINED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS creator_applications_by_owner
  ON creator_applications (auth_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_treats (
  creator_id text PRIMARY KEY REFERENCES creators(id) ON DELETE CASCADE,
  monthly_price_cents integer NOT NULL DEFAULT 1499
    CHECK (monthly_price_cents BETWEEN 100 AND 100000),
  currency text NOT NULL DEFAULT 'USD' CHECK (currency ~ '^[A-Z]{3}$'),
  invitation_copy text NOT NULL DEFAULT '',
  cta_copy text NOT NULL DEFAULT 'Stay a little closer',
  treat_type text NOT NULL DEFAULT 'CREATOR_RELATIONSHIP'
    CHECK (treat_type = 'CREATOR_RELATIONSHIP'),
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS creator_content_items (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  media_type text NOT NULL CHECK (media_type IN ('PHOTO', 'VIDEO', 'RECORDED_VOICE')),
  media_reference text NOT NULL CHECK (length(trim(media_reference)) BETWEEN 1 AND 500),
  caption text NOT NULL DEFAULT '' CHECK (length(caption) <= 500),
  teaser text NOT NULL DEFAULT '' CHECK (length(teaser) <= 500),
  visibility text NOT NULL DEFAULT 'SUBSCRIBER'
    CHECK (visibility IN ('PUBLIC', 'SUBSCRIBER', 'APP_ELIGIBLE', 'SPECIFIC_RELATIONSHIP', 'CREATOR_ONLY')),
  twin_permission text NOT NULL DEFAULT 'HUMAN_ONLY'
    CHECK (twin_permission IN ('TWIN_ALLOWED', 'HUMAN_ONLY')),
  publication_state text NOT NULL DEFAULT 'DRAFT'
    CHECK (publication_state IN ('DRAFT', 'PUBLISHED')),
  deletion_requested_at timestamptz,
  theme text NOT NULL DEFAULT '' CHECK (length(theme) <= 80),
  access_mode text NOT NULL DEFAULT 'SUBSCRIBER'
    CHECK (access_mode IN ('PUBLIC', 'FOLLOWER', 'SUBSCRIBER', 'PPV', 'SUBSCRIBER_PPV')),
  ppv_price_cents integer,
  routing_status text NOT NULL DEFAULT 'INACTIVE'
    CHECK (routing_status IN ('INACTIVE', 'READY_FOR_ROUTING')),
  specific_relationship_id text REFERENCES relationships(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creator_content_items_recorded_voice_scope_check CHECK (
    media_type <> 'RECORDED_VOICE' OR (visibility = 'SPECIFIC_RELATIONSHIP'
      AND specific_relationship_id IS NOT NULL AND twin_permission = 'HUMAN_ONLY' AND routing_status = 'INACTIVE')
  ),
  CONSTRAINT creator_content_specific_relationship_check CHECK (
    (visibility = 'SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NOT NULL)
    OR (visibility <> 'SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NULL)
  ),
  CONSTRAINT creator_content_items_ppv_price_check CHECK (
    (access_mode IN ('PPV', 'SUBSCRIBER_PPV') AND ppv_price_cents IS NOT NULL
      AND ppv_price_cents BETWEEN 100 AND 100000)
    OR (access_mode NOT IN ('PPV', 'SUBSCRIBER_PPV') AND ppv_price_cents IS NULL)
  ),
  CONSTRAINT creator_content_items_routing_deletion_check CHECK (
    routing_status <> 'READY_FOR_ROUTING' OR deletion_requested_at IS NULL
  )
);
CREATE INDEX IF NOT EXISTS creator_content_items_by_creator
  ON creator_content_items (creator_id, publication_state, sort_order, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_content_items_by_relationship
  ON creator_content_items (specific_relationship_id)
  WHERE specific_relationship_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS creator_content_items_id_creator_unique
  ON creator_content_items (id, creator_id);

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

-- Uploaded Creator originals stay in private App Storage; PostgreSQL retains
-- only internal object metadata and links it to its audience-controlled item.
CREATE TABLE IF NOT EXISTS creator_protected_media (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  content_item_id uuid NOT NULL UNIQUE,
  storage_object_key text NOT NULL UNIQUE
    CHECK (length(trim(storage_object_key)) BETWEEN 1 AND 500),
  media_type text NOT NULL CHECK (media_type IN ('PHOTO', 'VIDEO', 'RECORDED_VOICE')),
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'audio/wav')),
  original_filename text NOT NULL
    CHECK (length(trim(original_filename)) BETWEEN 1 AND 255),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 10485760),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creator_protected_media_audio_consistency_check CHECK (
    (media_type = 'RECORDED_VOICE' AND mime_type = 'audio/wav')
    OR (media_type <> 'RECORDED_VOICE' AND mime_type <> 'audio/wav')
  ),
  FOREIGN KEY (content_item_id, creator_id)
    REFERENCES creator_content_items (id, creator_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS creator_protected_media_by_creator
  ON creator_protected_media (creator_id, created_at DESC);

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

CREATE TABLE IF NOT EXISTS relationship_subscriptions (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  subscriber_id text NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  relationship_id text REFERENCES relationships(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ENDED')),
  monthly_price_cents integer NOT NULL CHECK (monthly_price_cents BETWEEN 100 AND 100000),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, subscriber_id),
  CHECK ((status = 'ACTIVE' AND ended_at IS NULL) OR status = 'ENDED')
);
CREATE INDEX IF NOT EXISTS relationship_subscriptions_by_creator_status
  ON relationship_subscriptions (creator_id, status, started_at DESC);
CREATE INDEX IF NOT EXISTS relationship_subscriptions_by_subscriber
  ON relationship_subscriptions (subscriber_id, creator_id, status);

CREATE TABLE IF NOT EXISTS gift_events (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  subscriber_id text NOT NULL REFERENCES subscribers(id) ON DELETE CASCADE,
  relationship_id text REFERENCES relationships(id) ON DELETE SET NULL,
  gift_type text NOT NULL CHECK (length(trim(gift_type)) BETWEEN 1 AND 80),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 100 AND 10000),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  gift_item_id text CHECK (gift_item_id IS NULL OR gift_item_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  gift_label_snapshot text CHECK (
    gift_label_snapshot IS NULL OR length(trim(gift_label_snapshot)) BETWEEN 1 AND 80
  ),
  source_surface text CHECK (
    source_surface IS NULL OR source_surface IN (
      'relationship_home', 'creator_profile', 'creator_preview/dev', 'campaign'
    )
  ),
  context_tag text CHECK (
    context_tag IS NULL OR context_tag ~ '^[a-z0-9]{1,32}(-[a-z0-9]{1,32})*$'
  ),
  campaign_id uuid,
  campaign_slug_snapshot text CHECK (
    campaign_slug_snapshot IS NULL OR campaign_slug_snapshot ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  ),
  idempotency_key uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gift_events_by_creator
  ON gift_events (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gift_events_by_subscriber_creator
  ON gift_events (subscriber_id, creator_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS gift_events_subscriber_idempotency_key
  ON gift_events (subscriber_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS creator_gift_menu_items (
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  item_id text NOT NULL CHECK (item_id ~ '^[A-Za-z0-9_-]{1,80}$'),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
  emoji text NOT NULL CHECK (length(trim(emoji)) BETWEEN 1 AND 16),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 100 AND 10000),
  active boolean NOT NULL DEFAULT true,
  display_order integer NOT NULL CHECK (display_order >= 0),
  context_tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (creator_id, item_id),
  UNIQUE (creator_id, display_order),
  CONSTRAINT creator_gift_menu_items_context_tags_check
    CHECK (
      cardinality(context_tags) <= 5
      AND array_position(context_tags, NULL) IS NULL
      AND (
        cardinality(context_tags) = 0
        OR array_to_string(context_tags, ',') ~
          '^[a-z0-9]{1,32}(-[a-z0-9]{1,32})*(,[a-z0-9]{1,32}(-[a-z0-9]{1,32})*){0,4}$'
      )
    )
);
CREATE INDEX IF NOT EXISTS creator_gift_menu_items_by_creator
  ON creator_gift_menu_items (creator_id, active, display_order);

ALTER TABLE conversation_messages ADD COLUMN IF NOT EXISTS delivery_payload jsonb;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conversation_messages'::regclass
      AND conname = 'conversation_messages_delivery_payload_check'
  ) THEN
    ALTER TABLE conversation_messages
      ADD CONSTRAINT conversation_messages_delivery_payload_check
      CHECK (delivery_payload IS NULL OR jsonb_typeof(delivery_payload) = 'object');
  END IF;
END $$;

-- Request budgets are relationship-scoped and enforced before model generation.
CREATE TABLE IF NOT EXISTS chat_usage_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  relationship_id text NOT NULL REFERENCES relationships(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_usage_by_relationship_time
  ON chat_usage_events (relationship_id, created_at DESC);

UPDATE creators SET slug = 'emma' WHERE id = 'creator-emma' AND slug IS NULL;

CREATE TABLE IF NOT EXISTS creator_promotions (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  promotion_type text NOT NULL
    CHECK (promotion_type IN ('FIRST_MONTH', 'COME_BACK')),
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'DISABLED')),
  invitation_copy text NOT NULL CHECK (length(trim(invitation_copy)) BETWEEN 1 AND 240),
  cta_copy text NOT NULL CHECK (length(trim(cta_copy)) BETWEEN 1 AND 80),
  copy_origin text NOT NULL
    CHECK (copy_origin IN ('CREATOR_APPROVED_SUGGESTION', 'CREATOR_AUTHORED')),
  promotional_price_cents integer NOT NULL
    CHECK (promotional_price_cents BETWEEN 100 AND 100000),
  normal_monthly_price_cents integer NOT NULL
    CHECK (normal_monthly_price_cents BETWEEN 100 AND 100000),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  eligibility_rule text NOT NULL
    CHECK (eligibility_rule IN ('NEVER_PAID', 'PREVIOUSLY_PAID_INACTIVE')),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  redemption_limit integer CHECK (redemption_limit IS NULL OR redemption_limit > 0),
  redemptions_used integer NOT NULL DEFAULT 0 CHECK (redemptions_used >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (promotional_price_cents < normal_monthly_price_cents),
  CHECK ((promotion_type = 'FIRST_MONTH' AND eligibility_rule = 'NEVER_PAID')
      OR (promotion_type = 'COME_BACK' AND eligibility_rule = 'PREVIOUSLY_PAID_INACTIVE')),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK (redemption_limit IS NULL OR redemption_limit >= redemptions_used)
);
CREATE UNIQUE INDEX IF NOT EXISTS creator_promotions_one_active_per_type
  ON creator_promotions (creator_id, promotion_type)
  WHERE status = 'ACTIVE';
CREATE INDEX IF NOT EXISTS creator_promotions_by_creator_time
  ON creator_promotions (creator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS creator_campaigns (
  id uuid PRIMARY KEY,
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 100),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 100),
  source_label text NOT NULL CHECK (length(trim(source_label)) BETWEEN 1 AND 80),
  promotion_id uuid REFERENCES creator_promotions(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (creator_id, slug)
);
CREATE INDEX IF NOT EXISTS creator_campaigns_by_creator_time
  ON creator_campaigns (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_campaigns_by_promotion
  ON creator_campaigns (promotion_id) WHERE promotion_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS creator_commercial_events (
  id uuid PRIMARY KEY,
  event_type text NOT NULL CHECK (event_type IN (
    'CAMPAIGN_VISIT', 'PROFILE_VIEW', 'RELATIONSHIP_START', 'TREAT_VIEW',
    'PROMOTION_VIEW', 'SUBSCRIPTION_STARTED', 'SUBSCRIPTION_REACTIVATED',
    'GIFT_SENT', 'SUBSCRIPTION_CANCELLED'
  )),
  creator_id text NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  attribution_key uuid NOT NULL,
  subscriber_id text REFERENCES subscribers(id) ON DELETE SET NULL,
  relationship_id text REFERENCES relationships(id) ON DELETE SET NULL,
  campaign_id uuid REFERENCES creator_campaigns(id) ON DELETE SET NULL,
  promotion_id uuid REFERENCES creator_promotions(id) ON DELETE SET NULL,
  surface text NOT NULL CHECK (length(trim(surface)) BETWEEN 1 AND 80),
  campaign_slug_snapshot text,
  campaign_label_snapshot text,
  source_label_snapshot text,
  promotion_type_snapshot text CHECK (
    promotion_type_snapshot IS NULL OR promotion_type_snapshot IN ('FIRST_MONTH', 'COME_BACK')
  ),
  promotional_price_cents integer CHECK (
    promotional_price_cents IS NULL OR promotional_price_cents BETWEEN 100 AND 100000
  ),
  normal_monthly_price_cents integer CHECK (
    normal_monthly_price_cents IS NULL OR normal_monthly_price_cents BETWEEN 100 AND 100000
  ),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  event_order bigint GENERATED ALWAYS AS IDENTITY
);
CREATE INDEX IF NOT EXISTS creator_commercial_events_by_creator_time
  ON creator_commercial_events (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_commercial_events_by_campaign_type_time
  ON creator_commercial_events (campaign_id, event_type, created_at DESC)
  WHERE campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS creator_commercial_events_by_attribution_time
  ON creator_commercial_events (creator_id, attribution_key, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_commercial_events_by_relationship_time
  ON creator_commercial_events (relationship_id, created_at DESC)
  WHERE relationship_id IS NOT NULL;
ALTER TABLE creator_commercial_events
  ADD COLUMN IF NOT EXISTS event_order bigint GENERATED ALWAYS AS IDENTITY;
CREATE UNIQUE INDEX IF NOT EXISTS creator_commercial_events_by_order
  ON creator_commercial_events (event_order);

COMMIT;
