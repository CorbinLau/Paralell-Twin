import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canTwinUseProtectedMedia,
  decideProtectedMediaAccess,
  isProtectedMediaContentTypeCompatible,
  PROTECTED_IMAGE_MAX_BYTES,
  PROTECTED_MEDIA_MAX_BYTES,
  projectProtectedMediaContent,
  protectedMediaObjectKey,
  protectedMediaNotFoundPayload,
  protectedMediaReference,
  sanitizeOriginalFilename,
  validateProtectedImage,
  validateProtectedMedia,
  type ProtectedMediaAccessRecord,
  type ProtectedMediaActor,
} from "../lib/protectedMedia";

const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const mp4Header = new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
const mediaId = "dfc3f9ad-7a6c-4a53-94dd-782b4ee61fa7";

const subscriberMedia: ProtectedMediaAccessRecord = {
  creatorId: "creator-a",
  visibility: "SUBSCRIBER",
  publicationState: "PUBLISHED",
  deletionRequestedAt: null,
  creatorPublicationStatus: "PUBLISHED",
  specificRelationshipId: null,
};

function actor(overrides: Partial<ProtectedMediaActor> = {}): ProtectedMediaActor {
  return {
    creatorId: null,
    subscriberId: null,
    relationshipId: null,
    subscriptions: [],
    ...overrides,
  };
}

test("protected originals use a private object key, never a public asset path", () => {
  const key = protectedMediaObjectKey(mediaId, "image/png");
  assert.equal(key, `protected-creator-content/${mediaId}.png`);
  assert.equal(key.startsWith("public/"), false);
  assert.equal(key.includes("/public/"), false);
  assert.equal(protectedMediaReference(mediaId), `/api/media/${mediaId}`);
  assert.equal(protectedMediaReference(mediaId).startsWith("https://"), false);
  assert.equal(protectedMediaReference(mediaId).includes(key), false);
});

test("upload validation checks actual image signatures, supported MIME types, and the size limit", () => {
  assert.deepEqual(validateProtectedImage("image/png", pngHeader.byteLength, pngHeader), {
    ok: true,
    mimeType: "image/png",
    extension: "png",
  });
  assert.deepEqual(
    validateProtectedImage("image/jpeg", pngHeader.byteLength, pngHeader),
    { ok: false, reason: "invalid_signature" },
  );
  assert.deepEqual(
    validateProtectedImage("image/svg+xml", pngHeader.byteLength, pngHeader),
    { ok: false, reason: "unsupported_mime_type" },
  );
  assert.deepEqual(
    validateProtectedImage("image/png", PROTECTED_IMAGE_MAX_BYTES + 1, new Uint8Array(PROTECTED_IMAGE_MAX_BYTES + 1)),
    { ok: false, reason: "invalid_size" },
  );
  assert.equal(sanitizeOriginalFilename("../../secret\r\n.png", "png"), "secret.png");
  assert.equal(sanitizeOriginalFilename("holiday.exe", "png"), "holiday.png");
});

test("protected media validation permits signature-matched pilot video without weakening image validation", () => {
  assert.deepEqual(validateProtectedMedia("video/mp4", mp4Header.byteLength, mp4Header), {
    ok: true,
    mimeType: "video/mp4",
    extension: "mp4",
    mediaType: "VIDEO",
  });
  assert.deepEqual(validateProtectedMedia("video/webm", mp4Header.byteLength, mp4Header), {
    ok: false,
    reason: "invalid_signature",
  });
  assert.equal(PROTECTED_MEDIA_MAX_BYTES, PROTECTED_IMAGE_MAX_BYTES);
  assert.equal(protectedMediaObjectKey(mediaId, "video/mp4"), `protected-creator-content/${mediaId}.mp4`);
  assert.deepEqual(validateProtectedImage("video/mp4", mp4Header.byteLength, mp4Header), {
    ok: false,
    reason: "unsupported_mime_type",
  });
});

test("content with an attached protected image cannot be relabelled as video", () => {
  assert.equal(isProtectedMediaContentTypeCompatible("PHOTO", mediaId), true);
  assert.equal(isProtectedMediaContentTypeCompatible("VIDEO", mediaId), false);
  assert.equal(isProtectedMediaContentTypeCompatible("VIDEO", null), true);
  assert.equal(isProtectedMediaContentTypeCompatible("VIDEO", mediaId, "VIDEO"), true);
  assert.equal(isProtectedMediaContentTypeCompatible("PHOTO", mediaId, "VIDEO"), false);
});

test("anonymous and unentitled viewers cannot read subscriber media", () => {
  assert.equal(decideProtectedMediaAccess(subscriberMedia, actor()).allowed, false);
  assert.equal(decideProtectedMediaAccess(subscriberMedia, actor({
    subscriberId: "subscriber-a",
    subscriptions: [{ creatorId: "creator-a", subscriberId: "subscriber-a", status: "ENDED" }],
  })).allowed, false);
});

