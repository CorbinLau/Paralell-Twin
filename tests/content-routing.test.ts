import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  projectRoutedMediaForSubscriber,
  selectCreatorMediaCandidate,
  type ContentRoutingCandidate,
} from "../lib/contentRouting";
import type { ProtectedMediaActor } from "../lib/protectedMedia";

const mediaIds = {
  a: "11111111-1111-4111-8111-111111111111",
  b: "22222222-2222-4222-8222-222222222222",
  c: "33333333-3333-4333-8333-333333333333",
  d: "44444444-4444-4444-8444-444444444444",
};

function candidate(overrides: Partial<ContentRoutingCandidate> = {}): ContentRoutingCandidate {
  return {
    id: "content-a",
    creatorId: "creator-mia",
    mediaType: "PHOTO",
    theme: "nurse",
    accessMode: "SUBSCRIBER",
    ppvPriceCents: null,
    routingStatus: "READY_FOR_ROUTING",
    deletionRequestedAt: null,
    protectedMediaId: mediaIds.a,
    caption: "A shared moment",
    teaser: "A private moment",
    visibility: "SUBSCRIBER",
    twinPermission: "TWIN_ALLOWED",
    publicationState: "PUBLISHED",
    specificRelationshipId: null,
    creatorPublicationStatus: "PUBLISHED",
    sortOrder: 0,
    createdAt: "2026-09-29T00:00:00.000Z",
    ...overrides,
  };
}

function actor(subscriptions: ProtectedMediaActor["subscriptions"] = []): ProtectedMediaActor {
  return {
    creatorId: null,
    subscriberId: "subscriber-alex",
    relationshipId: "relationship-mia-alex",
    subscriptions,
  };
}

test("Mia fixture routes exact normalized teacher video to C and pool video to NO_MATCH", () => {
  const inventory = [
    candidate({ id: "A", mediaType: "PHOTO", theme: "nurse", protectedMediaId: mediaIds.a }),
    candidate({ id: "B", mediaType: "VIDEO", theme: "nurse", protectedMediaId: mediaIds.b }),
    candidate({ id: "C", mediaType: "VIDEO", theme: "teacher", protectedMediaId: mediaIds.c }),
  ];
  const match = selectCreatorMediaCandidate(inventory, {
    creatorId: "creator-mia",
    requestedTheme: "  TEACHER ",
    requestedMediaType: "VIDEO",
  });
  assert.equal(match?.id, "C");
  assert.equal(selectCreatorMediaCandidate(inventory, {
    creatorId: "creator-mia",
    requestedTheme: "pool",
    requestedMediaType: "VIDEO",
  }), null);
});

test("routing never crosses Creator ownership and respects PHOTO versus VIDEO", () => {
  const inventory = [
    candidate({ id: "wrong-creator", creatorId: "creator-other", mediaType: "VIDEO", theme: "teacher" }),
    candidate({ id: "photo", mediaType: "PHOTO", theme: "teacher", protectedMediaId: mediaIds.b }),
    candidate({ id: "video", mediaType: "VIDEO", theme: "teacher", protectedMediaId: mediaIds.c }),
  ];
  assert.equal(selectCreatorMediaCandidate(inventory, {
    creatorId: "creator-mia",
    requestedTheme: "teacher",
    requestedMediaType: "VIDEO",
  })?.id, "video");
  assert.equal(selectCreatorMediaCandidate([inventory[0]], {
    creatorId: "creator-mia",
    requestedTheme: "teacher",
    requestedMediaType: "VIDEO",
  }), null);
});

test("inactive, deletion-pending, unprotected, and Human-only media are never routed", () => {
  const excluded = [
    candidate({ id: "inactive", routingStatus: "INACTIVE" }),
    candidate({ id: "deleting", deletionRequestedAt: "2026-09-29T01:00:00.000Z" }),
    candidate({ id: "missing-original", protectedMediaId: null }),
    candidate({ id: "human-only", twinPermission: "HUMAN_ONLY" }),
  ];
  for (const item of excluded) {
    assert.equal(selectCreatorMediaCandidate([item], {
      creatorId: "creator-mia",
      requestedTheme: "nurse",
      requestedMediaType: "PHOTO",
    }), null, item.id);
  }
});

test("multiple exact matches use sort order, creation time, then stable id", () => {
  const inventory = [
    candidate({ id: "later-sort", sortOrder: 2, protectedMediaId: mediaIds.a }),
    candidate({ id: "later-created", sortOrder: 1, createdAt: "2026-09-29T02:00:00.000Z", protectedMediaId: mediaIds.b }),
    candidate({ id: "b-stable", sortOrder: 1, createdAt: "2026-09-29T01:00:00.000Z", protectedMediaId: mediaIds.c }),
    candidate({ id: "a-stable", sortOrder: 1, createdAt: "2026-09-29T01:00:00.000Z", protectedMediaId: mediaIds.d }),
  ];
  assert.equal(selectCreatorMediaCandidate(inventory, {
    creatorId: "creator-mia",
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
  })?.id, "a-stable");
});

test("authorization is applied before selecting the first candidate", () => {
  const authorizedActor = actor([{
    creatorId: "creator-mia",
    subscriberId: "subscriber-alex",
    status: "ACTIVE",
  }]);
  const candidates = [
    candidate({ id: "locked-first", accessMode: "PPV", visibility: "PUBLIC", sortOrder: 0 }),
    candidate({ id: "authorized-next", accessMode: "SUBSCRIBER", visibility: "SUBSCRIBER", sortOrder: 1 }),
  ];

  const selected = selectCreatorMediaCandidate(candidates, {
    creatorId: "creator-mia",
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
  }, (item) => !projectRoutedMediaForSubscriber(item, authorizedActor).locked);

  assert.equal(selected?.id, "authorized-next");
});

