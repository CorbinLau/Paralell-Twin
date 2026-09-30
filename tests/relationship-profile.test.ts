import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  getRelationshipProfileState,
  mapCreatorPreview,
  mapCreatorPublicProfile,
  type CreatorPreviewPayload,
  type CreatorPublicProfilePayload,
  type RelationshipProfileGift,
} from "../lib/relationshipProfile";
import { CREATOR_GIFT_OPTIONS } from "../lib/creatorGifts";
import { createEmptyMiaDemoState, startMiaMockSubscription } from "../lib/miaRelationshipEconomy";
import { mapMiaRelationshipProfile } from "../lib/miaRelationshipProfile";

const gifts: RelationshipProfileGift[] = CREATOR_GIFT_OPTIONS.map((gift) => ({ ...gift }));

function publicPayload(overrides: Partial<CreatorPublicProfilePayload> = {}): CreatorPublicProfilePayload {
  return {
    profile: {
      creatorId: "creator-mira",
      displayName: "Mira",
      slug: "mira",
      bio: "A small-world photographer.",
      shortLine: "Usually chasing afternoon light.",
      presenceLine: "Here when the day slows down.",
      heroMediaReference: "/demo-media/review-public-sample.svg",
    },
    treat: {
      monthlyPriceCents: 1499,
      currency: "USD",
      invitationCopy: "Come a little closer.",
      ctaCopy: "Stay a little closer",
    },
    content: [
      {
        id: "public-one",
        mediaType: "PHOTO",
        caption: "A quiet afternoon",
        teaser: "",
        visibility: "PUBLIC",
        locked: false,
        mediaReference: "/demo-media/review-public-sample.svg",
      },
      {
        id: "private-one",
        mediaType: "PHOTO",
        caption: "A work in progress",
        teaser: "A little more of the studio",
        visibility: "SUBSCRIBER",
        locked: true,
        mediaReference: "/private/real-creator-media.jpg",
      },
      {
        id: "relationship-one",
        mediaType: "VIDEO",
        caption: "For one relationship",
        teaser: "A specific private moment",
        visibility: "SPECIFIC_RELATIONSHIP",
        locked: true,
        mediaReference: "/private/relationship-only-video.mp4",
      },
    ],
    relationshipStarted: false,
    entitled: false,
    entitlementStatus: "NONE",
    subscribedAt: null,
    developmentPreview: false,
    gifts,
    ...overrides,
  };
}

function previewPayload(): CreatorPreviewPayload {
  return {
    profile: {
      ...publicPayload().profile,
      publicationStatus: "PUBLISHED",
    },
    treat: {
      monthlyPriceCents: 999,
      currency: "USD",
      invitationCopy: "A little closer, in my own words.",
      ctaCopy: "Come along",
      active: true,
    },
    gifts,
    content: [
      {
        id: "public",
        mediaType: "PHOTO",
        mediaReference: "/demo-media/review-public-sample.svg",
        caption: "Public day",
        teaser: "",
        visibility: "PUBLIC",
        publicationState: "PUBLISHED",
      },
      {
        id: "subscriber",
        mediaType: "PHOTO",
        mediaReference: "/private/subscriber-photo.jpg",
        caption: "Private day",
        teaser: "A real preview",
        visibility: "SUBSCRIBER",
        publicationState: "PUBLISHED",
      },
      {
        id: "relationship",
        mediaType: "PHOTO",
        mediaReference: "/private/relationship-photo.jpg",
        caption: "For one relationship",
        teaser: "A specific moment",
        visibility: "SPECIFIC_RELATIONSHIP",
        publicationState: "PUBLISHED",
      },
      {
        id: "draft",
        mediaType: "PHOTO",
        mediaReference: "/private/draft-photo.jpg",
        caption: "Not shared yet",
        teaser: "",
        visibility: "PUBLIC",
        publicationState: "DRAFT",
      },
      {
        id: "human-only",
        mediaType: "PHOTO",
        mediaReference: "/private/human-only.jpg",
        caption: "Only me",
        teaser: "",
        visibility: "CREATOR_ONLY",
        publicationState: "PUBLISHED",
      },
      {
        id: "app-eligible",
        mediaType: "PHOTO",
        mediaReference: "/private/app-only.jpg",
        caption: "Not available",
        teaser: "",
        visibility: "APP_ELIGIBLE",
        publicationState: "PUBLISHED",
      },
    ],
  };
}

test("public profiles omit private inventory for anonymous, linked, and entitled Subscribers", () => {
  const base = publicPayload();
  const hiddenItems = base.content.filter((item) => item.visibility !== "PUBLIC");
  const entitledContent = base.content.map((item) => item.visibility === "PUBLIC"
    ? item
    : {
      ...item,
      locked: false,
      mediaReference: `/private/entitled-${item.id}.jpg`,
    });
  const profiles = [
    ["anonymous/public", mapCreatorPublicProfile(base)],
    ["linked but unentitled", mapCreatorPublicProfile(publicPayload({
      relationshipStarted: true,
      entitled: false,
      entitlementStatus: "NONE",
    }))],
    ["entitled Subscriber", mapCreatorPublicProfile(publicPayload({
      relationshipStarted: true,
      entitled: true,
      entitlementStatus: "ACTIVE",
      subscribedAt: "2026-09-01T00:00:00.000Z",
      content: entitledContent,
    }))],
  ] as const;

  for (const [state, profile] of profiles) {
    assert.deepEqual(profile.publicMedia.map((item) => item.id), ["public-one"], state);
    assert.deepEqual(profile.subscriberMedia, [], state);
    const serialized = JSON.stringify(profile);
    for (const item of hiddenItems) {
      for (const privateValue of [
        item.id,
        item.caption,
        item.teaser,
        item.mediaReference ?? "",
      ]) {
        assert.equal(serialized.includes(privateValue), false, `${state} exposes ${privateValue}`);
      }
    }
  }

  assert.equal(profiles[0][1].relationship.relationshipStarted, false);
  assert.equal(profiles[1][1].relationship.relationshipStarted, true);
  assert.equal(profiles[1][1].relationship.entitled, false);
  assert.equal(profiles[2][1].relationship.entitled, true);
  assert.equal(getRelationshipProfileState(profiles[2][1].relationship), "ENTITLED");
});

