import type { PoolClient } from "pg";
import {
  CREATOR_B_FINGERPRINT,
  CREATOR_B_ID,
  SUBSCRIBER_B_ID,
  identityFingerprint,
} from "./subscriberALinkPreflight";

export const SUBSCRIBER_REVIEW_CREATOR_SLUG = "sample-mira";
export const SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT = "7680fd4990b10c0a";
const SUBSCRIBER_B_RELATIONSHIP_ID = "beta-fixture-relationship-b";

export async function readSubscriberReviewPreflight(client: PoolClient, operatorUserId: string) {
  const operatorLinks = await client.query<{ creator_id: string | null; subscriber_id: string | null }>(
    "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
    [operatorUserId],
  );
  const creatorBLinks = await client.query<{ auth_user_id: string }>(
    "SELECT auth_user_id FROM account_links WHERE creator_id = $1",
    [CREATOR_B_ID],
  );
  const subscriberRows = await client.query<{ id: string }>(
    "SELECT id FROM subscribers WHERE id = $1",
    [SUBSCRIBER_B_ID],
  );
  const subscriberLinks = await client.query<{ auth_user_id: string; creator_id: string | null }>(
    "SELECT auth_user_id, creator_id FROM account_links WHERE subscriber_id = $1",
    [SUBSCRIBER_B_ID],
  );
  const betaBRelationship = await client.query<{
    id: string;
    subscriber_id: string;
    creator_slug: string;
  }>(
    `SELECT r.id, r.subscriber_id, c.slug AS creator_slug
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     WHERE r.id = $1`,
    [SUBSCRIBER_B_RELATIONSHIP_ID],
  );
  const miraCreator = await client.query<{ id: string }>(
    "SELECT id FROM creators WHERE slug = $1",
    [SUBSCRIBER_REVIEW_CREATOR_SLUG],
  );
  const miraState = await client.query<{
    relationship_count: number;
    message_count: number;
    subscription_count: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM relationships r
        WHERE r.creator_id = $1 AND r.subscriber_id = $2) AS relationship_count,
       (SELECT count(*)::int FROM relationships r
        JOIN conversation_messages m ON m.relationship_id = r.id
        WHERE r.creator_id = $1 AND r.subscriber_id = $2) AS message_count,
       (SELECT count(*)::int FROM relationship_subscriptions s
        WHERE s.creator_id = $1 AND s.subscriber_id = $2) AS subscription_count`,
    [miraCreator.rows[0]?.id ?? null, SUBSCRIBER_B_ID],
  );

  const operatorLink = operatorLinks.rows[0];
  const creatorBLink = creatorBLinks.rows[0];
  const subscriberLink = subscriberLinks.rows[0];
  const relationship = betaBRelationship.rows[0];
  const state = miraState.rows[0] ?? {
    relationship_count: 0,
    message_count: 0,
    subscription_count: 0,
  };
  const checks = {
    operatorIsTheExistingBetaBCreator:
      identityFingerprint(operatorUserId) === CREATOR_B_FINGERPRINT &&
      operatorLinks.rows.length === 1 &&
      operatorLink?.creator_id === CREATOR_B_ID &&
      operatorLink.subscriber_id === null,
    betaBCreatorOwnershipLinkIsPreserved:
      creatorBLinks.rows.length === 1 &&
      identityFingerprint(creatorBLink.auth_user_id) === CREATOR_B_FINGERPRINT,
    subscriberBFixtureExists: subscriberRows.rows.length === 1,
    subscriberBHasItsExistingSubscriberAccountLink:
      subscriberLinks.rows.length === 1 &&
      subscriberLink?.creator_id === null &&
      identityFingerprint(subscriberLink.auth_user_id) === SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT,
    linkedSubscriberBFixtureRelationshipMatches:
      relationship?.id === SUBSCRIBER_B_RELATIONSHIP_ID &&
      relationship.subscriber_id === SUBSCRIBER_B_ID &&
      relationship.creator_slug === "beta-b",
    sampleMiraExists: miraCreator.rows.length === 1,
    sampleMiraHasNoConversationMessages: state.message_count === 0,
    sampleMiraHasNoSubscription: state.subscription_count === 0,
  };

  return {
    status: Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: identityFingerprint(operatorUserId),
    subscriberLinkFingerprint:
      subscriberLinks.rows.length === 1 ? identityFingerprint(subscriberLink.auth_user_id) : null,
    target: {
      subscriberId: SUBSCRIBER_B_ID,
      creatorSlug: SUBSCRIBER_REVIEW_CREATOR_SLUG,
      existingFixtureSlug: "beta-b",
    },
    miraState: {
      relationshipCount: state.relationship_count,
      messageCount: state.message_count,
      subscriptionCount: state.subscription_count,
    },
    checks,
  };
}