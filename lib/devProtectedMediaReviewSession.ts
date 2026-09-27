import type { PoolClient } from "pg";
import {
  CREATOR_B_FINGERPRINT,
  CREATOR_B_ID,
  identityFingerprint,
  SUBSCRIBER_B_ID,
} from "@/lib/subscriberALinkPreflight";
import { SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT } from "@/lib/subscriberReviewPreflight";
import { DEV_PROTECTED_MEDIA_REVIEW } from "@/lib/devProtectedMediaReviewFixture";

type OperatorLink = {
  creatorId: string | null;
  subscriberId: string | null;
};

type SubscriberLink = {
  creatorId: string | null;
  identityFingerprint: string;
};

type ExistingRelationship = {
  id: string;
  creatorId: string;
  subscriberId: string;
  creatorSlug: string;
};

export function classifyDevProtectedMediaReviewSessionPreflight(input: {
  operatorFingerprint: string;
  operatorLinks: OperatorLink[];
  creatorOwnerFingerprints: string[];
  subscriberExists: boolean;
  subscriberLinks: SubscriberLink[];
  relationship: ExistingRelationship | null;
}) {
  const operatorLink = input.operatorLinks[0];
  const subscriberLink = input.subscriberLinks[0];
  const relationship = input.relationship;
  const checks = {
    operatorIsTheExistingBetaBCreator:
      input.operatorFingerprint === CREATOR_B_FINGERPRINT &&
      input.operatorLinks.length === 1 &&
      operatorLink?.creatorId === CREATOR_B_ID &&
      operatorLink.subscriberId === null,
    betaBCreatorOwnershipLinkMatches:
      input.creatorOwnerFingerprints.length === 1 &&
      input.creatorOwnerFingerprints[0] === CREATOR_B_FINGERPRINT,
    subscriberBExists: input.subscriberExists,
    subscriberBHasItsExistingLinkedIdentity:
      input.subscriberLinks.length === 1 &&
      subscriberLink?.creatorId === null &&
      subscriberLink.identityFingerprint === SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT,
    existingRelationshipTargetsBetaB:
      relationship?.id === DEV_PROTECTED_MEDIA_REVIEW.relationshipId &&
      relationship.creatorId === DEV_PROTECTED_MEDIA_REVIEW.creatorId &&
      relationship.subscriberId === SUBSCRIBER_B_ID &&
      relationship.creatorSlug === DEV_PROTECTED_MEDIA_REVIEW.creatorSlug,
  };

  return {
    status: Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: input.operatorFingerprint,
    subscriberLinkFingerprint:
      input.subscriberLinks.length === 1 ? subscriberLink.identityFingerprint : null,
    target: {
      subscriberId: SUBSCRIBER_B_ID,
      creatorSlug: DEV_PROTECTED_MEDIA_REVIEW.creatorSlug,
      relationshipId: DEV_PROTECTED_MEDIA_REVIEW.relationshipId,
    },
    checks,
  };
}

export async function readDevProtectedMediaReviewSessionPreflight(
  client: PoolClient,
  operatorUserId: string,
) {
  const [operatorLinks, creatorOwnerLinks, subscriberRows, subscriberLinks, relationship] =
    await Promise.all([
      client.query<{ creator_id: string | null; subscriber_id: string | null }>(
        "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
        [operatorUserId],
      ),
      client.query<{ auth_user_id: string }>(
        "SELECT auth_user_id FROM account_links WHERE creator_id = $1",
        [CREATOR_B_ID],
      ),
      client.query<{ id: string }>(
        "SELECT id FROM subscribers WHERE id = $1",
        [SUBSCRIBER_B_ID],
      ),
      client.query<{ auth_user_id: string; creator_id: string | null }>(
        "SELECT auth_user_id, creator_id FROM account_links WHERE subscriber_id = $1",
        [SUBSCRIBER_B_ID],
      ),
      client.query<{
        id: string;
        creator_id: string;
        subscriber_id: string;
        creator_slug: string;
      }>(
        `SELECT r.id, r.creator_id, r.subscriber_id, c.slug AS creator_slug
         FROM relationships r
         JOIN creators c ON c.id = r.creator_id
         WHERE r.id = $1`,
        [DEV_PROTECTED_MEDIA_REVIEW.relationshipId],
      ),
    ]);

  const subscriberLink = subscriberLinks.rows[0];
  const relationshipRow = relationship.rows[0];
  return classifyDevProtectedMediaReviewSessionPreflight({
    operatorFingerprint: identityFingerprint(operatorUserId),
    operatorLinks: operatorLinks.rows.map((row) => ({
      creatorId: row.creator_id,
      subscriberId: row.subscriber_id,
    })),
    creatorOwnerFingerprints: creatorOwnerLinks.rows.map((row) => identityFingerprint(row.auth_user_id)),
    subscriberExists: subscriberRows.rows.length === 1,
    subscriberLinks: subscriberLinks.rows.map((row) => ({
      creatorId: row.creator_id,
      identityFingerprint: identityFingerprint(row.auth_user_id),
    })),
    relationship: relationshipRow
      ? {
        id: relationshipRow.id,
        creatorId: relationshipRow.creator_id,
        subscriberId: relationshipRow.subscriber_id,
        creatorSlug: relationshipRow.creator_slug,
      }
      : null,
  });
}