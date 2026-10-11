import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { NextResponse } from "next/server";
import { RecordedVoiceError } from "../lib/creatorRecordedVoice";
import {
  handleCreatorRecordedVoicePost,
  MAX_VOICE_MULTIPART_BODY_BYTES,
} from "../lib/creatorRecordedVoiceRoute";

const params = Promise.resolve({ relationshipId: "relationship-a" });
class RouteAccessError extends Error {
  constructor(readonly status: number) { super("Route access denied."); }
}

function dependencies(overrides: {
  currentUserId?: () => Promise<string>;
  authorizeCreator?: (userId: string) => Promise<unknown>;
  deliver?: (userId: string, input: { relationshipId: string; bytes: Uint8Array }) => Promise<unknown>;
} = {}) {
  let deliveries = 0;
  const deps = {
    currentUserId: overrides.currentUserId ?? (async () => "creator-user"),
    authorizeCreator: overrides.authorizeCreator ?? (async () => ({ creatorId: "creator-a" })),
    deliver: async (userId: string, input: any) => {
      deliveries++;
      return overrides.deliver
        ? overrides.deliver(userId, input)
        : { id: "message-a", relationshipId: input.relationshipId };
    },
    accessErrorResponse: (error: unknown) => error instanceof RouteAccessError
      ? NextResponse.json({ error: error.message }, { status: error.status })
      : null,
  };
  return { deps, deliveryCount: () => deliveries };
}

function multipartForm(fileBytes = new Uint8Array([1, 2, 3])) {
  const form = new FormData();
  form.append("file", new Blob([fileBytes], { type: "audio/wav" }), "recording.wav");
  form.append("requestId", "e1a0d52f-3453-4a2d-bdf6-1730510131ac");
  form.append("voiceProvenance", "CREATOR_PERSONALLY_RECORDED");
  return form;
}

async function formRequest(form: FormData, contentLength?: string) {
  const encoded = new Request("http://local.test/voice", { method: "POST", body: form });
  const bytes = new Uint8Array(await encoded.arrayBuffer());
  const headers = new Headers({ "content-type": encoded.headers.get("content-type")! });
  if (contentLength !== undefined) headers.set("content-length", contentLength);
  return new Request("http://local.test/voice", { method: "POST", headers, body: bytes });
}

function streamedRequest(
  chunks: Uint8Array[],
  extraHeaders: Record<string, string> = {},
  closeWhenDone = true,
) {
  let next = 0, cancelled = false;
  const contentType = "multipart/form-data; boundary=voice-test-boundary";
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (next < chunks.length) controller.enqueue(chunks[next++]);
      else if (closeWhenDone) controller.close();
      else controller.enqueue(new Uint8Array([0]));
    },
    cancel() { cancelled = true; },
  });
  const request = new Request("http://local.test/voice", {
    method: "POST",
    headers: { "content-type": contentType, ...extraHeaders },
    body: stream,
    duplex: "half",
  } as RequestInit);
  return { request, wasCancelled: () => cancelled };
}

