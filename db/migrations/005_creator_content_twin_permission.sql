BEGIN;

ALTER TABLE creator_content_items
  DROP CONSTRAINT IF EXISTS creator_content_items_visibility_check;

UPDATE creator_content_items
SET visibility = 'CREATOR_ONLY'
WHERE visibility = 'HUMAN_ONLY';

ALTER TABLE creator_content_items
  ADD CONSTRAINT creator_content_items_visibility_check
  CHECK (visibility IN ('PUBLIC', 'SUBSCRIBER', 'APP_ELIGIBLE', 'SPECIFIC_RELATIONSHIP', 'CREATOR_ONLY'));

ALTER TABLE creator_content_items
  ADD COLUMN IF NOT EXISTS twin_permission text NOT NULL DEFAULT 'HUMAN_ONLY'
  CHECK (twin_permission IN ('TWIN_ALLOWED', 'HUMAN_ONLY'));

COMMIT;