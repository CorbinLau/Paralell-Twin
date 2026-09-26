import assert from "node:assert/strict";
import test from "node:test";
import {
  createEmptyMiaDemoState,
  formatMiaMoney,
  getMiaCommercialSummary,
  getMiaMediaVisibility,
  MIA_GIFTS,
  MIA_MONTHLY_PRICE_CENTS,
  MIA_PROFILE_COPY,
  MIA_PUBLIC_MEDIA,
  MIA_SUBSCRIBER_MEDIA,
  parseMiaDemoState,
  recordMiaMockGift,
  shouldOpenMiaSubscriptionSheet,
  startMiaMockSubscription,
} from "../lib/miaRelationshipEconomy";

test("free and subscribed mock relationships control media visibility without database state", () => {
  const free = createEmptyMiaDemoState();
  assert.equal(getMiaMediaVisibility(MIA_PUBLIC_MEDIA[0], free.subscribed), "VISIBLE");
  assert.equal(getMiaMediaVisibility(MIA_SUBSCRIBER_MEDIA[0], free.subscribed), "BLURRED");

  const subscribed = startMiaMockSubscription(free, "2026-09-26T10:00:00.000Z");
  assert.equal(getMiaMediaVisibility(MIA_SUBSCRIBER_MEDIA[0], subscribed.subscribed), "VISIBLE");
  assert.equal(subscribed.subscribedAt, "2026-09-26T10:00:00.000Z");
  assert.deepEqual(subscribed.gifts, []);
});

test("mock subscription changes relationship state without creating a charge", () => {
  const next = startMiaMockSubscription(createEmptyMiaDemoState(), "2026-09-26T10:00:00.000Z");
  assert.equal(next.subscribed, true);
  assert.equal(next.gifts.length, 0);
  assert.equal("charges" in next, false);
  assert.equal("paymentIntent" in next, false);
  assert.equal(MIA_MONTHLY_PRICE_CENTS, 1499);
});

test("a locked subscriber-media preview opens the relationship subscription path, not an individual unlock", () => {
  assert.equal(shouldOpenMiaSubscriptionSheet(MIA_SUBSCRIBER_MEDIA[0], false), true);
  assert.equal(shouldOpenMiaSubscriptionSheet(MIA_PUBLIC_MEDIA[0], false), false);
  assert.equal(shouldOpenMiaSubscriptionSheet(MIA_SUBSCRIBER_MEDIA[0], true), false);
  assert.equal(MIA_PROFILE_COPY.subscriptionCta, "Fine… coffee's on me");
  assert.equal(MIA_PROFILE_COPY.giftCta, "Send Mia a little something");
  assert.equal(`${formatMiaMoney(MIA_MONTHLY_PRICE_CENTS)}/month`, "$14.99/month");
  assert.equal(MIA_PROFILE_COPY.renewalDisclosure, "Renews monthly · Cancel anytime");
  assert.match(MIA_PROFILE_COPY.relationshipPassage, /Stay a little closer/);
  assert.match(MIA_PROFILE_COPY.appearanceDisclosure, /occasional, not guaranteed/);
  const teasers = MIA_SUBSCRIBER_MEDIA.map((media) => media.previewTeaser);
  assert.equal(new Set(teasers).size, MIA_SUBSCRIBER_MEDIA.length);
  assert.ok(teasers.every((teaser) => typeof teaser === "string" && teaser.length > 0));
  assert.ok(teasers.every((teaser) => !/tap to see|private moment/i.test(teaser ?? "")));
});

test("mock Gifts are separate local events and do not mutate subscription or sentiment", () => {
  const subscribed = startMiaMockSubscription(createEmptyMiaDemoState(), "2026-09-26T10:00:00.000Z");
  const gift = recordMiaMockGift(subscribed, "coffee", "2026-09-26T10:30:00.000Z", "gift-1");
  assert.equal(gift.gifts.length, 1);
  assert.equal(gift.gifts[0].amountCents, 500);
  assert.equal(MIA_GIFTS[0].receipt, "A coffee for Mia.");
  assert.equal(gift.subscribed, true);
  assert.equal(gift.subscribedAt, subscribed.subscribedAt);
  assert.equal("sentiment" in gift, false);
  assert.equal("relationshipDepth" in gift, false);
  assert.throws(() => recordMiaMockGift(createEmptyMiaDemoState(), "coffee", "2026-09-26T10:30:00.000Z", "gift-2"));
});

test("Creator commercial totals filter mock Gifts by period and disclose no billing", () => {
  let state = startMiaMockSubscription(createEmptyMiaDemoState(), "2026-08-10T10:00:00.000Z");
  state = recordMiaMockGift(state, "coffee", "2026-09-03T10:00:00.000Z", "gift-september");
  state = recordMiaMockGift(state, "flowers", "2026-08-30T10:00:00.000Z", "gift-august");

  const month = getMiaCommercialSummary(state, "month", new Date("2026-09-26T12:00:00.000Z"));
  assert.equal(month.activeSubscribers, 1);
  assert.equal(month.giftCount, 1);
  assert.equal(month.giftTotalCents, 500);
  assert.equal(month.monthlyPlanValueCents, 1499);
  assert.equal(month.totalMockSpendCents, 1999);
  assert.equal(month.referenceCreatorShareCents, 1199);
  assert.equal(month.referenceJumeShareCents, 300);
  assert.equal(month.topSupporter?.label, "Demo Subscriber");
  assert.equal(month.topSupporter?.mockValueCents, 1999);
  assert.equal(month.topSupporter?.giftTotalCents, 500);
  assert.match(month.billingNotice, /No payment, renewal, or payout/);

  const all = getMiaCommercialSummary(state, "all", new Date("2026-09-26T12:00:00.000Z"));
  assert.equal(all.giftCount, 2);
  assert.equal(all.giftTotalCents, 2500);
  assert.equal(all.totalMockSpendCents, 3999);
  assert.equal(parseMiaDemoState(all), null);
});