test("an active subscription is scoped to the exact Subscriber and Creator", () => {
  assert.deepEqual(decideProtectedMediaAccess(subscriberMedia, actor({
    subscriberId: "subscriber-a",
    subscriptions: [{ creatorId: "creator-a", subscriberId: "subscriber-a", status: "ACTIVE" }],
  })), { allowed: true, reasonCode: "active_subscription" });
  assert.equal(decideProtectedMediaAccess(subscriberMedia, actor({
    subscriberId: "subscriber-b",
    subscriptions: [{ creatorId: "creator-a", subscriberId: "subscriber-a", status: "ACTIVE" }],
  })).allowed, false);
  assert.equal(decideProtectedMediaAccess(subscriberMedia, actor({
    subscriberId: "subscriber-a",
    subscriptions: [{ creatorId: "creator-b", subscriberId: "subscriber-a", status: "ACTIVE" }],
  })).allowed, false);
});

test("durable deletion intent overrides Subscriber audience, entitlement, and Twin permission", () => {
  const deletionRequested = {
    ...subscriberMedia,
    deletionRequestedAt: "2026-09-28T00:00:00.000Z",
    twinPermission: "TWIN_ALLOWED" as const,
  };
  const entitledSubscriber = actor({
    subscriberId: "subscriber-a",
    subscriptions: [{ creatorId: "creator-a", subscriberId: "subscriber-a", status: "ACTIVE" }],
  });

  assert.deepEqual(decideProtectedMediaAccess(deletionRequested, entitledSubscriber), {
    allowed: false,
    reasonCode: "deletion_requested",
  });
  assert.equal(decideProtectedMediaAccess({
    ...deletionRequested,
    visibility: "PUBLIC",
  }, actor()).allowed, false);
  assert.equal(decideProtectedMediaAccess({
    ...deletionRequested,
    visibility: "SPECIFIC_RELATIONSHIP",
    specificRelationshipId: "relationship-a",
  }, actor({ subscriberId: "subscriber-a", relationshipId: "relationship-a" })).allowed, false);
  assert.equal(canTwinUseProtectedMedia(deletionRequested, entitledSubscriber), false);
  assert.equal(canTwinUseProtectedMedia(deletionRequested, actor({ creatorId: "creator-a" })), false);
  assert.deepEqual(decideProtectedMediaAccess(deletionRequested, actor({ creatorId: "creator-a" })), {
    allowed: true,
    reasonCode: "creator_owner",
  });
});

test("Creator self-access works while another Creator cannot access creator-only media", () => {
  const creatorOnly = { ...subscriberMedia, visibility: "CREATOR_ONLY" as const };
  assert.equal(decideProtectedMediaAccess(creatorOnly, actor({ creatorId: "creator-a" })).allowed, true);
  assert.equal(decideProtectedMediaAccess(creatorOnly, actor({ creatorId: "creator-b" })).allowed, false);
  assert.equal(decideProtectedMediaAccess(creatorOnly, actor({
    subscriberId: "subscriber-a",
    subscriptions: [{ creatorId: "creator-a", subscriberId: "subscriber-a", status: "ACTIVE" }],
  })).allowed, false);
});

test("specific-relationship media requires the exact relationship and an active subscription", () => {
  const oneRelationship = {
    ...subscriberMedia,
    visibility: "SPECIFIC_RELATIONSHIP" as const,
    specificRelationshipId: "relationship-a",
  };
  const activeSubscription = [{
    creatorId: "creator-a",
    subscriberId: "subscriber-a",
    status: "ACTIVE" as const,
  }];

  assert.deepEqual(decideProtectedMediaAccess(oneRelationship, actor({
    subscriberId: "subscriber-a",
    relationshipId: "relationship-a",
    subscriptions: activeSubscription,
  })), { allowed: true, reasonCode: "matching_relationship" });
  assert.deepEqual(decideProtectedMediaAccess(oneRelationship, actor({
    subscriberId: "subscriber-a",
    relationshipId: "relationship-a",
  })), { allowed: false, reasonCode: "subscription_required" });
  assert.deepEqual(decideProtectedMediaAccess(oneRelationship, actor({
    subscriberId: "subscriber-a",
    relationshipId: "relationship-a",
    subscriptions: [{
      creatorId: "creator-a",
      subscriberId: "subscriber-a",
      status: "ENDED",
    }],
  })), { allowed: false, reasonCode: "subscription_required" });
  assert.deepEqual(decideProtectedMediaAccess(oneRelationship, actor({
    subscriberId: "subscriber-a",
    relationshipId: "relationship-b",
    subscriptions: activeSubscription,
  })), { allowed: false, reasonCode: "relationship_mismatch" });
  assert.equal(decideProtectedMediaAccess(oneRelationship, actor({
    subscriberId: "subscriber-b",
    relationshipId: "relationship-b",
    subscriptions: activeSubscription,
  })).allowed, false);
  assert.equal(decideProtectedMediaAccess(oneRelationship, actor({
    relationshipId: "relationship-a",
  })).allowed, false);
});

