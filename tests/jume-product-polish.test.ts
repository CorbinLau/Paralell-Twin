import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { canTwinUseCreatorContent, canViewCreatorMediaReference } from "../lib/creatorPlatform";
import { creatorPlatformNavigationFor } from "../lib/creatorPlatformNavigation";
import { shouldOfferCreatorTreat } from "../lib/relationshipProfile";
import { PRODUCT_BRAND } from "../lib/productBrand";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("JUME is the visible brand on public and Creator shells", () => {
  assert.equal(PRODUCT_BRAND, "JUME");
  const surfaces = [
    "app/layout.tsx",
    "components/Nav.tsx",
    "components/Footer.tsx",
    "app/page.tsx",
    "app/account/page.tsx",
    "app/creator/twin/calibrate/page.tsx",
  ];
  for (const path of surfaces) {
    const text = source(path);
    assert.match(text, /PRODUCT_BRAND/, `${path} should use the shared product name`);
    assert.doesNotMatch(text, /Parallel Twin|Working codename/, `${path} should not expose the old working brand`);
  }
});

test("the shared Creator navigation and Twin hub expose existing Creator tools", () => {
  assert.deepEqual(creatorPlatformNavigationFor("creator").map((item) => item.href), [
    "/creator/dashboard",
    "/creator/platform",
    "/creator/content",
    "/creator/profile",
    "/creator/twin",
    "/creator/presence",
    "/creator/treat",
    "/creator/gifts",
    "/creator/preview",
    "/creator/brain",
  ]);
  const twinHub = source("app/creator/twin/page.tsx");
  for (const route of ["/creator/canon", "/creator/personas", "/creator/twin/calibrate"]) {
    assert.ok(twinHub.includes(route), `Twin hub should link to ${route}`);
  }
});

test("the profile editor calls the saved presence sentence a status line", () => {
  const editor = source("components/creator-platform/CreatorProfileEditor.tsx");
  assert.match(editor, /Profile status line/);
  assert.match(editor, /Here, when I can be\./);
  assert.doesNotMatch(editor, /Your presence line/);
});

test("content audience is independent from Twin permission", () => {
  const subscriberHumanOnly = {
    visibility: "SUBSCRIBER" as const,
    twinPermission: "HUMAN_ONLY" as const,
    published: true,
    entitled: true,
    isSpecificRelationship: false,
    matchesSpecificRelationship: false,
  };
  assert.equal(canViewCreatorMediaReference(subscriberHumanOnly), true);
  assert.equal(canTwinUseCreatorContent(subscriberHumanOnly), false);
  assert.equal(canTwinUseCreatorContent({ ...subscriberHumanOnly, twinPermission: "TWIN_ALLOWED" }), true);

  const editor = source("components/creator-platform/CreatorContentLibrary.tsx");
  assert.match(editor, /Audience/);
  assert.match(editor, /Allow my JUME to share this/);
  assert.match(editor, /Human only lets you share this personally with your selected audience, but prevents the Twin and proactive Presence from autonomously selecting or sending/);
  assert.match(editor, /visibility: "SUBSCRIBER"/);
  assert.match(editor, /twinPermission: "HUMAN_ONLY"/);
  const publicProfileRoute = source("app/api/creator-platform/public/[slug]/route.ts");
  assert.doesNotMatch(publicProfileRoute, /twin_permission|twinPermission/);
});

test("the content migration preserves Only me and defaults legacy items to Human only", () => {
  const migration = source("db/migrations/005_creator_content_twin_permission.sql");
  assert.match(migration, /SET visibility = 'CREATOR_ONLY'\s+WHERE visibility = 'HUMAN_ONLY'/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS twin_permission text NOT NULL DEFAULT 'HUMAN_ONLY'/);
  assert.match(migration, /CHECK \(twin_permission IN \('TWIN_ALLOWED', 'HUMAN_ONLY'\)\)/);
});

test("the main dashboard uses generic Creator-owned commercial data after relationship activity", () => {
  const dashboard = source("app/creator/dashboard/page.tsx");
  const economyComponent = source("components/creator-platform/CreatorPlatformHome.tsx");
  assert.doesNotMatch(dashboard, /MiaCommercialPanel|Mia relationship economy/);
  assert.match(dashboard, /CreatorPlatformHome summaryOnly/);
  assert.ok(dashboard.indexOf("<WhileAwaySection") < dashboard.indexOf('aria-label="At a glance"'));
  assert.ok(dashboard.indexOf('<section className="creatorNeeds"') < dashboard.indexOf("CreatorPlatformHome summaryOnly"));
  assert.ok(dashboard.indexOf("CreatorPlatformHome summaryOnly") < dashboard.indexOf('aria-label="At a glance"'));
  assert.match(economyComponent, /Your relationship economy/);
  assert.doesNotMatch(economyComponent, /Mia/);
  assert.match(source("app/api/creator-platform/dashboard/route.ts"), /requireCreator/);
});

test("free profile content precedes the Treat and the empty state separates a content-free profile", () => {
  const profile = source("components/relationship-profile/CanonicalRelationshipProfile.tsx");
  const orderedMarkers = [
    'aria-labelledby="relationship-profile-name"',
    "model.publicMedia.length > 0",
    "model.subscriberMedia.length > 0",
    'aria-label="Creator moments"',
    "{canOfferTreat && (",
    "(model.copy.relationshipStory || model.relationship.entitled)",
  ].map((marker) => profile.indexOf(marker));
  assert.ok(orderedMarkers.every((index) => index >= 0));
  assert.deepEqual([...orderedMarkers].sort((a, b) => a - b), orderedMarkers);
  assert.match(profile, /No moments have been shared here yet\./);
  const storyIndex = profile.indexOf("(model.copy.relationshipStory || model.relationship.entitled)");
  const giftIndex = profile.indexOf("model.relationship.entitled && model.gifts.length > 0 && (");
  assert.ok(storyIndex >= 0 && giftIndex > storyIndex, "active subscriber relationship content should precede optional Gifts");
  assert.equal(shouldOfferCreatorTreat(true, false), true);
  assert.equal(shouldOfferCreatorTreat(true, true), false);
});