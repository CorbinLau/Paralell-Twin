/** Format-specific validators stay behind a format-neutral protected-audio API. */
export type ProtectedAudioValidation = { ok: true; mimeType: 'audio/wav'; extension: string; durationMs: number }
  | { ok: false; reason: 'unsupported_mime_type' | 'invalid_signature' | 'invalid_size' };
export function validateProtectedAudio(mime: string, size: number, bytes: Uint8Array, maximum = 10485760): ProtectedAudioValidation {
  if (mime !== 'audio/wav') return { ok: false, reason: 'unsupported_mime_type' };
  if (!Number.isInteger(size) || size < 1 || size > maximum || size !== bytes.byteLength) return { ok: false, reason: 'invalid_size' };
  const invalid = { ok: false, reason: 'invalid_signature' } as const;
  if (size < 44) return invalid;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number) => String.fromCharCode(...bytes.slice(offset, offset + 4));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE' || view.getUint32(4, true) + 8 !== size) return invalid;
  let offset = 12, byteRate = 0, blockAlign = 0, dataSize = 0, chunks = 0;
  while (offset < size) {
    if (offset + 8 > size || ++chunks > 512) return invalid;
    const length = view.getUint32(offset + 4, true), start = offset + 8;
    if (start + length > size) return invalid;
    if (tag(offset) === 'fmt ') {
      if (byteRate || length !== 16 || view.getUint16(start, true) !== 1) return invalid;
      const channels = view.getUint16(start + 2, true), rate = view.getUint32(start + 4, true), bits = view.getUint16(start + 14, true);
      byteRate = view.getUint32(start + 8, true); blockAlign = view.getUint16(start + 12, true);
      if (![1, 2].includes(channels) || rate < 8000 || rate > 96000 || ![8, 16, 24, 32].includes(bits) ||
          blockAlign !== channels * bits / 8 || byteRate !== rate * blockAlign) return invalid;
    } else if (tag(offset) === 'data') {
      if (dataSize || !length) return invalid;
      dataSize = length;
    }
    offset = start + length + (length % 2);
  }
  if (offset !== size || !byteRate || !dataSize || dataSize % blockAlign) return invalid;
  return { ok: true, mimeType: 'audio/wav', extension: 'wav', durationMs: dataSize / byteRate * 1000 };
}
