import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  projectRoutedMediaForSubscriber,
  routeCreatorMedia,
  selectCreatorMediaCandidate,
  type ContentRoutingCandidate,
} from "../lib/contentRouting";
import type { ProtectedMediaActor } from "../lib/protectedMedia";

const mediaIds = {
  a: "11111111-1111-4111-8111-111111111111",
  b: "22222222-2222-4222-8222-222222222222",
  c: "33333333-3333-4333-8333-333333333333",
  d: "44444444-4444-4444-8444-444444444444",
  e: "55555555-5555-4555-8555-555555555555",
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
    previouslyDelivered: false,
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

type StoredDelivery = {
  relationshipId: string;
  mediaId: string;
  modality: "PHOTO" | "SHORT_VIDEO";
  creatorPreview?: boolean;
};

type QueryCall = { sql: string; values?: unknown[] };

function routeRow(item: ContentRoutingCandidate) {
  return {
    id: item.id,
    creator_id: item.creatorId,
    media_type: item.mediaType,
    theme: item.theme,
    access_mode: item.accessMode,
    ppv_price_cents: item.ppvPriceCents,
    routing_status: item.routingStatus,
    deletion_requested_at: item.deletionRequestedAt,
    protected_media_id: item.protectedMediaId,
    caption: item.caption,
    teaser: item.teaser,
    visibility: item.visibility,
    twin_permission: item.twinPermission,
    publication_state: item.publicationState,
    specific_relationship_id: item.specificRelationshipId,
    creator_publication_status: item.creatorPublicationStatus,
    sort_order: item.sortOrder,
    created_at: new Date(item.createdAt),
  };
}

function routingDb(
  inventory: ContentRoutingCandidate[],
  deliveries: StoredDelivery[],
  calls: QueryCall[] = [],
  subscriptionStatus: "ACTIVE" | "ENDED" | null = "ACTIVE",
) {
  return {
    async query(sql: string, values?: unknown[]) {
      calls.push({ sql, values });
      if (sql.includes("FROM creator_content_items i")) {
        const [creatorId, , theme, mediaType] = values ?? [];
        return {
          rows: inventory
            .filter((item) =>
              item.creatorId === creatorId &&
              item.theme.trim().toLocaleLowerCase("en-US") === theme &&
              item.mediaType === mediaType &&
              item.protectedMediaId !== null)
            .map(routeRow),
        };
      }
      if (sql.includes("FROM relationship_subscriptions")) {
        const [creatorId, subscriberId] = values ?? [];
        return {
          rows: subscriptionStatus === null
            ? []
            : [{ creator_id: creatorId, subscriber_id: subscriberId, status: subscriptionStatus }],
        };
      }
      if (sql.includes("FROM conversation_messages")) {
        const [relationshipId, candidateIds, modality] = values ?? [];
        const ids = candidateIds as string[];
        return {
          rows: deliveries
            .filter((delivery) =>
              delivery.relationshipId === relationshipId &&
              delivery.creatorPreview !== true &&
              delivery.modality === modality &&
              ids.includes(delivery.mediaId))
            .map((delivery) => ({ media_id: delivery.mediaId })),
        };
      }
      throw new Error(`Unexpected routing query: ${sql}`);
    },
  } as never;
}

function routeRequest(overrides: Partial<{
  creatorId: string;
  relationshipId: string;
  subscriberId: string;
  requestedTheme: string;
  requestedMediaType: "PHOTO" | "VIDEO";
}> = {}) {
  return {
    creatorId: "creator-mia",
    relationshipId: "relationship-mia-alex",
    subscriberId: "subscriber-alex",
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO" as const,
    ...overrides,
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

test("routing rotates to unseen media, preserves stable order, then falls back when all are seen", async () => {
  const inventory = [
    candidate({ id: "first-seen", protectedMediaId: mediaIds.a, sortOrder: 0 }),
    candidate({ id: "second-unseen", protectedMediaId: mediaIds.b, sortOrder: 2 }),
    candidate({ id: "first-unseen", protectedMediaId: mediaIds.c, sortOrder: 1 }),
  ];
  const relationshipId = "relationship-mia-alex";
  const calls: QueryCall[] = [];

  const first = await routeCreatorMedia(routeRequest(), routingDb(
    inventory,
    [{ relationshipId, mediaId: mediaIds.a, modality: "PHOTO" }],
    calls,
  ));
  assert.equal(first.status, "MATCH");
  if (first.status === "MATCH") assert.equal(first.match.mediaReference, `/api/media/${mediaIds.c}`);

  const historyCalls = calls.filter((call) => call.sql.includes("FROM conversation_messages"));
  assert.equal(historyCalls.length, 1);
  assert.equal(historyCalls[0].values?.[0], relationshipId);
  assert.deepEqual(historyCalls[0].values?.[1], [mediaIds.a, mediaIds.b, mediaIds.c]);
  assert.match(historyCalls[0].sql, /delivery_payload->>'creatorPreview' IS DISTINCT FROM 'true'/);

  const second = await routeCreatorMedia(routeRequest(), routingDb(
    inventory,
    [
      { relationshipId, mediaId: mediaIds.a, modality: "PHOTO" },
      { relationshipId, mediaId: mediaIds.c, modality: "PHOTO" },
    ],
  ));
  assert.equal(second.status, "MATCH");
  if (second.status === "MATCH") assert.equal(second.match.mediaReference, `/api/media/${mediaIds.b}`);

  const allSeen = await routeCreatorMedia(routeRequest(), routingDb(
    inventory,
    inventory.map((item) => ({
      relationshipId,
      mediaId: item.protectedMediaId!,
      modality: "PHOTO" as const,
    })),
  ));
  assert.equal(allSeen.status, "MATCH");
  if (allSeen.status === "MATCH") assert.equal(allSeen.match.mediaReference, `/api/media/${mediaIds.a}`);
});

test("a one-item inventory remains a MATCH when its media was already delivered", async () => {
  const relationshipId = "relationship-mia-alex";
  const result = await routeCreatorMedia(routeRequest(), routingDb(
    [candidate({ protectedMediaId: mediaIds.a })],
    [{ relationshipId, mediaId: mediaIds.a, modality: "PHOTO" }],
  ));

  assert.equal(result.status, "MATCH");
  if (result.status === "MATCH") assert.equal(result.match.mediaReference, `/api/media/${mediaIds.a}`);
});

test("delivery history is relationship-, Creator-, theme-, and media-type-scoped", async () => {
  const inventory = [
    candidate({ id: "mia-nurse-photo-a", protectedMediaId: mediaIds.a, sortOrder: 0 }),
    candidate({ id: "mia-nurse-photo-b", protectedMediaId: mediaIds.b, sortOrder: 1 }),
    candidate({ id: "mia-nurse-video", mediaType: "VIDEO", protectedMediaId: mediaIds.c }),
    candidate({ id: "mia-pool-photo", theme: "pool", protectedMediaId: mediaIds.d }),
    candidate({ id: "other-creator-photo", creatorId: "creator-other", protectedMediaId: mediaIds.e, sortOrder: -1 }),
  ];
  const relationshipA = "relationship-mia-alex";
  const relationshipB = "relationship-mia-sam";
  const deliveries = [
    { relationshipId: relationshipA, mediaId: mediaIds.a, modality: "PHOTO" as const },
  ];
  const firstRelationshipCalls: QueryCall[] = [];

  const seenForA = await routeCreatorMedia(
    routeRequest({ relationshipId: relationshipA }),
    routingDb(inventory, deliveries, firstRelationshipCalls),
  );
  const unseenForB = await routeCreatorMedia(
    routeRequest({ relationshipId: relationshipB }),
    routingDb(inventory, deliveries),
  );
  const differentType = await routeCreatorMedia(routeRequest({
    relationshipId: relationshipA,
    requestedMediaType: "VIDEO",
  }), routingDb(inventory, deliveries));
  const differentTheme = await routeCreatorMedia(routeRequest({
    relationshipId: relationshipA,
    requestedTheme: "pool",
  }), routingDb(inventory, deliveries));

  assert.equal(seenForA.status, "MATCH");
  if (seenForA.status === "MATCH") assert.equal(seenForA.match.mediaReference, `/api/media/${mediaIds.b}`);
  assert.equal(unseenForB.status, "MATCH");
  if (unseenForB.status === "MATCH") assert.equal(unseenForB.match.mediaReference, `/api/media/${mediaIds.a}`);
  assert.equal(differentType.status, "MATCH");
  if (differentType.status === "MATCH") assert.equal(differentType.match.mediaReference, `/api/media/${mediaIds.c}`);
  assert.equal(differentTheme.status, "MATCH");
  if (differentTheme.status === "MATCH") assert.equal(differentTheme.match.mediaReference, `/api/media/${mediaIds.d}`);

  const inventoryCall = firstRelationshipCalls.find((call) => call.sql.includes("FROM creator_content_items i"));
  assert.deepEqual(inventoryCall?.values?.slice(0, 2), ["creator-mia", relationshipA]);
  assert.match(inventoryCall?.sql ?? "", /JOIN relationships r ON r\.id = \$2 AND r\.creator_id = i\.creator_id/);
});

test("preview-marked deliveries are excluded from seen history", async () => {
  const relationshipId = "relationship-mia-alex";
  const inventory = [
    candidate({ id: "preview-delivered-first", protectedMediaId: mediaIds.a, sortOrder: 0 }),
    candidate({ id: "subscriber-unseen-next", protectedMediaId: mediaIds.b, sortOrder: 1 }),
  ];
  const result = await routeCreatorMedia(routeRequest(), routingDb(
    inventory,
    [{
      relationshipId,
      mediaId: mediaIds.a,
      modality: "PHOTO",
      creatorPreview: true,
    }],
  ));

  assert.equal(result.status, "MATCH");
  if (result.status === "MATCH") assert.equal(result.match.mediaReference, `/api/media/${mediaIds.a}`);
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

test("an unseen locked candidate cannot displace a deliverable seen candidate", async () => {
  const relationshipId = "relationship-mia-alex";
  const inventory = [
    candidate({
      id: "unseen-locked",
      accessMode: "PPV",
      visibility: "PUBLIC",
      ppvPriceCents: 799,
      protectedMediaId: mediaIds.a,
      sortOrder: 0,
    }),
    candidate({
      id: "seen-deliverable",
      protectedMediaId: mediaIds.b,
      sortOrder: 1,
    }),
  ];
  const result = await routeCreatorMedia(routeRequest(), routingDb(
    inventory,
    [{ relationshipId, mediaId: mediaIds.b, modality: "PHOTO" }],
  ));

  assert.equal(result.status, "MATCH");
  if (result.status === "MATCH") assert.equal(result.match.mediaReference, `/api/media/${mediaIds.b}`);
});

test("no deliverable matching item remains NO_MATCH even when candidates exist", async () => {
  const result = await routeCreatorMedia(routeRequest(), routingDb(
    [candidate({
      accessMode: "PPV",
      ppvPriceCents: 799,
      visibility: "PUBLIC",
    })],
    [],
  ));

  assert.deepEqual(result, {
    status: "NO_MATCH",
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
    reason: "NO_ELIGIBLE_MEDIA",
  });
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

test("specific-relationship routing requires the exact relationship and an active subscription", async () => {
  const specific = candidate({
    visibility: "SPECIFIC_RELATIONSHIP",
    specificRelationshipId: "relationship-mia-alex",
  });
  const active = await routeCreatorMedia(routeRequest(), routingDb([specific], []));
  assert.equal(active.status, "MATCH");
  if (active.status === "MATCH") {
    assert.equal(active.match.mediaReference, `/api/media/${mediaIds.a}`);
  }

  for (const subscriptionStatus of [null, "ENDED"] as const) {
    const denied = await routeCreatorMedia(routeRequest(), routingDb([specific], [], [], subscriptionStatus));
    assert.equal(denied.status, "NO_MATCH");
    assert.equal("match" in denied, false);
  }

  const wrongRelationship = await routeCreatorMedia(
    routeRequest({ relationshipId: "relationship-mia-someone-else" }),
    routingDb([specific], []),
  );
  assert.equal(wrongRelationship.status, "NO_MATCH");
  assert.equal("match" in wrongRelationship, false);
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
