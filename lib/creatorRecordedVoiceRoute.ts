import { NextResponse } from "next/server";
import type { RecordedVoiceInput } from "./creatorRecordedVoice";
import { RecordedVoiceError } from "./creatorRecordedVoice";
import { PROTECTED_MEDIA_MAX_BYTES } from "./protectedMedia";

export const MAX_VOICE_MULTIPART_BODY_BYTES = PROTECTED_MEDIA_MAX_BYTES + 64 * 1024;

type RouteParams = Promise<{ relationshipId: string }>;
export type CreatorRecordedVoiceRouteDependencies = {
  currentUserId(): Promise<string>;
  authorizeCreator(userId: string): Promise<unknown>;
  deliver(userId: string, input: RecordedVoiceInput): Promise<unknown>;
  accessErrorResponse(error: unknown): NextResponse | null;
};

type BoundedBody =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; status: 400 | 413; message: string };

async function cancelBody(request: Request) {
  try { await request.body?.cancel(); } catch { /* Preserve the intended HTTP error. */ }
}

async function readBoundedBody(request: Request): Promise<BoundedBody> {
  const rawLength = request.headers.get("content-length");
  let declaredLength: number | undefined;
  if (rawLength !== null) {
    if (!/^\d+$/.test(rawLength)) {
      await cancelBody(request);
      return { ok: false, status: 400, message: "Invalid Content-Length." };
    }
    declaredLength = Number(rawLength);
    if (!Number.isSafeInteger(declaredLength)) {
      await cancelBody(request);
      return { ok: false, status: 400, message: "Invalid Content-Length." };
    }
    if (declaredLength > MAX_VOICE_MULTIPART_BODY_BYTES) {
      await cancelBody(request);
      return { ok: false, status: 413, message: "Voice upload is too large." };
    }
  }

  if (!request.body) {
    if (declaredLength && declaredLength !== 0) {
      return { ok: false, status: 400, message: "Content-Length does not match the request body." };
    }
    return { ok: true, bytes: new Uint8Array() };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (value.byteLength > MAX_VOICE_MULTIPART_BODY_BYTES - total) {
        try { await reader.cancel(); } catch { /* Preserve the size rejection. */ }
        return { ok: false, status: 413, message: "Voice upload is too large." };
      }
      total += value.byteLength;
      chunks.push(value);
    }
  } catch {
    try { await reader.cancel(); } catch { /* Preserve the read failure. */ }
    return { ok: false, status: 400, message: "Unable to read Voice upload." };
  } finally {
    try { reader.releaseLock(); } catch { /* Reader may already have been cancelled. */ }
  }

  if (declaredLength !== undefined && declaredLength !== total) {
    return { ok: false, status: 400, message: "Content-Length does not match the request body." };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

export async function handleCreatorRecordedVoicePost(
  request: Request,
  routeParams: RouteParams,
  dependencies: CreatorRecordedVoiceRouteDependencies,
): Promise<NextResponse> {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const userId = await dependencies.currentUserId();
    await dependencies.authorizeCreator(userId);
    const { relationshipId } = await routeParams;
    const contentType = request.headers.get("content-type");
    if (!contentType || !/^multipart\/form-data\s*;/i.test(contentType)) {
      await cancelBody(request);
      throw new RecordedVoiceError(400, "Invalid Voice upload.");
    }
    const bounded = await readBoundedBody(request);
    if (!bounded.ok) {
      return NextResponse.json({ error: bounded.message }, { status: bounded.status, headers });
    }
    let form: FormData;
    try {
      form = await new Response(bounded.bytes.buffer as ArrayBuffer, {
        headers: { "Content-Type": contentType },
      }).formData();
    } catch {
      throw new RecordedVoiceError(400, "Invalid Voice upload.");
    }
    const fields = new Set(["file", "requestId", "voiceProvenance", "transcript"]);
    for (const key of form.keys()) {
      if (!fields.has(key) || form.getAll(key).length !== 1) {
        throw new RecordedVoiceError(400, "Invalid Voice upload fields.");
      }
    }
    const file = form.get("file"), requestId = form.get("requestId"), transcript = form.get("transcript");
    if (!(file instanceof File) || file.size < 1 || file.size > PROTECTED_MEDIA_MAX_BYTES ||
        typeof requestId !== "string" || (transcript !== null && typeof transcript !== "string") ||
        form.get("voiceProvenance") !== "CREATOR_PERSONALLY_RECORDED") {
      throw new RecordedVoiceError(400, "Invalid personally recorded Voice upload.");
    }
    const input: RecordedVoiceInput = {
      relationshipId, requestId, personallyRecorded: true,
      mimeType: file.type, filename: file.name, bytes: new Uint8Array(await file.arrayBuffer()),
      transcript: transcript ?? undefined,
    };
    const message = await dependencies.deliver(userId, input);
    return NextResponse.json({ message }, { headers });
  } catch (error) {
    await cancelBody(request);
    if (error instanceof RecordedVoiceError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    }
    return dependencies.accessErrorResponse(error) ??
      NextResponse.json({ error: "Voice delivery unavailable." }, { status: 503, headers });
  }
}
