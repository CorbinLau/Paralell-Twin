-- Subscriber-scoped Gift request idempotency for the Development mock economy.
-- Apply only to Development while building this prototype. Production changes
-- are applied through the normal Publish schema diff.
BEGIN;

ALTER TABLE gift_events
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;

CREATE UNIQUE INDEX IF NOT EXISTS gift_events_subscriber_idempotency_key
  ON gift_events (subscriber_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

COMMIT;
