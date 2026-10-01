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

test("public Subscriber entry points lead to Creator discovery rather than prototype chat", () => {
  const home = source("app/page.tsx");
  const nav = source("components/Nav.tsx");
  const discoverPage = source("app/discover/page.tsx");
  const platformFrame = source("components/creator-platform/PlatformFrame.tsx");

  assert.match(home, /href="\/discover">Discover Creators<\/Link>/);
  assert.doesNotMatch(home, /href="\/chat\/emma"|View prototype chat/);
  const heroStart = home.indexOf('<section className="container hero">');
  const heroEnd = home.indexOf('<div className="grid">', heroStart);
  const heroCtas = home.slice(heroStart, heroEnd);
  assert.match(heroCtas, /<Link className="button primary" href="\/discover">Discover Creators<\/Link>/);
  assert.ok(
    heroCtas.indexOf('href="/discover">Discover Creators</Link>') <
      heroCtas.indexOf('href="/creator/apply">Become a founding creator</Link>'),
    "Subscriber discovery should precede the Creator application in the landing hero",
  );
  assert.match(discoverPage, /navVariant="discover"/);
  assert.match(discoverPage, /showHeaderAction=\{false\}/);
  assert.match(platformFrame, /showHeaderAction &&/);
  assert.match(nav, /discoverMode \? "navDiscoverCurrent" : "pill"/);
  assert.match(nav, /discoverMode \? "For Creators" : "Founding creators"/);
  assert.match(nav, /discoverMode \? "navDiscoverAuth" : "pill"/);
  assert.match(nav, /SignInButton/);
  assert.match(nav, /UserButton/);
});