test("routing relevance never bypasses existing entitlement or unfinished PPV access", () => {
  const subscriberMedia = candidate();
  const locked = projectRoutedMediaForSubscriber(subscriberMedia, actor());
  assert.equal(locked.locked, true);
  assert.equal("mediaReference" in locked, false);

  const entitled = projectRoutedMediaForSubscriber(subscriberMedia, actor([{
    creatorId: "creator-mia",
    subscriberId: "subscriber-alex",
    status: "ACTIVE",
  }]));
  assert.equal(entitled.locked, false);
  assert.equal(entitled.mediaReference, `/api/media/${mediaIds.a}`);

  const ppv = projectRoutedMediaForSubscriber(candidate({
    accessMode: "PPV",
    ppvPriceCents: 799,
    visibility: "PUBLIC",
  }), actor());
  assert.equal(ppv.locked, true);
  assert.equal("mediaReference" in ppv, false);

  const draft = projectRoutedMediaForSubscriber(candidate({
    publicationState: "DRAFT",
  }), actor([{
    creatorId: "creator-mia",
    subscriberId: "subscriber-alex",
    status: "ACTIVE",
  }]));
  assert.equal(draft.locked, true);
  assert.equal("mediaReference" in draft, false);
});

test("the endpoint derives Creator and relationship scope from authenticated access", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/chat/content-route/route.ts"), "utf8");
  const service = readFileSync(resolve(process.cwd(), "lib/contentRouting.ts"), "utf8");
  assert.ok(route.indexOf("currentUserId()") < route.indexOf("request.json()"));
  assert.match(route, /requireSubscriberRelationshipForUser\(userId, relationshipSlug\)/);
  assert.doesNotMatch(route, /body\.creatorId/);
  assert.match(service, /JOIN relationships r ON r\.id = \$2 AND r\.creator_id = i\.creator_id/);
  assert.match(service, /i\.routing_status = 'READY_FOR_ROUTING'/);
  assert.match(service, /i\.deletion_requested_at IS NULL/);
  assert.match(service, /i\.twin_permission = 'TWIN_ALLOWED'/);
  assert.match(service, /decideProtectedMediaAccess/);
});

test("routing copy makes no fabricated exclusivity or provenance claim", () => {
  const sources = [
    readFileSync(resolve(process.cwd(), "components/ContentRoutingPrompt.tsx"), "utf8"),
    readFileSync(resolve(process.cwd(), "components/ConversationPresentation.tsx"), "utf8"),
  ].join("\n");
  for (const falseClaim of [
    "I made this just for you",
    "I recorded this for you last night",
    "You're the only one who gets this",
    "Other subscribers bought this",
    "Recommended SKU",
  ]) {
    assert.equal(sources.includes(falseClaim), false, falseClaim);
  }
});

test("NO_MATCH records anonymous Creator demand without changing routing ownership", () => {
  const route = readFileSync(
    resolve(process.cwd(), "app/api/chat/content-route/route.ts"),
    "utf8",
  );
  const sharedRoute = readFileSync(
    resolve(process.cwd(), "lib/contentRoutingRequest.ts"),
    "utf8",
  );

  assert.match(
    route,
    /routeCreatorMediaWithDemand/,
    "the explicit prompt should use the shared routing and demand path",
  );

  assert.match(
    sharedRoute,
    /recordCreatorContentDemand/,
    "the shared routing path should record unmet Creator content demand",
  );

  assert.match(
    sharedRoute,
    /result\.status === "NO_MATCH"/,
    "demand should only be recorded after an actual routing miss",
  );

  assert.match(
    sharedRoute,
    /creatorId:\s*request\.creatorId/,
    "Creator scope must come from the authenticated relationship",
  );

  assert.match(
    sharedRoute,
    /relationshipId:\s*request\.relationshipId/,
    "relationship scope must come from authenticated access",
  );

  assert.match(
    sharedRoute,
    /theme:\s*request\.requestedTheme/,
    "only the bounded routing theme should be recorded",
  );

  assert.match(
    sharedRoute,
    /mediaType:\s*request\.requestedMediaType/,
    "only the requested routing media type should be recorded",
  );

  assert.doesNotMatch(
    sharedRoute,
    /recordCreatorContentDemand\(\{[\s\S]{0,300}subscriberId/,
    "demand recording must not receive subscriber identity",
  );
});

test("demand recording failure does not turn NO_MATCH into a routing failure", () => {
  const sharedRoute = readFileSync(
    resolve(process.cwd(), "lib/contentRoutingRequest.ts"),
    "utf8",
  );

  assert.match(
    sharedRoute,
    /recordCreatorContentDemand[\s\S]{0,700}\.catch\(/,
    "demand recording must be best-effort",
  );

  assert.match(
    sharedRoute,
    /console\.error\("Could not record Creator content demand\."/,
    "best-effort recording failures should remain observable",
  );
});

test("Creator preview misses never create audience demand", () => {
  const sharedRoute = readFileSync(
    resolve(process.cwd(), "lib/contentRoutingRequest.ts"),
    "utf8",
  );

  assert.match(
    sharedRoute,
    /!creatorPreview\s*&&\s*result\.status === "NO_MATCH"/,
    "Creator preview must be excluded before recording audience demand",
  );
});
