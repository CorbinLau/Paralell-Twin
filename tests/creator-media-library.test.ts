import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  creatorMediaAccessModeRequiresFutureRouting,
  isCreatorMediaRoutable,
  isCreatorMediaRoutingPermissionValid,
  parseCreatorMediaMetadata,
} from "../lib/creatorMediaLibrary";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("pilot metadata preserves a flexible theme, access mode, PPV price, and routing status", () => {
  assert.deepEqual(parseCreatorMediaMetadata({
    theme: "  night-shift nurse  ",
    accessMode: "PPV",
    ppvPriceCents: "799",
    routingStatus: "READY_FOR_ROUTING",
  }), {
    ok: true,
    value: {
      theme: "night-shift nurse",
      accessMode: "PPV",
      ppvPriceCents: 799,
      routingStatus: "READY_FOR_ROUTING",
    },
  });
  assert.equal(creatorMediaAccessModeRequiresFutureRouting("FOLLOWER"), true);
  assert.equal(creatorMediaAccessModeRequiresFutureRouting("SUBSCRIBER_PPV"), true);
  assert.equal(creatorMediaAccessModeRequiresFutureRouting("PUBLIC"), false);
});

test("PPV prices are required only for paid pilot access modes and remain bounded", () => {
  assert.deepEqual(parseCreatorMediaMetadata({
    theme: "studio",
    accessMode: "PPV",
    ppvPriceCents: null,
    routingStatus: "INACTIVE",
  }), { ok: false, reason: "invalid_price" });
  assert.deepEqual(parseCreatorMediaMetadata({
    theme: "studio",
    accessMode: "PUBLIC",
    ppvPriceCents: 500,
    routingStatus: "INACTIVE",
  }), { ok: false, reason: "invalid_price" });
  assert.deepEqual(parseCreatorMediaMetadata({
    theme: "studio",
    accessMode: "SUBSCRIBER_PPV",
    ppvPriceCents: 100001,
    routingStatus: "INACTIVE",
  }), { ok: false, reason: "invalid_price" });
});

test("only active protected inventory is considered routable", () => {
  assert.equal(isCreatorMediaRoutable({
    routingStatus: "READY_FOR_ROUTING",
    deletionRequestedAt: null,
    hasProtectedMedia: true,
  }), true);
  assert.equal(isCreatorMediaRoutable({
    routingStatus: "INACTIVE",
    deletionRequestedAt: null,
    hasProtectedMedia: true,
  }), false);
  assert.equal(isCreatorMediaRoutable({
    routingStatus: "READY_FOR_ROUTING",
    deletionRequestedAt: "2026-09-29T00:00:00.000Z",
    hasProtectedMedia: true,
  }), false);
  assert.equal(isCreatorMediaRoutable({
    routingStatus: "READY_FOR_ROUTING",
    deletionRequestedAt: null,
    hasProtectedMedia: false,
  }), false);
});

test("ready-for-routing media requires explicit Twin permission", () => {
  assert.equal(isCreatorMediaRoutingPermissionValid({
    routingStatus: "READY_FOR_ROUTING",
    twinPermission: "HUMAN_ONLY",
  }), false);
  assert.equal(isCreatorMediaRoutingPermissionValid({
    routingStatus: "READY_FOR_ROUTING",
    twinPermission: "TWIN_ALLOWED",
  }), true);
  assert.equal(isCreatorMediaRoutingPermissionValid({
    routingStatus: "INACTIVE",
    twinPermission: "HUMAN_ONLY",
  }), true);
});

test("upload, management, schema, and UI encode the targeted pilot boundary", () => {
  const upload = source("app/api/creator-platform/content/upload/route.ts");
  const itemRoute = source("app/api/creator-platform/content/[id]/route.ts");
  const contentRoute = source("app/api/creator-platform/content/route.ts");
  const deliveryRoute = source("app/api/media/[mediaId]/route.ts");
  const library = source("components/creator-platform/CreatorContentLibrary.tsx");
  const dashboard = source("components/creator-platform/CreatorPlatformHome.tsx");
  const schema = source("db/schema.sql");
  const migration = source("db/migrations/009_creator_smart_media_library.sql");

  assert.ok(upload.indexOf("requireCreator()") < upload.indexOf("request.formData()"));
  assert.ok(upload.indexOf("requireCreator()") < upload.indexOf("uploadFromBytes"));
  assert.match(upload, /validateProtectedMedia/);
  assert.match(upload, /theme, access_mode,[\s\S]*ppv_price_cents, routing_status/);
  assert.match(upload, /INSERT INTO creator_protected_media/);
  assert.match(itemRoute, /assertCreatorOwnsResource\(creatorId, existing\.rows\[0\]\.creator_id\)/);
  assert.match(itemRoute, /routing_status = 'INACTIVE'/);
  assert.match(contentRoute, /Upload a private media file before making it ready for routing/);
  assert.match(deliveryRoute, /decideProtectedMediaAccess/);
  assert.match(deliveryRoute, /X-Content-Type-Options/);
  assert.match(library, /Allow my JUME to share this/);
  assert.match(library, /PPV price \(USD\)/);
  assert.match(library, /Theme:/);
  assert.match(dashboard, /Open Media Library/);
  assert.match(schema, /access_mode text NOT NULL DEFAULT 'SUBSCRIBER'/);
  assert.match(schema, /routing_status text NOT NULL DEFAULT 'INACTIVE'/);
  assert.match(migration, /creator_content_items_routing_deletion_check/);
  assert.doesNotMatch(migration, /DELETE FROM|DROP TABLE|TRUNCATE/);
});

test("upload, edit, and Creator UI enforce the same routing permission invariant", () => {
  const upload = source("app/api/creator-platform/content/upload/route.ts");
  const itemRoute = source("app/api/creator-platform/content/[id]/route.ts");
  const library = source("components/creator-platform/CreatorContentLibrary.tsx");
  for (const route of [upload, itemRoute]) {
    assert.match(route, /isCreatorMediaRoutingPermissionValid/);
    assert.match(route, /Allow your JUME to share this before making it ready for routing/);
  }
  assert.match(library, /twinPermission: ready \? "TWIN_ALLOWED" : form\.twinPermission/);
  assert.match(library, /twinPermission === "HUMAN_ONLY" \? "INACTIVE" : form\.routingStatus/);
  assert.match(library, /Human only — do not route/);
  assert.match(library, /Audience and entitlement checks still apply/);
});

test("future-only access metadata cannot silently activate an existing delivery audience", () => {
  const upload = source("app/api/creator-platform/content/upload/route.ts");
  const itemRoute = source("app/api/creator-platform/content/[id]/route.ts");
  for (const route of [upload, itemRoute]) {
    assert.match(route, /creatorMediaAccessModeRequiresFutureRouting/);
    assert.match(route, /visibility !== "CREATOR_ONLY"/);
    assert.match(route, /publicationState !== "DRAFT"/);
  }
});
