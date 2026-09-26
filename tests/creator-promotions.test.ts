import test from "node:test";
import assert from "node:assert/strict";
import {
  mapCreatorTreatAvailability,
  prepareCreatorPromotion,
} from "../lib/creatorPromotionAvailability";
import {
  canChooseUnattributedPromotion,
  campaignSlugFromLabel,
  chooseEligiblePromotion,
  deriveCampaignAttribution,
  isPublicCampaignMatch,
  isPromotionEligible,
  summarizeCampaignEvents,
  type CreatorPromotion,
} from "../lib/creatorPromotions";

const now = new Date("2026-09-26T00:00:00.000Z");

function promotion(overrides: Partial<CreatorPromotion> = {}): CreatorPromotion {
  return {
    id: "promotion-first",
    creatorId: "creator-1",
    type: "FIRST_MONTH",
    status: "ACTIVE",
    invitationCopy: "come stay for a bit",
    ctaCopy: "I'm in",
    copyOrigin: "CREATOR_APPROVED_SUGGESTION",
    promotionalPriceCents: 749,
    normalMonthlyPriceCents: 1499,
    currency: "USD",
    startsAt: "2026-09-01T00:00:00.000Z",
    endsAt: null,
    redemptionLimit: null,
    redemptionsUsed: 0,
    ...overrides,
  };
}

test("a persisted enabled $14.99 Treat allows an active $7.49 FIRST_MONTH offer with the correct recurring price", () => {
  const persistedTreat = mapCreatorTreatAvailability({
    monthly_price_cents: 1499,
    currency: "USD",
    active: true,
  });
  const prepared = prepareCreatorPromotion(persistedTreat, {
    type: "FIRST_MONTH",
    promotionalPriceCents: 749,
    active: true,
  });
  assert.deepEqual(prepared, {
    available: true,
    normalMonthlyPriceCents: 1499,
    currency: "USD",
    status: "ACTIVE",
    eligibilityRule: "NEVER_PAID",
  });

  const savedOffer = promotion({
    type: "FIRST_MONTH",
    status: prepared.status,
    promotionalPriceCents: 749,
    normalMonthlyPriceCents: prepared.normalMonthlyPriceCents,
    currency: prepared.currency,
  });
  assert.equal(savedOffer.promotionalPriceCents, 749);
  assert.equal(savedOffer.normalMonthlyPriceCents, 1499);
  assert.equal(savedOffer.status, "ACTIVE");
});

test("a genuinely disabled saved Treat blocks an available offer with a visible error", () => {
  const persistedTreat = mapCreatorTreatAvailability({
    monthly_price_cents: 1499,
    currency: "USD",
    active: false,
  });
  const availability = prepareCreatorPromotion(persistedTreat, {
    type: "FIRST_MONTH",
    promotionalPriceCents: 749,
    active: true,
  });
  assert.deepEqual(availability, {
    available: false,
    status: 409,
    error: "Save and enable your regular Creator Treat before adding an offer.",
  });
});

test("FIRST_MONTH is available only to a never-paid, inactive relationship", () => {
  const firstMonth = promotion();
  assert.equal(isPromotionEligible(firstMonth, {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  }, now), true);
  assert.equal(isPromotionEligible(firstMonth, {
    hasPreviousPaidSubscription: true,
    currentlyEntitled: false,
  }, now), false);
  assert.equal(isPromotionEligible(firstMonth, {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: true,
  }, now), false);
});

test("a relationship start by itself does not count as a previous paid subscription", () => {
  const relationshipState = Object.freeze({
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  });
  assert.equal(isPromotionEligible(promotion(), relationshipState, now), true);
  assert.deepEqual(relationshipState, {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  });
});

test("promotion eligibility reads commercial state without changing relationship context", () => {
  const relationshipContext = Object.freeze({
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
    relationshipDepth: "CLOSE",
    sentimentAuthority: "YELLOW",
  });
  assert.equal(isPromotionEligible(promotion(), relationshipContext, now), true);
  assert.equal(relationshipContext.relationshipDepth, "CLOSE");
  assert.equal(relationshipContext.sentimentAuthority, "YELLOW");
});

test("COME_BACK requires a prior paid subscription and inactive entitlement", () => {
  const comeBack = promotion({ type: "COME_BACK", id: "promotion-comeback" });
  assert.equal(isPromotionEligible(comeBack, {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  }, now), false);
  assert.equal(isPromotionEligible(comeBack, {
    hasPreviousPaidSubscription: true,
    currentlyEntitled: true,
  }, now), false);
  assert.equal(isPromotionEligible(comeBack, {
    hasPreviousPaidSubscription: true,
    currentlyEntitled: false,
  }, now), true);
});

