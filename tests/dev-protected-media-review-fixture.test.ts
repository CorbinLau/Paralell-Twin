import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyDevProtectedMediaReviewState,
  DEV_PROTECTED_MEDIA_REVIEW,
} from "../lib/devProtectedMediaReviewFixture";

const fixtureSubscription = {
  id: DEV_PROTECTED_MEDIA_REVIEW.subscriptionId,
  creatorId: DEV_PROTECTED_MEDIA_REVIEW.creatorId,
  subscriberId: DEV_PROTECTED_MEDIA_REVIEW.subscriberId,
  relationshipId: DEV_PROTECTED_MEDIA_REVIEW.relationshipId,
};

test("manual-review fixture is ready only from its recorded no-row draft baseline", () => {
  assert.equal(classifyDevProtectedMediaReviewState({
    creatorPublicationStatus: "DRAFT",
    contentPublicationState: "DRAFT",
    subscription: null,
  }), "READY");
  assert.equal(classifyDevProtectedMediaReviewState({
    creatorPublicationStatus: "PUBLISHED",
    contentPublicationState: "DRAFT",
    subscription: null,
  }), "STOP");
});

test("manual-review fixture recognizes only its exact active or ended subscription", () => {
  assert.equal(classifyDevProtectedMediaReviewState({
    creatorPublicationStatus: "PUBLISHED",
    contentPublicationState: "PUBLISHED",
    subscription: { ...fixtureSubscription, status: "ACTIVE" },
  }), "ACTIVE");
  assert.equal(classifyDevProtectedMediaReviewState({
    creatorPublicationStatus: "PUBLISHED",
    contentPublicationState: "PUBLISHED",
    subscription: { ...fixtureSubscription, status: "ENDED" },
  }), "INACTIVE");
  assert.equal(classifyDevProtectedMediaReviewState({
    creatorPublicationStatus: "PUBLISHED",
    contentPublicationState: "PUBLISHED",
    subscription: { ...fixtureSubscription, id: "other-subscription", status: "ACTIVE" },
  }), "STOP");
});