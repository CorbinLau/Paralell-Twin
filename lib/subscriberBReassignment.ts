import type { PoolClient } from "pg";
import {
  CREATOR_A_FINGERPRINT, CREATOR_A_ID, CREATOR_B_FINGERPRINT, CREATOR_B_ID,
  RELATIONSHIP_A_ID, SUBSCRIBER_A_ID, SUBSCRIBER_B_ID, identityFingerprint,
} from "./subscriberALinkPreflight";
import { RELATIONSHIP_B_ID, SUBSCRIBER_A_LINK_FINGERPRINT } from "./subscriberBLinkPreflight";
import { ReassignmentOperationError, type ReassignmentStage } from "./subscriberBReassignmentTransaction";

export const SUBSCRIBER_B_REASSIGNMENT_TARGET = "7680fd4990b10c0a";
const SOURCE_FINGERPRINT = "38177b32f7f2a9d3";
const SOURCE_CREATED_AT = "2026-09-24T14:02:40.783Z";
const MIRA_RELATIONSHIP_ID = "df5e29ee-98df-4e2d-82a0-f3c2da400e73";

type Link = {
  auth_user_id: string;
  creator_id: string | null;
  subscriber_id: string | null;
  fingerprint: string;
  created_at: Date | string;
  created_at_exact: string;
};
type Relationship = { id: string; creator_id: string; subscriber_id: string; slug: string };
export type SubscriberBReassignmentState = {
  links: Link[];
  targetLinks: Link[];
  relationships: Relationship[];
};

async function readState(client: PoolClient, userId: string): Promise<SubscriberBReassignmentState> {
  const projection = `auth_user_id, creator_id, subscriber_id, created_at, created_at::text AS created_at_exact,
    substring(encode(sha256(convert_to(auth_user_id, 'UTF8')), 'hex') FROM 1 FOR 16) AS fingerprint`;
  const links = await client.query<Link>(
    `SELECT ${projection} FROM account_links
     WHERE creator_id = ANY($1::text[]) OR subscriber_id = ANY($2::text[])
     ORDER BY auth_user_id`,
    [[CREATOR_A_ID, CREATOR_B_ID], [SUBSCRIBER_A_ID, SUBSCRIBER_B_ID]],
  );
  const targetLinks = await client.query<Link>(
    `SELECT ${projection} FROM account_links WHERE auth_user_id = $1`, [userId],
  );
  const relationships = await client.query<Relationship>(
    `SELECT r.id, r.creator_id, r.subscriber_id, c.slug
     FROM relationships r JOIN creators c ON c.id = r.creator_id
     WHERE r.id = ANY($1::text[]) OR r.subscriber_id = $2 ORDER BY r.id`,
    [[RELATIONSHIP_A_ID, RELATIONSHIP_B_ID], SUBSCRIBER_B_ID],
  );
  return { links: links.rows, targetLinks: targetLinks.rows, relationships: relationships.rows };
}

/** Pure checks; fingerprints are derived by the server, never accepted as an identity. */
export function evaluateSubscriberBReassignment(state: SubscriberBReassignmentState, fingerprint: string) {
  const subscriberB = state.links.filter((link) => link.subscriber_id === SUBSCRIBER_B_ID);
  const exactLink = (column: "creator_id" | "subscriber_id", id: string, expected: string) => {
    const rows = state.links.filter((link) => link[column] === id);
    const otherColumn = column === "creator_id" ? "subscriber_id" : "creator_id";
    return rows.length === 1 && rows[0][otherColumn] === null && rows[0].fingerprint === expected;
  };
  const exactRelationship = (id: string, creator: string, subscriber: string, slug: string) => {
    const rows = state.relationships.filter((row) => row.id === id);
    return rows.length === 1 && rows[0].creator_id === creator &&
      rows[0].subscriber_id === subscriber && rows[0].slug === slug;
  };
  const sourceDate = subscriberB[0]?.created_at;
  const common = {
    authenticatedIdentityMatchesApprovedTarget: fingerprint === SUBSCRIBER_B_REASSIGNMENT_TARGET,
    subscriberARemainsLinkedExactlyOnce: exactLink("subscriber_id", SUBSCRIBER_A_ID, SUBSCRIBER_A_LINK_FINGERPRINT),
    creatorARemainsUnchanged: exactLink("creator_id", CREATOR_A_ID, CREATOR_A_FINGERPRINT),
    creatorBRemainsUnchanged: exactLink("creator_id", CREATOR_B_ID, CREATOR_B_FINGERPRINT),
    subscriberBOriginalLinkTimestampIsPreserved:
      !!sourceDate && new Date(sourceDate).toISOString() === SOURCE_CREATED_AT,
    relationshipARemainsExact: exactRelationship(RELATIONSHIP_A_ID, CREATOR_A_ID, SUBSCRIBER_A_ID, "beta-a"),
    relationshipBRemainsExact: exactRelationship(RELATIONSHIP_B_ID, CREATOR_B_ID, SUBSCRIBER_B_ID, "beta-b"),
    subscriberBExistingRelationshipsMatchBaseline:
      state.relationships.filter((row) => row.subscriber_id === SUBSCRIBER_B_ID).length === 2 &&
      exactRelationship(MIRA_RELATIONSHIP_ID, "platform-review-creator-a", SUBSCRIBER_B_ID, "sample-mira"),
  };
  const targetIsLinked = state.targetLinks.length === 1 &&
    state.targetLinks[0].creator_id === null &&
    state.targetLinks[0].subscriber_id === SUBSCRIBER_B_ID &&
    exactLink("subscriber_id", SUBSCRIBER_B_ID, fingerprint);
  const linked = targetIsLinked && Object.values(common).every(Boolean);
  const checks = linked ? { ...common, authenticatedIdentityIsSubscriberB: true } : {
    ...common,
    authenticatedIdentityHasNoAccountLink: state.targetLinks.length === 0,
    subscriberBHasExactAuditedSourceLink: exactLink("subscriber_id", SUBSCRIBER_B_ID, SOURCE_FINGERPRINT),
  };
  return {
    status: linked ? "LINKED" as const : Object.values(checks).every(Boolean) ? "PASS" as const : "STOP" as const,
    authenticatedIdentityFingerprint: fingerprint,
    subscriberLinkFingerprint: subscriberB.length === 1 ? subscriberB[0].fingerprint : null,
    target: { subscriberId: SUBSCRIBER_B_ID, relationshipId: RELATIONSHIP_B_ID, creatorSlug: "beta-b" },
    role: linked ? "subscriber" as const : null,
    checks,
    linkReassigned: false,
  };
}