test("the Creator profile keeps the conversation primary while optional commerce and media stay visually secondary", () => {
  const profile = source("components/relationship-profile/CanonicalRelationshipProfile.tsx");
  const profileStyles = source("components/relationship-economy/MiaProfile.module.css");
  const actionStart = profile.indexOf("const primaryAction =");
  const actionEnd = profile.indexOf("return (", actionStart);
  const actionBlock = profile.slice(actionStart, actionEnd);

  assert.match(actionBlock, /model\.relationship\.relationshipStarted\s*\?\s*actions\.continueConversation\s*:\s*actions\.startRelationship/);
  assert.match(actionBlock, /model\.relationship\.relationshipStarted\s*\?\s*"Continue conversation"\s*:\s*"Start a conversation"/);
  assert.doesNotMatch(actionBlock, /\.entitled/);
  assert.match(profileStyles, /\.treatOffer\s*\{[^}]*box-shadow:\s*none;/);
  assert.match(profileStyles, /\.treatOffer \.primaryButton\s*\{[^}]*background:\s*var\(--surface-raised\)/);
  assert.match(profileStyles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(profileStyles, /\.publicCard > img\s*\{[^}]*height:\s*clamp\(175px,21vw,240px\)/);
  assert.match(profileStyles, /\.privateCard > img\s*\{[^}]*height:\s*clamp\(155px,20vw,215px\)/);
});

test("Creator discovery leads with public photography and retains relationship context", () => {
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");
  const discoveryStyles = source("components/creator-platform/platform.module.css");
  const copyIndex = discovery.indexOf('<div className={styles.discoveryCopy}>');
  const imageIndex = discovery.indexOf('<div className={styles.discoveryImage}>');

  assert.ok(imageIndex >= 0 && copyIndex > imageIndex, "Creator photography should lead each profile card");
  assert.match(discovery, /href=\{`\/c\/\$\{creator\.slug\}`\}/);
  for (const field of ["creator.displayName", "creator.shortLine", "creator.presenceLine", "creator.heroMediaReference"]) {
    assert.ok(discovery.includes(field), `Discovery should use the existing public field ${field}`);
  }
  assert.match(discoveryStyles, /\.discoveryPresence\s*\{\s*display:\s*block;/);
  assert.doesNotMatch(discovery, /subscriberMedia|privateMedia|mediaCount|inventory|catalog/);
});

test("JUME public surfaces share the dark palette and preserve legacy study primitives", () => {
  const globalStyles = source("app/globals.css");
  const discoveryStyles = source("components/creator-platform/platform.module.css");
  const profileStyles = source("components/relationship-economy/MiaProfile.module.css");

  assert.match(globalStyles, /--ivory:\s*#f5f0e8/);
  assert.match(globalStyles, /--bg:\s*var\(--jume-page\)/);
  assert.match(globalStyles, /--mulberry:\s*#7a294e/);
  assert.match(globalStyles, /--accent:\s*var\(--jume-accent\)/);
  assert.match(globalStyles, /\.chatExperience\s*\{[^}]*--chat-page:\s*var\(--jume-page\);[^}]*--chat-text:\s*var\(--jume-text\);/);
  assert.match(globalStyles, /\.chatExperience \.brand\s*\{\s*color:\s*var\(--chat-text\);/);
  assert.match(discoveryStyles, /\.discoveryCard:focus-visible\s*\{[^}]*outline:\s*3px solid var\(--discover-accent\)/);
  assert.match(profileStyles, /\.primaryButton\s*\{[^}]*background:\s*var\(--mulberry\)/);
  assert.match(profileStyles, /@media \(prefers-reduced-motion: reduce\)/);
});

test("the primary profile action uses relationshipStarted alone and describes its next step", () => {
  const profile = source("components/relationship-profile/CanonicalRelationshipProfile.tsx");
  const actionStart = profile.indexOf("const primaryAction =");
  const actionEnd = profile.indexOf("return (", actionStart);
  const actionBlock = profile.slice(actionStart, actionEnd);

  assert.match(actionBlock, /model\.relationship\.relationshipStarted\s*\?\s*actions\.continueConversation\s*:\s*actions\.startRelationship/);
  assert.match(actionBlock, /model\.relationship\.relationshipStarted\s*\?\s*"Continue conversation"\s*:\s*"Start a conversation"/);
  assert.doesNotMatch(actionBlock, /\.entitled/);
});

test("only Subscriber chat shows a return-to-Creator link and empty history gets a first-conversation prompt", () => {
  const chat = source("app/chat/[slug]/page.tsx");
  const presentation = source("components/ConversationPresentation.tsx");
  const headerAddonStart = chat.indexOf("headerAddon={");
  const headerAddonEnd = chat.indexOf("\n          }", headerAddonStart);
  const headerAddon = chat.slice(headerAddonStart, headerAddonEnd);

  assert.match(headerAddon, /previewReady\s*&&\s*!creatorPreview\s*&&/);
  assert.match(headerAddon, /href=\{`\/c\/\$\{relationshipSlug\}`\}/);
  assert.match(headerAddon, /Back to \{creatorName\}/);
  assert.match(headerAddon, /creatorPreview\s*&&/);
  assert.match(headerAddon, /devPreviewBanner/);
  assert.match(
    chat,
    /setCreatorPreview\(url\.searchParams\.get\("creatorPreview"\) === "1"\);\s*setPreviewReady\(true\);/,
    "the return link is gated until the URL has resolved whether this is Creator Preview",
  );
  const showsSubscriberReturnLink = (previewReady: boolean, creatorPreview: boolean) =>
    previewReady && !creatorPreview;
  assert.equal(showsSubscriberReturnLink(false, false), false, "unresolved mode must not show the Subscriber link");
  assert.equal(showsSubscriberReturnLink(true, true), false, "Creator Preview must not show the Subscriber link");
  assert.equal(showsSubscriberReturnLink(true, false), true, "resolved Subscriber chat keeps the profile link");

  assert.match(presentation, /!loadingHistory\s*&&\s*!chatError\s*&&\s*messages\.length === 0/);
  assert.match(presentation, /Your private conversation with \{creatorName\} starts here\./);
  assert.match(presentation, /<form className="chatInput"/);
  assert.match(presentation, /const composerDisabled = isTyping \|\| loadingHistory \|\| !selectedPersona \|\| Boolean\(chatError\);/);
});

test("persona choice describes Twin continuity and contextual media reactions stay with their message", () => {
  const presentation = source("components/ConversationPresentation.tsx");

  assert.match(
    presentation,
    /Choose how \$\{creatorName\}'s Twin continues the conversation in the next reply/,
  );
  assert.match(presentation, /The Twin carries this tone into the next reply\./);
  assert.match(presentation, /\$\{creatorName\} remains the person in this relationship\./);
  assert.doesNotMatch(presentation, /Choose a side of/);

  const bubbleStart = presentation.indexOf('<div className={`bubble ${message.sender}`}>');
  const messageEnd = presentation.indexOf("\n                  {timestamp && (", bubbleStart);
  const bubble = presentation.slice(bubbleStart, messageEnd);
  const attachedMedia = bubble.indexOf('className="deliveryCard"');
  const routedMoment = bubble.indexOf("{message.routedMedia && (");
  const reaction = bubble.indexOf("<MediaReactionControl");

  assert.ok(bubbleStart >= 0 && messageEnd > bubbleStart, "message content should be inside its conversation bubble");
  assert.ok(attachedMedia >= 0 && routedMoment > attachedMedia, "delivered and routed media should remain contextual to the message");
  assert.ok(reaction > routedMoment, "the media reaction should remain attached to that message");
});

test("Creator media is framed as relationship moments with its private-routing disclosure intact", () => {
  const library = source("components/creator-platform/CreatorContentLibrary.tsx");
  const dashboard = source("components/creator-platform/CreatorPlatformHome.tsx");

  assert.match(library, /Moments for your relationships/);
  assert.match(library, /No moments added yet\./);
  assert.match(library, /Real photos and short videos are stored privately/);
  assert.match(library, /it does not send, unlock, sell, or recommend anything today/);
  assert.match(library, /Existing audience and Twin-permission checks remain separate/);
  assert.doesNotMatch(library, /authorized media inventory|routing-ready inventory/);
  assert.match(dashboard, /Anonymous themes people looked for when JUME could not find a matching moment/);
  assert.match(dashboard, /href="\/creator\/personas"/);
  assert.match(dashboard, /Explore Twin personas/);
});