test("the public profile API limits its query and response projection to PUBLIC inventory", () => {
  const route = readFileSync(
    resolve(process.cwd(), "app/api/creator-platform/public/[slug]/route.ts"),
    "utf8",
  );

  assert.match(route, /AND i\.visibility = 'PUBLIC'/);
  assert.match(route, /if \(visibility !== "PUBLIC"\) return \[\]/);
});

test("mapping a public profile does not mutate relationship truth", () => {
  const payload = Object.freeze(publicPayload({
    relationshipStarted: false,
    entitled: false,
    entitlementStatus: "NONE",
    subscribedAt: null,
  }));
  const before = {
    relationshipStarted: payload.relationshipStarted,
    entitled: payload.entitled,
    entitlementStatus: payload.entitlementStatus,
    subscribedAt: payload.subscribedAt,
  };

  mapCreatorPublicProfile(payload);

  assert.deepEqual({
    relationshipStarted: payload.relationshipStarted,
    entitled: payload.entitled,
    entitlementStatus: payload.entitlementStatus,
    subscribedAt: payload.subscribedAt,
  }, before);
});

test("Creator preview simulates a started relationship without unlocking subscriber media", () => {
  const payload = previewPayload();
  const started = mapCreatorPreview(payload, "RELATIONSHIP_STARTED");
  assert.equal(started.relationship.relationshipStarted, true);
  assert.equal(started.relationship.entitled, false);
  assert.equal(started.subscriberMedia.find((item) => item.id === "subscriber")?.locked, true);
  assert.equal(started.subscriberMedia.find((item) => item.id === "subscriber")?.src, undefined);
  assert.equal(started.subscriberMedia.find((item) => item.id === "relationship")?.locked, true);
  assert.equal(started.publicMedia.length, 1);

  const subscriber = mapCreatorPreview(payload, "SUBSCRIBER");
  assert.equal(subscriber.relationship.entitled, true);
  assert.equal(subscriber.subscriberMedia.find((item) => item.id === "subscriber")?.src, "/private/subscriber-photo.jpg");
  assert.equal(subscriber.subscriberMedia.find((item) => item.id === "relationship")?.src, undefined);
  assert.equal(
    [...subscriber.publicMedia, ...subscriber.subscriberMedia].some((item) =>
      ["draft", "human-only", "app-eligible"].includes(item.id)),
    false,
  );
});

test("ended entitlement remains distinct from an active relationship", () => {
  const model = mapCreatorPublicProfile(publicPayload({
    relationshipStarted: true,
    entitled: false,
    entitlementStatus: "ENDED",
    subscribedAt: "2026-08-01T00:00:00.000Z",
  }));
  assert.equal(getRelationshipProfileState(model.relationship), "ENTITLEMENT_ENDED");
  assert.equal(model.relationship.relationshipStarted, true);
  assert.equal(model.relationship.entitled, false);
});

test("different Creator records produce distinct presentation and Treat data", () => {
  const mira = mapCreatorPublicProfile(publicPayload());
  const owen = mapCreatorPublicProfile(publicPayload({
    profile: {
      creatorId: "creator-owen",
      displayName: "Owen",
      slug: "owen",
      bio: "A different Creator profile.",
      shortLine: "Outdoors most weekends.",
      presenceLine: "Around after the trail.",
      heroMediaReference: "/demo-media/review-subscriber-sample.svg",
    },
    treat: {
      monthlyPriceCents: 999,
      currency: "USD",
      invitationCopy: "See you outside.",
      ctaCopy: "Join me on the trail",
    },
  }));
  assert.equal(mira.creator.displayName, "Mira");
  assert.equal(owen.creator.displayName, "Owen");
  assert.notEqual(mira.creator.personalityLine, owen.creator.personalityLine);
  assert.notEqual(mira.treat?.monthlyPriceCents, owen.treat?.monthlyPriceCents);
});

test("Mia's relationship profile adapter keeps its local demo state separate", () => {
  const free = mapMiaRelationshipProfile(createEmptyMiaDemoState());
  const subscribedState = startMiaMockSubscription(
    createEmptyMiaDemoState(),
    "2026-09-20T00:00:00.000Z",
  );
  const subscribed = mapMiaRelationshipProfile(subscribedState);

  assert.equal(free.creator.displayName, "Mia");
  assert.equal(free.relationship.relationshipStarted, false);
  assert.equal(free.relationship.entitled, false);
  assert.equal(free.subscriberMedia[0].locked, true);
  assert.equal(free.subscriberMedia[0].src, undefined);
  assert.match(free.subscriberMedia[0].previewSrc ?? "", /^\/images\/relationship-economy\//);
  assert.equal(subscribed.relationship.relationshipStarted, true);
  assert.equal(subscribed.relationship.entitled, true);
  assert.equal(subscribed.subscriberMedia[0].src, "/images/relationship-economy/mia-private-everyday.jpg");
  assert.equal(subscribed.gifts[0].currency, "AUD");
});