export async function readSubscriberBReassignmentPreflight(client: PoolClient, userId: string) {
  return evaluateSubscriberBReassignment(await readState(client, userId), identityFingerprint(userId));
}

/** Internal single-row update, called only after the authenticated Development preflight. */
export async function updateSubscriberBAccountLink(client: PoolClient, source: Link, userId: string) {
  if (source.creator_id !== null || !source.subscriber_id || !source.created_at_exact) {
    throw new ReassignmentOperationError("UPDATE_ROW_MISMATCH");
  }
  const updated = await client.query<Link>(
    `UPDATE account_links SET auth_user_id = $1
     WHERE auth_user_id = $2 AND subscriber_id = $3 AND creator_id IS NULL AND created_at = $4::timestamptz
     RETURNING auth_user_id, creator_id, subscriber_id, created_at, created_at::text AS created_at_exact`,
    [userId, source.auth_user_id, source.subscriber_id, source.created_at_exact],
  );
  if (updated.rows.length !== 1 || updated.rows[0].auth_user_id !== userId ||
      updated.rows[0].subscriber_id !== source.subscriber_id || updated.rows[0].creator_id !== null ||
      updated.rows[0].created_at_exact !== source.created_at_exact) {
    throw new ReassignmentOperationError("UPDATE_ROW_MISMATCH");
  }
}

export function assertReassignmentSnapshotsPreserved(
  before: SubscriberBReassignmentState, after: SubscriberBReassignmentState, subscriberId: string,
) {
  const preservedLinks = (state: SubscriberBReassignmentState) =>
    state.links.filter((link) => link.subscriber_id !== subscriberId);
  if (JSON.stringify(preservedLinks(before)) !== JSON.stringify(preservedLinks(after)) ||
      JSON.stringify(before.relationships) !== JSON.stringify(after.relationships)) {
    throw new ReassignmentOperationError("VERIFICATION_FAILED");
  }
}

/** Must run inside the route's locked SERIALIZABLE transaction. Throws to roll back on any drift. */
export async function reassignSubscriberBLink(
  client: PoolClient, userId: string, setStage: (stage: ReassignmentStage) => void = () => {},
) {
  if (process.env.NODE_ENV !== "development") throw new Error("Development only.");
  setStage("READ_BASELINE");
  const before = await readState(client, userId);
  const preflight = evaluateSubscriberBReassignment(before, identityFingerprint(userId));
  if (preflight.status !== "PASS") return preflight;

  const source = before.links.find((link) => link.subscriber_id === SUBSCRIBER_B_ID)!;
  setStage("UPDATE_ACCOUNT_LINK");
  await updateSubscriberBAccountLink(client, source, userId);
  setStage("VERIFY_UPDATE");
  const after = await readState(client, userId);
  const verification = evaluateSubscriberBReassignment(after, identityFingerprint(userId));
  if (verification.status !== "LINKED") throw new ReassignmentOperationError("VERIFICATION_FAILED");
  assertReassignmentSnapshotsPreserved(before, after, SUBSCRIBER_B_ID);
  return { ...verification, status: "REASSIGNED" as const, linkReassigned: true };
}