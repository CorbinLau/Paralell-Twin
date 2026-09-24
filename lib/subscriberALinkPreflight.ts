import { createHash } from "node:crypto";
import type { PoolClient } from "pg";

export const SUBSCRIBER_A_ID = "beta-fixture-subscriber-a";
export const SUBSCRIBER_B_ID = "beta-fixture-subscriber-b";
export const RELATIONSHIP_A_ID = "beta-fixture-relationship-a";
export const CREATOR_A_ID = "beta-fixture-creator-a";
export const CREATOR_B_ID = "beta-fixture-creator-b";
export const CREATOR_A_FINGERPRINT = "8b5140631824660a";
export const CREATOR_B_FINGERPRINT = "547db132f1950e29";

export function identityFingerprint(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 16);
}

export async function readSubscriberAPreflight(client: PoolClient, userId: string) {
  const currentAccountLinks = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM account_links WHERE auth_user_id = $1",
    [userId],
  );
  const subscriberALinks = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM account_links WHERE subscriber_id = $1",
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
  const relationship = await client.query<{ id: string; subscriber_id: string; creator_slug: string }>(
    `SELECT r.id, r.subscriber_id, c.slug AS creator_slug
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     WHERE r.id = $1`,
    [RELATIONSHIP_A_ID],
  );

  const creatorARows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_A_ID);
  const creatorBRows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_B_ID);
  const relationshipRow = relationship.rows[0];
  const checks = {
    authenticatedIdentityHasNoAccountLink: currentAccountLinks.rows[0].count === 0,
    subscriberAHasNoAccountLink: subscriberALinks.rows[0].count === 0,
    subscriberBRemainsUnlinked: subscriberBLinks.rows[0].count === 0,
    creatorLinksMatchPreflightBaseline:
      creatorARows.length === 1 &&
      creatorBRows.length === 1 &&
      identityFingerprint(creatorARows[0].auth_user_id) === CREATOR_A_FINGERPRINT &&
      identityFingerprint(creatorBRows[0].auth_user_id) === CREATOR_B_FINGERPRINT,
    targetRelationshipIsExact:
      relationshipRow?.id === RELATIONSHIP_A_ID &&
      relationshipRow.subscriber_id === SUBSCRIBER_A_ID &&
      relationshipRow.creator_slug === "beta-a",
  };

  return {
    status: Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: identityFingerprint(userId),
    target: {
      subscriberId: SUBSCRIBER_A_ID,
      relationshipId: RELATIONSHIP_A_ID,
      creatorSlug: "beta-a",
    },
    creatorLinkFingerprints: {
      creatorA: creatorARows.length === 1 ? identityFingerprint(creatorARows[0].auth_user_id) : null,
      creatorB: creatorBRows.length === 1 ? identityFingerprint(creatorBRows[0].auth_user_id) : null,
    },
    checks,
    linkCreated: false,
  };
}

export async function verifySubscriberALink(
  client: PoolClient,
  userId: string,
) {
  const identityLinks = await client.query<{ creator_id: string | null; subscriber_id: string | null }>(
    "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
    [userId],
  );
  const subscriberALinks = await client.query<{ count: number }>(
    "SELECT count(*)::int AS count FROM account_links WHERE subscriber_id = $1",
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
  const relationship = await client.query<{ id: string; subscriber_id: string; creator_slug: string }>(
    `SELECT r.id, r.subscriber_id, c.slug AS creator_slug
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     WHERE r.id = $1`,
    [RELATIONSHIP_A_ID],
  );

  const creatorARows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_A_ID);
  const creatorBRows = creatorLinks.rows.filter((row) => row.creator_id === CREATOR_B_ID);
  const relationshipRow = relationship.rows[0];
  const checks = {
    identityHasExactlyOneSubscriberALink:
      identityLinks.rows.length === 1 &&
      identityLinks.rows[0].creator_id === null &&
      identityLinks.rows[0].subscriber_id === SUBSCRIBER_A_ID,
    subscriberAHasExactlyOneLink: subscriberALinks.rows[0].count === 1,
    subscriberBRemainsUnlinked: subscriberBLinks.rows[0].count === 0,
    creatorLinksMatchPreflightBaseline:
      creatorARows.length === 1 &&
      creatorBRows.length === 1 &&
      identityFingerprint(creatorARows[0].auth_user_id) === CREATOR_A_FINGERPRINT &&
      identityFingerprint(creatorBRows[0].auth_user_id) === CREATOR_B_FINGERPRINT,
    targetRelationshipIsExact:
      relationshipRow?.id === RELATIONSHIP_A_ID &&
      relationshipRow.subscriber_id === SUBSCRIBER_A_ID &&
      relationshipRow.creator_slug === "beta-a",
  };

  return {
    status: Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: identityFingerprint(userId),
    role: "subscriber" as const,
    target: {
      subscriberId: SUBSCRIBER_A_ID,
      relationshipId: RELATIONSHIP_A_ID,
      creatorSlug: "beta-a",
    },
    creatorLinkFingerprints: {
      creatorA: creatorARows.length === 1 ? identityFingerprint(creatorARows[0].auth_user_id) : null,
      creatorB: creatorBRows.length === 1 ? identityFingerprint(creatorBRows[0].auth_user_id) : null,
    },
    checks,
  };
}