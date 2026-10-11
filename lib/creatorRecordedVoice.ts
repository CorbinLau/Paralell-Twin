import { createHash, randomUUID } from 'node:crypto';
import { validateProtectedAudio } from './protectedAudio';
import { protectedMediaObjectKey, protectedMediaReference, sanitizeOriginalFilename,
  decideProtectedMediaAccess } from './protectedMedia';
import { getProtectedMediaRecord } from './protectedMediaAccessStore';
import { isVoiceId, voiceTranscript, parseRecordedVoiceDelivery, type RecordedVoiceDeliveryV1 } from './recordedVoice';
import { recordHumanAppearanceEvent } from './relationshipEvents';
import type { SnapshotDatabase } from './relationshipSnapshot';

export class RecordedVoiceError extends Error {
  constructor(readonly status: 400 | 404 | 409 | 503, message: string) { super(message); }
}
export interface ProtectedVoiceStorage { upload(key: string, bytes: Uint8Array): Promise<void> }
export type RecordedVoiceInput = {
  relationshipId: string; requestId: string; personallyRecorded: true;
  mimeType: string; filename: string; bytes: Uint8Array; transcript?: string;
};
export type RecordedVoiceMessageV1 = {
  id: string; relationshipId: string; source: 'human'; sender: 'them'; text: 'Voice message';
  parts: []; createdAt: string; delivery: RecordedVoiceDeliveryV1;
};
type MessageRow = { id: string; created_at: Date | string; role: string; source: string; delivery_payload: unknown };
function message(row: MessageRow, relationshipId: string): RecordedVoiceMessageV1 {
  const delivery = parseRecordedVoiceDelivery(row.delivery_payload);
  if (!delivery || row.role !== 'creator' || row.source !== 'human') throw new RecordedVoiceError(409, 'Voice request conflicts with an existing message.');
  return { id: row.id, relationshipId, source: 'human', sender: 'them', text: 'Voice message', parts: [],
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at, delivery };
}
/** Identity must be trusted server authentication. Bytes go only to existing private storage.
 * Existing relationship/request uniqueness is the retry authority. No generation or transcription.
 */
