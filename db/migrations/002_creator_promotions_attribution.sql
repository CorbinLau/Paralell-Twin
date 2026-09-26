BEGIN;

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