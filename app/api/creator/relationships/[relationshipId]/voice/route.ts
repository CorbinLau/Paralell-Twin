import { currentUserId, requireCreatorForUser, accessErrorResponse } from '@/lib/actor';
import { getDb } from '@/lib/db';
import { getProtectedMediaStorage } from '@/lib/protectedMediaStorage';
import { deliverCreatorRecordedVoiceV1, RecordedVoiceError } from '@/lib/creatorRecordedVoice';
import { handleCreatorRecordedVoicePost } from '@/lib/creatorRecordedVoiceRoute';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function POST(request: Request, context: { params: Promise<{ relationshipId: string }> }) {
  return handleCreatorRecordedVoicePost(request, context.params, {
    currentUserId,
    authorizeCreator: requireCreatorForUser,
    deliver: (userId, input) => deliverCreatorRecordedVoiceV1(getDb(), {
      upload: async (key, bytes) => {
        const result = await getProtectedMediaStorage().uploadFromBytes(key, Buffer.from(bytes));
        if (!result.ok) throw new RecordedVoiceError(503, 'Protected Voice storage unavailable.');
      },
    }, userId, input),
    accessErrorResponse,
  });
}