test("protected media endpoint denies before opening the storage stream", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/media/[mediaId]/route.ts"), "utf8");
  const decision = route.indexOf("decideProtectedMediaAccess({");
  const denial = route.indexOf("if (!decision.allowed) return notFound();");
  const stream = route.indexOf("downloadAsStream(");

  assert.ok(decision >= 0 && decision < denial);
  assert.ok(denial < stream);
  const store = readFileSync(resolve(process.cwd(), "lib/protectedMediaAccessStore.ts"), "utf8");
  assert.match(route, /getProtectedMediaActor\(userId, row.creator_id\)/);
  assert.match(store, /FROM relationship_subscriptions/);
});

test("public media is public-safe only while both content and Creator are published", () => {
  const everyone = { ...subscriberMedia, visibility: "PUBLIC" as const };
  assert.equal(decideProtectedMediaAccess(everyone, actor()).allowed, true);
  assert.equal(decideProtectedMediaAccess({ ...everyone, publicationState: "DRAFT" }, actor()).allowed, false);
  assert.equal(decideProtectedMediaAccess({
    ...everyone,
    creatorPublicationStatus: "DRAFT",
  }, actor()).allowed, false);
});

test("Human-only images remain viewable by entitled Subscribers but not Twin-eligible", () => {
  const humanOnly = { ...subscriberMedia, twinPermission: "HUMAN_ONLY" as const };
  const entitledSubscriber = actor({
    subscriberId: "subscriber-a",
    subscriptions: [{ creatorId: "creator-a", subscriberId: "subscriber-a", status: "ACTIVE" }],
  });
  assert.equal(decideProtectedMediaAccess(humanOnly, entitledSubscriber).allowed, true);
  assert.equal(canTwinUseProtectedMedia(humanOnly, entitledSubscriber), false);
  assert.equal(canTwinUseProtectedMedia({ ...humanOnly, twinPermission: "TWIN_ALLOWED" }, entitledSubscriber), true);
});

test("locked content keeps only safe teaser data and omits protected delivery references", () => {
  const content = {
    id: "content-a",
    mediaType: "PHOTO",
    caption: "Private moment",
    teaser: "A small preview",
    visibility: "SUBSCRIBER" as const,
    protectedMediaId: mediaId,
    legacyMediaReference: `/api/media/${mediaId}`,
    storageObjectKey: `protected-creator-content/${mediaId}.png`,
    bucketId: "replit-objstore-71d93c76-7b3f-45b4-9571-2f6da20c9e1c",
    bytes: pngHeader,
  };
  const payload = projectProtectedMediaContent(content, false);
  assert.deepEqual(payload, {
    id: "content-a",
    mediaType: "PHOTO",
    caption: "Private moment",
    teaser: "A small preview",
    visibility: "SUBSCRIBER",
    locked: true,
  });
  assert.equal("mediaReference" in payload, false);
  assert.equal("storageObjectKey" in payload, false);
  assert.equal("bucketId" in payload, false);
  assert.equal("bytes" in payload, false);
  const deniedResponse = JSON.stringify(protectedMediaNotFoundPayload());
  assert.equal(deniedResponse.includes("replit-objstore-"), false);
  assert.equal(deniedResponse.includes("storage_object_key"), false);
  assert.equal(deniedResponse.includes("protected-creator-content"), false);
});

test("Creator Preview and legacy sample content expose only safe app or sample references", () => {
  const protectedPayload = projectProtectedMediaContent({
    id: "content-a",
    mediaType: "PHOTO",
    caption: "",
    teaser: "",
    visibility: "SUBSCRIBER",
    protectedMediaId: mediaId,
    legacyMediaReference: "",
  }, true);
  assert.equal(protectedPayload.mediaReference, `/api/media/${mediaId}`);
  assert.equal(protectedPayload.mediaReference.startsWith("https://"), false);

  const legacyPayload = projectProtectedMediaContent({
    id: "sample-a",
    mediaType: "PHOTO",
    caption: "",
    teaser: "",
    visibility: "PUBLIC",
    protectedMediaId: null,
    legacyMediaReference: "/demo-media/review-public-sample.svg",
  }, true);
  assert.equal(legacyPayload.mediaReference, "/demo-media/review-public-sample.svg");
});