test("authenticated Creator can submit bounded multipart data without Content-Length", async () => {
  const { deps, deliveryCount } = dependencies();
  const response = await handleCreatorRecordedVoicePost(await formRequest(multipartForm()), params, deps);
  assert.equal(response.status, 200);
  assert.equal(deliveryCount(), 1);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("unauthenticated request is rejected before its body is read", async () => {
  let bodyPulls = 0;
  const stream = new ReadableStream<Uint8Array>({ pull() { bodyPulls++; } });
  const request = new Request("http://local.test/voice", {
    method: "POST", headers: { "content-type": "multipart/form-data; boundary=x" },
    body: stream, duplex: "half",
  } as RequestInit);
  const { deps, deliveryCount } = dependencies({
    currentUserId: async () => { throw new RouteAccessError(401); },
  });
  const response = await handleCreatorRecordedVoicePost(request, params, deps);
  assert.equal(response.status, 401);
  assert.equal(deliveryCount(), 0);
  assert.ok(bodyPulls <= 1);
});

test("unlinked Creator is rejected before multipart parsing or delivery", async () => {
  const { deps, deliveryCount } = dependencies({
    authorizeCreator: async () => { throw new RouteAccessError(403); },
  });
  const request = await formRequest(multipartForm());
  const response = await handleCreatorRecordedVoicePost(request, params, deps);
  assert.equal(response.status, 403);
  assert.equal(deliveryCount(), 0);
});

test("malformed Content-Length is rejected and its body is cancelled", async () => {
  const { request, wasCancelled } = streamedRequest([new Uint8Array([1, 2])], { "content-length": "2x" });
  const { deps, deliveryCount } = dependencies();
  const response = await handleCreatorRecordedVoicePost(request, params, deps);
  assert.equal(response.status, 400);
  assert.equal(wasCancelled(), true);
  assert.equal(deliveryCount(), 0);
});

test("declared oversized Content-Length is rejected before reading", async () => {
  const { request, wasCancelled } = streamedRequest([], {
    "content-length": String(MAX_VOICE_MULTIPART_BODY_BYTES + 1),
  }, false);
  const { deps, deliveryCount } = dependencies();
  const response = await handleCreatorRecordedVoicePost(request, params, deps);
  assert.equal(response.status, 413);
  assert.equal(wasCancelled(), true);
  assert.equal(deliveryCount(), 0);
});

test("actual streamed bytes exceeding the total limit are cancelled", async () => {
  const { request, wasCancelled } = streamedRequest([
    new Uint8Array(4 * 1024 * 1024),
    new Uint8Array(4 * 1024 * 1024),
    new Uint8Array(3 * 1024 * 1024),
  ], {}, false);
  const { deps, deliveryCount } = dependencies();
  const response = await handleCreatorRecordedVoicePost(request, params, deps);
  assert.equal(response.status, 413);
  assert.equal(wasCancelled(), true);
  assert.equal(deliveryCount(), 0);
});

test("oversized multipart fields are rejected by the total-body cap before parsing", async () => {
  const boundary = "voice-test-boundary";
  const encoder = new TextEncoder();
  const prefix = encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="unexpected"\r\n\r\n`);
  const suffix = encoder.encode(`\r\n--${boundary}--\r\n`);
  const oversizedField = new Uint8Array(MAX_VOICE_MULTIPART_BODY_BYTES - prefix.byteLength + 1);
  const { request, wasCancelled } = streamedRequest([prefix, oversizedField, suffix], {}, false);
  const { deps, deliveryCount } = dependencies();
  const response = await handleCreatorRecordedVoicePost(request, params, deps);
  assert.equal(response.status, 413);
  assert.equal(wasCancelled(), true);
  assert.equal(deliveryCount(), 0);
});

test("file size remains capped at 10 MiB inside the total-body allowance", async () => {
  const { deps, deliveryCount } = dependencies();
  const response = await handleCreatorRecordedVoicePost(
    await formRequest(multipartForm(new Uint8Array(10 * 1024 * 1024 + 1))),
    params,
    deps,
  );
  assert.equal(response.status, 400);
  assert.equal(deliveryCount(), 0);
});

test("relationship denial from delivery creates no route-level side effect", async () => {
  const { deps, deliveryCount } = dependencies({
    deliver: async () => { throw new RecordedVoiceError(404, "Relationship not found."); },
  });
  const response = await handleCreatorRecordedVoicePost(await formRequest(multipartForm()), params, deps);
  assert.equal(response.status, 404);
  assert.equal(deliveryCount(), 1);
});

test("protected WAV GET authorizes before opening the private storage stream", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/media/[mediaId]/route.ts"), "utf8");
  const mediaType = route.indexOf("mediaType: row.media_type");
  const decision = route.indexOf("decideProtectedMediaAccess({");
  const denial = route.indexOf("if (!decision.allowed) return notFound();");
  const stream = route.indexOf("downloadAsStream(");
  assert.ok(decision >= 0 && decision < mediaType);
  assert.ok(mediaType < denial && denial < stream);
});
