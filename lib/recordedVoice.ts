/** Voice remains the primary medium. Future provenance values are reserved only. */
export type VoiceProvenance = 'CREATOR_PERSONALLY_RECORDED' | 'CREATOR_PRERECORDED' | 'SYNTHETIC_AUTHORIZED';
export type VoiceTranscript = { status: 'provided'; text: string; provenance: 'CREATOR_PROVIDED' }
  | { status: 'unknown'; reason: 'NOT_PROVIDED' | 'ACCESS_UNAVAILABLE' };
export type RecordedVoiceDeliveryV1 = {
  modality: 'RECORDED_VOICE'; mediaId: string; libraryAssetId: string;
  voiceProvenance: 'CREATOR_PERSONALLY_RECORDED';
  voice: { version: 'VOICE_DELIVERY_V1'; primaryMedium: 'VOICE'; mimeType: 'audio/wav';
    durationMs: number; transcript: VoiceTranscript };
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function isVoiceId(value: unknown): value is string { return typeof value === 'string' && uuid.test(value); }
export function voiceTranscript(value: unknown): VoiceTranscript {
  if (value === undefined || value === null || value === '') return { status: 'unknown', reason: 'NOT_PROVIDED' };
  if (typeof value !== 'string' || !value.trim() || value.length > 10000) throw new RangeError('Invalid optional transcript.');
  return { status: 'provided', text: value, provenance: 'CREATOR_PROVIDED' };
}
/** Strict allowlist: private object keys, hashes and future provenance never serialize. */
export function parseRecordedVoiceDelivery(value: unknown): RecordedVoiceDeliveryV1 | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const d = value as Record<string, unknown>;
  if (d.modality !== 'RECORDED_VOICE' || d.voiceProvenance !== 'CREATOR_PERSONALLY_RECORDED' ||
      !isVoiceId(d.mediaId) || !isVoiceId(d.libraryAssetId) || !d.voice || typeof d.voice !== 'object') return undefined;
  const v = d.voice as Record<string, unknown>;
  if (v.version !== 'VOICE_DELIVERY_V1' || v.primaryMedium !== 'VOICE' || v.mimeType !== 'audio/wav' ||
      typeof v.durationMs !== 'number' || !Number.isFinite(v.durationMs) || v.durationMs <= 0) return undefined;
  let transcript: VoiceTranscript = { status: 'unknown', reason: 'NOT_PROVIDED' };
  if (v.transcript && typeof v.transcript === 'object') {
    const t = v.transcript as Record<string, unknown>;
    if (t.status === 'provided') {
      if (t.provenance !== 'CREATOR_PROVIDED') return undefined;
      try { transcript = voiceTranscript(t.text); } catch { return undefined; }
      if (transcript.status !== 'provided') return undefined;
    } else if (t.status !== 'unknown' || !['NOT_PROVIDED', 'ACCESS_UNAVAILABLE'].includes(String(t.reason))) return undefined;
    else transcript = { status: 'unknown', reason: t.reason as 'NOT_PROVIDED' | 'ACCESS_UNAVAILABLE' };
  }
  return { modality: 'RECORDED_VOICE', mediaId: d.mediaId, libraryAssetId: d.libraryAssetId,
    voiceProvenance: 'CREATOR_PERSONALLY_RECORDED', voice: { version: 'VOICE_DELIVERY_V1', primaryMedium: 'VOICE',
      mimeType: v.mimeType, durationMs: v.durationMs, transcript } };
}
