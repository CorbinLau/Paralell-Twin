-- Additive protected recorded Voice V1. Apply explicitly to Development only.
-- No object bytes, identity changes, pricing changes or data backfills.
BEGIN;

ALTER TABLE creator_content_items DROP CONSTRAINT creator_content_items_media_type_check;
ALTER TABLE creator_content_items ADD CONSTRAINT creator_content_items_media_type_check
  CHECK (media_type IN ('PHOTO', 'VIDEO', 'RECORDED_VOICE'));
ALTER TABLE creator_content_items ADD CONSTRAINT creator_content_items_recorded_voice_scope_check
  CHECK (media_type <> 'RECORDED_VOICE' OR (
    visibility = 'SPECIFIC_RELATIONSHIP' AND specific_relationship_id IS NOT NULL
    AND twin_permission = 'HUMAN_ONLY' AND routing_status = 'INACTIVE'
  ));
ALTER TABLE creator_protected_media DROP CONSTRAINT creator_protected_media_media_type_check;
ALTER TABLE creator_protected_media DROP CONSTRAINT creator_protected_media_mime_type_check;
ALTER TABLE creator_protected_media ADD CONSTRAINT creator_protected_media_media_type_check
  CHECK (media_type IN ('PHOTO', 'VIDEO', 'RECORDED_VOICE'));
ALTER TABLE creator_protected_media ADD CONSTRAINT creator_protected_media_mime_type_check
  CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/webm', 'audio/wav'));
ALTER TABLE creator_protected_media ADD CONSTRAINT creator_protected_media_audio_consistency_check
  CHECK ((media_type = 'RECORDED_VOICE' AND mime_type = 'audio/wav')
    OR (media_type <> 'RECORDED_VOICE' AND mime_type <> 'audio/wav'));

COMMIT;
