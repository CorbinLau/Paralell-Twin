import test from "node:test";
import assert from "node:assert/strict";
import { AccessError } from "../lib/actor";
import {
  assertCreatorOwnsResource,
  buildMockGiftRecord,
  canTwinUseCreatorContent,
  canViewCreatorMediaReference,
  formatMonthlyPrice,
  hasActiveEntitlementFor,
  isConversationReady,
  isValidMediaReference,
  isPublishedCreator,
  normalizeCreatorSlug,
  publicCreatorProfileUrl,
} from "../lib/creatorPlatform";

test("Creator authorization rejects attempts to mutate another Creator's record", () => {
  assert.doesNotThrow(() => assertCreatorOwnsResource("creator-a", "creator-a"));
  assert.throws(
    () => assertCreatorOwnsResource("creator-a", "creator-b"),
    (error: unknown) => error instanceof AccessError && error.status === 404,
  );
});

test("anonymous Creator profile links follow publication state, not account linking", () => {
  assert.equal(isPublishedCreator("DRAFT"), false);
  assert.equal(isPublishedCreator("PUBLISHED"), true);
  assert.equal(publicCreatorProfileUrl("sample-mira", "PUBLISHED"), "/c/sample-mira");
  assert.equal(
    publicCreatorProfileUrl("sample-mira", "PUBLISHED", "coffee-123"),
    "/c/sample-mira?campaign=coffee-123",
  );
  assert.equal(publicCreatorProfileUrl("beta-b", "DRAFT", "coffee-123"), null);
  assert.equal(canViewCreatorMediaReference({
    visibility: "PUBLIC", published: false, entitled: true,
    isSpecificRelationship: false, matchesSpecificRelationship: false,
  }), false);
  assert.equal(canViewCreatorMediaReference({
    visibility: "PUBLIC", published: true, entitled: false,
    isSpecificRelationship: false, matchesSpecificRelationship: false,
  }), true);
});

test("conversation readiness requires a published Creator and at least one active Persona", () => {
  assert.equal(isConversationReady("PUBLISHED", [{ active: true }]), true);
  assert.equal(isConversationReady("PUBLISHED", []), false);
  assert.equal(isConversationReady("PUBLISHED", [{ active: false }]), false);
  assert.equal(isConversationReady("DRAFT", [{ active: true }]), false);
});

test("mock Gifts are scoped to Creator and Subscriber and contain no relationship sentiment", () => {
  const gift = buildMockGiftRecord("creator-a", "subscriber-a", "relationship-a", "COFFEE", 500);
  assert.deepEqual(gift, {
    creatorId: "creator-a", subscriberId: "subscriber-a", relationshipId: "relationship-a",
    giftType: "COFFEE", amountCents: 500, currency: "USD",
  });
  assert.equal("sentiment" in gift, false);
  assert.equal("relationshipDepth" in gift, false);
  assert.equal(buildMockGiftRecord("creator-b", "subscriber-a", null, "FLOWERS", 1000).creatorId, "creator-b");
});

test("subscriber media references are withheld until the current Creator entitlement is active", () => {
  const content = {
    visibility: "SUBSCRIBER" as const, published: true, isSpecificRelationship: false,
    matchesSpecificRelationship: false,
  };
  assert.equal(canViewCreatorMediaReference({ ...content, entitled: false }), false);
  assert.equal(canViewCreatorMediaReference({ ...content, entitled: true }), true);
});

test("entitlements stay scoped to a Subscriber × Creator pair", () => {
  const rows = [
    { subscriberId: "subscriber-a", creatorId: "creator-a", status: "ACTIVE" },
    { subscriberId: "subscriber-b", creatorId: "creator-b", status: "ACTIVE" },
  ];
  assert.equal(hasActiveEntitlementFor(rows, "subscriber-a", "creator-a"), true);
  assert.equal(hasActiveEntitlementFor(rows, "subscriber-a", "creator-b"), false);
  assert.equal(hasActiveEntitlementFor(rows, "subscriber-b", "creator-a"), false);
});

test("specific relationship audience requires an exact target and active entitlement", () => {
  const specific = {
    visibility: "SPECIFIC_RELATIONSHIP" as const, published: true, entitled: true,
    isSpecificRelationship: true,
  };
  assert.equal(canViewCreatorMediaReference({ ...specific, matchesSpecificRelationship: false }), false);
  assert.equal(canViewCreatorMediaReference({ ...specific, matchesSpecificRelationship: true }), true);
  assert.equal(canViewCreatorMediaReference({
    ...specific, entitled: false, matchesSpecificRelationship: true,
  }), false);
  assert.equal(canViewCreatorMediaReference({
    ...specific, entitled: true, isSpecificRelationship: false, matchesSpecificRelationship: true,
  }), false);
  assert.equal(canViewCreatorMediaReference({
    visibility: "CREATOR_ONLY", published: true, entitled: true,
    isSpecificRelationship: true, matchesSpecificRelationship: true,
  }), false);
});

test("subscriber audience and Human-only Twin permission are independent", () => {
  const subscriberVisibleHumanOnly = {
    visibility: "SUBSCRIBER" as const,
    twinPermission: "HUMAN_ONLY" as const,
    published: true,
    entitled: true,
    isSpecificRelationship: false,
    matchesSpecificRelationship: false,
  };

  assert.equal(canViewCreatorMediaReference(subscriberVisibleHumanOnly), true);
  assert.equal(canTwinUseCreatorContent(subscriberVisibleHumanOnly), false);
  assert.equal(canTwinUseCreatorContent({ ...subscriberVisibleHumanOnly, twinPermission: "TWIN_ALLOWED" }), true);
  assert.equal(canTwinUseCreatorContent({
    ...subscriberVisibleHumanOnly, visibility: "APP_ELIGIBLE", twinPermission: "TWIN_ALLOWED",
  }), false);
});

test("APP_ELIGIBLE content stays closed until eligibility is implemented", () => {
  const access = {
    visibility: "APP_ELIGIBLE" as const, published: true, entitled: true,
    isSpecificRelationship: false, matchesSpecificRelationship: false, twinPermission: "TWIN_ALLOWED" as const,
  };
  assert.equal(canViewCreatorMediaReference(access), false);
  assert.equal(canTwinUseCreatorContent(access), false);
});

test("Creator slug normalization is stable and media references reject unsafe schemes", () => {
  assert.equal(normalizeCreatorSlug("  Zoë Rivera!! "), "zoe-rivera");
  assert.equal(isValidMediaReference("https://images.example.test/creator-photo.jpg"), true);
  assert.equal(isValidMediaReference("/demo-media/creator-photo.jpg"), true);
  assert.equal(isValidMediaReference("javascript:alert(1)"), false);
  assert.equal(isValidMediaReference("//evil.example/image.jpg"), false);
});

test("Creator Treat price formatting keeps configured currency and cents", () => {
  assert.equal(formatMonthlyPrice(1499, "USD"), "$14.99");
});