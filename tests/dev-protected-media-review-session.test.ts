import assert from "node:assert/strict";
import test from "node:test";
import {
  CREATOR_B_FINGERPRINT,
  CREATOR_B_ID,
  SUBSCRIBER_B_ID,
} from "../lib/subscriberALinkPreflight";
import {
  classifyDevProtectedMediaReviewSessionPreflight,
} from "../lib/devProtectedMediaReviewSession";
import { SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT } from "../lib/subscriberReviewPreflight";
import { DEV_PROTECTED_MEDIA_REVIEW } from "../lib/devProtectedMediaReviewFixture";

const validIdentityPreflight = {
  operatorFingerprint: CREATOR_B_FINGERPRINT,
  operatorLinks: [{ creatorId: CREATOR_B_ID, subscriberId: null }],
  creatorOwnerFingerprints: [CREATOR_B_FINGERPRINT],
  subscriberExists: true,
  subscriberLinks: [{
    creatorId: null,
    identityFingerprint: SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT,
  }],
  relationship: {
    id: DEV_PROTECTED_MEDIA_REVIEW.relationshipId,
    creatorId: DEV_PROTECTED_MEDIA_REVIEW.creatorId,
    subscriberId: SUBSCRIBER_B_ID,
    creatorSlug: DEV_PROTECTED_MEDIA_REVIEW.creatorSlug,
  },
};

test("Protected Media review identity checks allow the existing beta-b Subscriber B link", () => {
  const inputWithUnrelatedOldConversationState = {
    ...validIdentityPreflight,
    priorMiraMessageCount: 37,
  };
  const result = classifyDevProtectedMediaReviewSessionPreflight(inputWithUnrelatedOldConversationState);

  assert.equal(result.status, "PASS");
  assert.equal(result.target.subscriberId, SUBSCRIBER_B_ID);
  assert.equal(result.target.creatorSlug, "beta-b");
});

test("Protected Media review session stops for changed operator, Subscriber B link, or relationship", () => {
  assert.equal(classifyDevProtectedMediaReviewSessionPreflight({
    ...validIdentityPreflight,
    operatorLinks: [{ creatorId: "another-creator", subscriberId: null }],
  }).status, "STOP");
  assert.equal(classifyDevProtectedMediaReviewSessionPreflight({
    ...validIdentityPreflight,
    subscriberLinks: [{ creatorId: null, identityFingerprint: "0000000000000000" }],
  }).status, "STOP");
  assert.equal(classifyDevProtectedMediaReviewSessionPreflight({
    ...validIdentityPreflight,
    relationship: { ...validIdentityPreflight.relationship, creatorSlug: "beta-a" },
  }).status, "STOP");
});