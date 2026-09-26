-- Additive Creator Platform Foundation v0.1 schema.
-- Apply only to Development while building this prototype. Do not run the
-- legacy db/schema.sql as a migration against an existing database.
BEGIN;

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
  currency text NOT NULL DEFAULT 'USD'
    CHECK (currency ~ '^[A-Z]{3}$'),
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
  media_type text NOT NULL CHECK (media_type IN ('PHOTO', 'VIDEO')),
  media_reference text NOT NULL CHECK (length(trim(media_reference)) BETWEEN 1 AND 500),
  caption text NOT NULL DEFAULT '' CHECK (length(caption) <= 500),
  teaser text NOT NULL DEFAULT '' CHECK (length(teaser) <= 500),
  visibility text NOT NULL DEFAULT 'SUBSCRIBER'
    CHECK (visibility IN ('PUBLIC', 'SUBSCRIBER', 'APP_ELIGIBLE', 'SPECIFIC_RELATIONSHIP', 'HUMAN_ONLY')),
  publication_state text NOT NULL DEFAULT 'DRAFT'
    CHECK (publication_state IN ('DRAFT', 'PUBLISHED')),
  specific_relationship_id text REFERENCES relationships(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT creator_content_specific_relationship_check CHECK (
    (visibility = 'SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NOT NULL)
    OR (visibility <> 'SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS creator_content_items_by_creator
  ON creator_content_items (creator_id, publication_state, sort_order, created_at DESC);
CREATE INDEX IF NOT EXISTS creator_content_items_by_relationship
  ON creator_content_items (specific_relationship_id)
  WHERE specific_relationship_id IS NOT NULL;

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
  gift_type text NOT NULL CHECK (gift_type IN ('COFFEE', 'FLOWERS')),
  amount_cents integer NOT NULL CHECK (amount_cents IN (500, 1000)),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gift_events_by_creator
  ON gift_events (creator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS gift_events_by_subscriber_creator
  ON gift_events (subscriber_id, creator_id, created_at DESC);

COMMIT;