export async function deliverCreatorRecordedVoiceV1(
  db: SnapshotDatabase, storage: ProtectedVoiceStorage, authenticatedUserId: string, input: RecordedVoiceInput,
): Promise<RecordedVoiceMessageV1> {
  if (!authenticatedUserId?.trim()) throw new RecordedVoiceError(404, 'Relationship not found.');
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(input.relationshipId) || !isVoiceId(input.requestId) || input.personallyRecorded !== true) {
    throw new RecordedVoiceError(400, 'Invalid recorded Voice request.');
  }
  const audio = validateProtectedAudio(input.mimeType, input.bytes.byteLength, input.bytes);
  if (!audio.ok) throw new RecordedVoiceError(400, `Invalid protected audio: ${audio.reason}.`);
  let transcript;
  try { transcript = voiceTranscript(input.transcript); } catch { throw new RecordedVoiceError(400, 'Invalid optional transcript.'); }
  const fingerprint = createHash('sha256').update(input.bytes).update(JSON.stringify(transcript)).digest('hex');
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const resolved = await client.query<{ creator_id: string; subscriber_id: string }>(`/* voice:relationship */
      SELECT r.creator_id, r.subscriber_id FROM relationships r JOIN account_links a ON a.creator_id = r.creator_id
      WHERE a.auth_user_id = $1 AND r.id = $2 FOR UPDATE OF r`, [authenticatedUserId, input.relationshipId]);
    const relationship = resolved.rows[0];
    if (!relationship) throw new RecordedVoiceError(404, 'Relationship not found.');
    const lock = await client.query<{ acquired: boolean }>('SELECT pg_try_advisory_xact_lock(hashtextextended($1, 6106)) AS acquired', [input.relationshipId]);
    if (!lock.rows[0]?.acquired) throw new RecordedVoiceError(409, 'Conversation is active.');
    const existing = await client.query<MessageRow>(`/* voice:retry */
      SELECT id, role, source, created_at, delivery_payload FROM conversation_messages
      WHERE relationship_id = $1 AND request_id = $2::uuid LIMIT 1`, [input.relationshipId, input.requestId]);
    if (existing.rows[0]) {
      const row = existing.rows[0], result = message(row, input.relationshipId);
      const raw = row.delivery_payload as Record<string, unknown>;
      if (raw.recordingFingerprint !== fingerprint) throw new RecordedVoiceError(409, 'Voice request ID was reused with different content.');
      const record = await getProtectedMediaRecord(result.delivery.mediaId, client);
      if (!record || record.media_type !== 'RECORDED_VOICE' || record.voice_delivery_available !== true || record.creator_id !== relationship.creator_id || record.specific_relationship_id !== input.relationshipId ||
          record.deletion_requested_at !== null || record.publication_state !== 'PUBLISHED' ||
          !decideProtectedMediaAccess({ creatorId: record.creator_id, visibility: record.visibility,
            publicationState: record.publication_state, creatorPublicationStatus: record.creator_publication_status,
            deletionRequestedAt: record.deletion_requested_at, specificRelationshipId: record.specific_relationship_id,
            mediaType: record.media_type, twinPermission: record.twin_permission, routingStatus: record.routing_status,
            voiceDeliveryAvailable: record.voice_delivery_available },
          { creatorId: relationship.creator_id, subscriberId: null, relationshipId: null, subscriptions: [] }).allowed) {
        throw new RecordedVoiceError(404, 'Voice is unavailable.');
      }
      await client.query('COMMIT'); return result;
    }
    const mediaId = randomUUID(), contentId = randomUUID(), assetId = randomUUID(), messageId = randomUUID();
    const reference = protectedMediaReference(mediaId), key = protectedMediaObjectKey(mediaId, audio.mimeType);
    const delivery: RecordedVoiceDeliveryV1 = { modality: 'RECORDED_VOICE', mediaId, libraryAssetId: assetId,
      voiceProvenance: 'CREATOR_PERSONALLY_RECORDED', voice: { version: 'VOICE_DELIVERY_V1', primaryMedium: 'VOICE',
        mimeType: audio.mimeType, durationMs: audio.durationMs, transcript } };
    await storage.upload(key, input.bytes);
    await client.query(`/* voice:content */ INSERT INTO creator_content_items
      (id, creator_id, media_type, media_reference, visibility, twin_permission, publication_state, specific_relationship_id, routing_status)
      VALUES ($1, $2, 'RECORDED_VOICE', $3, 'SPECIFIC_RELATIONSHIP', 'HUMAN_ONLY', 'PUBLISHED', $4, 'INACTIVE')`,
    [contentId, relationship.creator_id, reference, input.relationshipId]);
    await client.query(`/* voice:protected */ INSERT INTO creator_protected_media
      (id, creator_id, content_item_id, storage_object_key, media_type, mime_type, original_filename, size_bytes)
      VALUES ($1, $2, $3, $4, 'RECORDED_VOICE', $5, $6, $7)`,
    [mediaId, relationship.creator_id, contentId, key, audio.mimeType, sanitizeOriginalFilename(input.filename, audio.extension), input.bytes.byteLength]);
    await client.query(`/* voice:asset */ INSERT INTO creator_media_assets
      (id, creator_id, media_type, storage_reference, internal_description, subscriber_scope, subscriber_id, twin_delivery_allowed, reuse_allowed)
      VALUES ($1, $2, 'RECORDED_VOICE', $3, 'Creator personally recorded Voice.', 'SPECIFIC_SUBSCRIBER', $4, false, false)`,
    [assetId, relationship.creator_id, reference, relationship.subscriber_id]);
    const inserted = await client.query<MessageRow>(`/* voice:message */ INSERT INTO conversation_messages
      (id, relationship_id, role, source, content, request_id, delivery_payload)
      VALUES ($1, $2, 'creator', 'human', 'Voice message', $3::uuid, $4::jsonb)
      RETURNING id, role, source, created_at, delivery_payload`,
    [messageId, input.relationshipId, input.requestId, JSON.stringify({ ...delivery, recordingFingerprint: fingerprint })]);
    await recordHumanAppearanceEvent(client, input.relationshipId, messageId);
    const result = message(inserted.rows[0], input.relationshipId);
    await client.query('COMMIT'); return result;
  } catch (error) {
    await client.query('ROLLBACK'); throw error;
  } finally { client.release(); }
}
