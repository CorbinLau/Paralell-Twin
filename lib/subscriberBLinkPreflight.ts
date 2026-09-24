import type { PoolClient } from "pg";
import {
  CREATOR_A_FINGERPRINT,
  CREATOR_A_ID,
  CREATOR_B_FINGERPRINT,
  CREATOR_B_ID,
  SUBSCRIBER_A_ID,
  SUBSCRIBER_B_ID,
  identityFingerprint,
} from "./subscriberALinkPreflight";

export const RELATIONSHIP_B_ID = "beta-fixture-relationship-b";
export const SUBSCRIBER_A_LINK_FINGERPRINT = "198600f833199d47";

export async function readSubscriberBPreflight(client: PoolClient, userId: string) {
  const currentLinks = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM account_links WHERE auth_user_id = $1",
    [userId],
  );
  const subscriberALinks = await client.query<{
    auth_user_id: string;
    creator_id: string | null;
  }>(
    "SELECT auth_user_id, creator_id FROM account_links WHERE subscriber_id = $1",
    [SUBSCRIBER_A_ID],
  );
  const subscriberBLinks = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM account_links WHERE subscriber_id = $1",
    [SUBSCRIBER_B_ID],
  );
  const creatorLinks = await client.query<{ creator_id: string; auth_user_id: string }>(
    `SELECT creator_id, auth_user_id FROM account_links
     WHERE creator_id = ANY($1::text[])`,
    [[CREATOR_A_ID, CREATOR_B_ID]],
  );
  const relationship = await client.query<{
    id: string;
    subscriber_id: string;
    creator_slug: string;
  }>(
    `SELECT r.id, r.subscriber_id, c.slug AS creator_slug
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     WHERE r.id = $1`,
    [RELATIONSHIP_B_ID],
  );

  const subscriberALink = subscriberALinks.rows[0];
  const creatorARows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_A_ID);
  const creatorBRows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_B_ID);
  const relationshipRow = relationship.rows[0];
  const checks = {
    authenticatedIdentityHasNoAccountLink: currentLinks.rows[0].count === 0,
    subscriberBHasNoAccountLink: subscriberBLinks.rows[0].count === 0,
    subscriberARemainsLinkedExactlyOnce:
      subscriberALinks.rows.length === 1 &&
      subscriberALink.creator_id === null &&
      identityFingerprint(subscriberALink.auth_user_id) === SUBSCRIBER_A_LINK_FINGERPRINT,
    creatorLinksMatchPreflightBaseline:
      creatorARows.length === 1 &&
      creatorBRows.length === 1 &&
      identityFingerprint(creatorARows[0].auth_user_id) === CREATOR_A_FINGERPRINT &&
      identityFingerprint(creatorBRows[0].auth_user_id) === CREATOR_B_FINGERPRINT,
    targetRelationshipIsExact:
      relationshipRow?.id === RELATIONSHIP_B_ID &&
      relationshipRow.subscriber_id === SUBSCRIBER_B_ID &&
      relationshipRow.creator_slug === "beta-b",
  };

  return {
    status: Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: identityFingerprint(userId),
    subscriberALinkFingerprint:
      subscriberALinks.rows.length === 1 ? identityFingerprint(subscriberALink.auth_user_id) : null,
    target: {
      subscriberId: SUBSCRIBER_B_ID,
      relationshipId: RELATIONSHIP_B_ID,
      creatorSlug: "beta-b",
    },
    creatorLinkFingerprints: {
      creatorA: creatorARows.length === 1 ? identityFingerprint(creatorARows[0].auth_user_id) : null,
      creatorB: creatorBRows.length === 1 ? identityFingerprint(creatorBRows[0].auth_user_id) : null,
    },
    checks,
    linkCreated: false,
  };
}

export async function verifySubscriberBLink(client: PoolClient, userId: string) {
  const identityLinks = await client.query<{
    creator_id: string | null;
    subscriber_id: string | null;
  }>(
    "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
    [userId],
  );
  const subscriberALinks = await client.query<{ auth_user_id: string; creator_id: string | null }>(
    "SELECT auth_user_id, creator_id FROM account_links WHERE subscriber_id = $1",
    [SUBSCRIBER_A_ID],
  );
  const subscriberBLinks = await client.query<{
    auth_user_id: string;
    creator_id: string | null;
  }>(
    "SELECT auth_user_id, creator_id FROM account_links WHERE subscriber_id = $1",
    [SUBSCRIBER_B_ID],
  );
  const creatorLinks = await client.query<{ creator_id: string; auth_user_id: string }>(
    `SELECT creator_id, auth_user_id FROM account_links
     WHERE creator_id = ANY($1::text[])`,
    [[CREATOR_A_ID, CREATOR_B_ID]],
  );
  const relationship = await client.query<{
    id: string;
    subscriber_id: string;
    creator_slug: string;
  }>(
    `SELECT r.id, r.subscriber_id, c.slug AS creator_slug
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     WHERE r.id = $1`,
    [RELATIONSHIP_B_ID],
  );

  const subscriberALink = subscriberALinks.rows[0];
  const subscriberBLink = subscriberBLinks.rows[0];
  const creatorARows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_A_ID);
  const creatorBRows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_B_ID);
  const relationshipRow = relationship.rows[0];
  const checks = {
    identityHasExactlyOneSubscriberBLink:
      identityLinks.rows.length === 1 &&
      identityLinks.rows[0].creator_id === null &&
      identityLinks.rows[0].subscriber_id === SUBSCRIBER_B_ID,
    subscriberBHasExactlyOneLink:
      subscriberBLinks.rows.length === 1 &&
      subscriberBLink.creator_id === null &&
      identityFingerprint(subscriberBLink.auth_user_id) === identityFingerprint(userId),
    subscriberARemainsLinkedExactlyOnce:
      subscriberALinks.rows.length === 1 &&
      subscriberALink.creator_id === null &&
      identityFingerprint(subscriberALink.auth_user_id) === SUBSCRIBER_A_LINK_FINGERPRINT,
    creatorLinksMatchPreflightBaseline:
      creatorARows.length === 1 &&
      creatorBRows.length === 1 &&
      identityFingerprint(creatorARows[0].auth_user_id) === CREATOR_A_FINGERPRINT &&
      identityFingerprint(creatorBRows[0].auth_user_id) === CREATOR_B_FINGERPRINT,
    targetRelationshipIsExact:
      relationshipRow?.id === RELATIONSHIP_B_ID &&
      relationshipRow.subscriber_id === SUBSCRIBER_B_ID &&
      relationshipRow.creator_slug === "beta-b",
  };

  return {
    status: Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: identityFingerprint(userId),
    subscriberALinkFingerprint:
      subscriberALinks.rows.length === 1 ? identityFingerprint(subscriberALink.auth_user_id) : null,
    creatorLinkFingerprints: {
      creatorA: creatorARows.length === 1 ? identityFingerprint(creatorARows[0].auth_user_id) : null,
      creatorB: creatorBRows.length === 1 ? identityFingerprint(creatorBRows[0].auth_user_id) : null,
    },
    role: "subscriber" as const,
    target: {
      subscriberId: SUBSCRIBER_B_ID,
      relationshipId: RELATIONSHIP_B_ID,
      creatorSlug: "beta-b",
    },
    checks,
  };
}