test("campaign selection does not override offer eligibility or real limits", () => {
  const comeback = promotion({ type: "COME_BACK", id: "comeback" });
  assert.equal(chooseEligiblePromotion([comeback], {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  }, now), null);
  assert.equal(isPromotionEligible(promotion({ redemptionLimit: 3, redemptionsUsed: 3 }), {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  }, now), false);
  assert.equal(isPromotionEligible(promotion({ endsAt: "2026-09-26T00:00:00.000Z" }), {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  }, now), false);
  assert.equal(isPromotionEligible(promotion({ status: "DISABLED" }), {
    hasPreviousPaidSubscription: false,
    currentlyEntitled: false,
  }, now), false);
});

test("only the exact active campaign for this Creator can supply campaign attribution", () => {
  const activeCampaign = {
    creatorId: "creator-1",
    slug: "saturday-coffee-abc12345",
    status: "ACTIVE",
  };
  assert.equal(isPublicCampaignMatch(activeCampaign, "creator-1", "saturday-coffee-abc12345"), true);
  assert.equal(isPublicCampaignMatch(activeCampaign, "creator-1", "not-this-campaign"), false);
  assert.equal(isPublicCampaignMatch(activeCampaign, "creator-2", "saturday-coffee-abc12345"), false);
  assert.equal(isPublicCampaignMatch({ ...activeCampaign, status: "DISABLED" }, "creator-1", activeCampaign.slug), false);
  assert.equal(isPublicCampaignMatch(null, "creator-1", activeCampaign.slug), false);
});

test("an invalid campaign parameter cannot fall back into a promotion", () => {
  assert.equal(canChooseUnattributedPromotion(true, null), false);
  assert.equal(canChooseUnattributedPromotion(true, "prior-valid-campaign"), false);
  assert.equal(canChooseUnattributedPromotion(false, "prior-valid-campaign"), false);
  assert.equal(canChooseUnattributedPromotion(false, null), true);
});

test("campaign metrics count only captured commercial events", () => {
  const metrics = summarizeCampaignEvents([
    { eventType: "CAMPAIGN_VISIT", campaignId: "c1", createdAt: "2026-09-01T00:00:00Z" },
    { eventType: "PROFILE_VIEW", campaignId: "c1", createdAt: "2026-09-01T00:00:01Z" },
    { eventType: "RELATIONSHIP_START", campaignId: "c1", createdAt: "2026-09-01T00:00:02Z" },
    { eventType: "SUBSCRIPTION_STARTED", campaignId: "c1", createdAt: "2026-09-01T00:00:03Z" },
    { eventType: "GIFT_SENT", campaignId: "c1", createdAt: "2026-09-01T00:00:04Z" },
  ]);
  assert.deepEqual(metrics, {
    visits: 1,
    relationshipStarts: 1,
    treatViews: 0,
    promotionViews: 0,
    mockSubscriptions: 1,
    mockReactivations: 0,
    gifts: 1,
  });
});

test("original, last-touch, and conversion campaign remain distinct", () => {
  const attribution = deriveCampaignAttribution([
    { eventType: "CAMPAIGN_VISIT", campaignId: "coffee", campaignLabel: "Coffee", sourceLabel: "Instagram", createdAt: "2026-09-01T00:00:00Z", eventOrder: 10 },
    { eventType: "PROFILE_VIEW", campaignId: "coffee", campaignLabel: "Coffee", sourceLabel: "Instagram", createdAt: "2026-09-01T00:00:00Z", eventOrder: 11 },
    { eventType: "CAMPAIGN_VISIT", campaignId: "video", campaignLabel: "Video", sourceLabel: "TikTok", createdAt: "2026-09-01T00:00:00Z", eventOrder: 12 },
    { eventType: "SUBSCRIPTION_STARTED", campaignId: "video", campaignLabel: "Video", sourceLabel: "TikTok", createdAt: "2026-09-01T00:00:00Z", eventOrder: 13 },
  ]);
  assert.equal(attribution.original?.campaignId, "coffee");
  assert.equal(attribution.lastTouch?.campaignId, "video");
  assert.equal(attribution.conversion?.sourceLabel, "TikTok");
});

test("campaign slugs are readable and do not contain raw labels", () => {
  assert.equal(campaignSlugFromLabel("Saturday Coffee", "1234-abcd"), "saturday-coffee-1234abcd");
  assert.equal(campaignSlugFromLabel("☕️", "1234abcd"), "invite-1234abcd");
});