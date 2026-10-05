import { NextResponse } from 'next/server';
import { currentUserId, requireCreatorForUser, accessErrorResponse } from '@/lib/actor';
import { getDb } from '@/lib/db';
import { getProtectedMediaStorage } from '@/lib/protectedMediaStorage';
import { PROTECTED_MEDIA_MAX_BYTES } from '@/lib/protectedMedia';
import { deliverCreatorRecordedVoiceV1, RecordedVoiceError } from '@/lib/creatorRecordedVoice';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };
export async function POST(request: Request, context: { params: Promise<{ relationshipId: string }> }) {
  try {
    const userId = await currentUserId();
    await requireCreatorForUser(userId);
    const { relationshipId } = await context.params;
    const length = Number(request.headers.get('content-length'));
    if (Number.isFinite(length) && length > PROTECTED_MEDIA_MAX_BYTES + 100000) {
      return NextResponse.json({ error: 'Voice upload is too large.' }, { status: 400, headers });
    }
    let form: FormData;
    try { form = await request.formData(); } catch { throw new RecordedVoiceError(400, 'Invalid Voice upload.'); }
    const fields = new Set(['file', 'requestId', 'voiceProvenance', 'transcript']);
    for (const key of form.keys()) {
      if (!fields.has(key) || form.getAll(key).length !== 1) throw new RecordedVoiceError(400, 'Invalid Voice upload fields.');
    }
    const file = form.get('file'), requestId = form.get('requestId'), transcript = form.get('transcript');
    if (!(file instanceof File) || file.size < 1 || file.size > PROTECTED_MEDIA_MAX_BYTES ||
        typeof requestId !== 'string' || (transcript !== null && typeof transcript !== 'string') ||
        form.get('voiceProvenance') !== 'CREATOR_PERSONALLY_RECORDED') {
      throw new RecordedVoiceError(400, 'Invalid personally recorded Voice upload.');
    }
    const message = await deliverCreatorRecordedVoiceV1(getDb(), {
      upload: async (key, bytes) => {
        const result = await getProtectedMediaStorage().uploadFromBytes(key, Buffer.from(bytes));
        if (!result.ok) throw new RecordedVoiceError(503, 'Protected Voice storage unavailable.');
      },
    }, userId, { relationshipId, requestId, personallyRecorded: true, mimeType: file.type,
      filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()), transcript: transcript ?? undefined });
    return NextResponse.json({ message }, { headers });
  } catch (error) {
    if (error instanceof RecordedVoiceError) return NextResponse.json({ error: error.message }, { status: error.status, headers });
    return accessErrorResponse(error) ?? NextResponse.json({ error: 'Voice delivery unavailable.' }, { status: 503, headers });
  }
}
