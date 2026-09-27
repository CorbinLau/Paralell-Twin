export const DEV_PROTECTED_MEDIA_REVIEW = {
  creatorId: "beta-fixture-creator-b",
  creatorSlug: "beta-b",
  subscriberId: "beta-fixture-subscriber-b",
  relationshipId: "beta-fixture-relationship-b",
  contentItemId: "af302b25-acb7-4c65-8d3b-0690a8aea7f1",
  mediaId: "4421472d-c649-4507-b961-b26e04215915",
  subscriptionId: "e8b19d75-8279-4564-a31a-b7b2d51ef001",
} as const;

export type DevProtectedMediaReviewSubscription = {
  id: string;
  creatorId: string;
  subscriberId: string;
  relationshipId: string | null;
  status: string;
};

export type DevProtectedMediaReviewState = "READY" | "ACTIVE" | "INACTIVE" | "STOP";

export function classifyDevProtectedMediaReviewState(input: {
  creatorPublicationStatus: string | null;
  contentPublicationState: string | null;
  subscription: DevProtectedMediaReviewSubscription | null;
}): DevProtectedMediaReviewState {
  const { creatorPublicationStatus, contentPublicationState, subscription } = input;

  if (!subscription) {
    return creatorPublicationStatus === "DRAFT" && contentPublicationState === "DRAFT"
      ? "READY"
      : "STOP";
  }

  if (
    subscription.id !== DEV_PROTECTED_MEDIA_REVIEW.subscriptionId ||
    subscription.creatorId !== DEV_PROTECTED_MEDIA_REVIEW.creatorId ||
    subscription.subscriberId !== DEV_PROTECTED_MEDIA_REVIEW.subscriberId ||
    subscription.relationshipId !== DEV_PROTECTED_MEDIA_REVIEW.relationshipId ||
    creatorPublicationStatus !== "PUBLISHED" ||
    contentPublicationState !== "PUBLISHED"
  ) {
    return "STOP";
  }

  if (subscription.status === "ACTIVE") return "ACTIVE";
  if (subscription.status === "ENDED") return "INACTIVE";
  return "STOP";
}