import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getDb } from "./db";
import { InvalidDevSubscriberReviewSessionError, resolveDevSubscriberReviewUserId } from "./devSubscriberReviewSession";
import type { RelationshipStage } from "./relationshipBrain";

type ActorDatabase = {
  query: <T = unknown>(text: string, values?: unknown[]) => Promise<{ rows: T[] }>;
};

export class AccessError extends Error {
  constructor(public readonly status: 401 | 403 | 404, message: string) {
    super(message);
  }
}

export function accessErrorResponse(error: unknown): NextResponse | null {
  return error instanceof AccessError
    ? NextResponse.json({ error: error.message }, { status: error.status })
    : null;
}

export async function currentUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) throw new AccessError(401, "Sign in to continue.");
  try {
    return await resolveDevSubscriberReviewUserId(userId) ?? userId;
  } catch (error) {
    if (error instanceof InvalidDevSubscriberReviewSessionError) {
      throw new AccessError(403, "The development Subscriber review session is no longer valid. Exit it from Account access and start again.");
    }
    throw error;
  }
}

export async function optionalCurrentUserId(): Promise<string | null> {
  const { userId } = await auth();
  if (!userId) return null;
  try {
    return await resolveDevSubscriberReviewUserId(userId) ?? userId;
  } catch (error) {
    if (error instanceof InvalidDevSubscriberReviewSessionError) {
      throw new AccessError(403, "The development Subscriber review session is no longer valid. Exit it from Account access and start again.");
    }
    throw error;
  }
}

/**
 * Resolve a creator from an already-authenticated Clerk id.
 *
 * Keeping this separate from currentUserId makes authorization boundaries
 * deterministic to test, while requireCreator remains the production auth()
 * wrapper used by routes.
 */
export async function requireCreatorForUser(
  userId: string,
  db: ActorDatabase = getDb(),
): Promise<{ creatorId: string }> {
  const result = await db.query<{ creator_id: string }>(
    `SELECT c.id AS creator_id FROM account_links a
     JOIN creators c ON c.id = a.creator_id
     WHERE a.auth_user_id = $1`,
    [userId],
  );
  if (!result.rows[0]) throw new AccessError(403, "Creator access is not linked to this account.");
  return { creatorId: result.rows[0].creator_id };
}

export async function requireCreator(): Promise<{ creatorId: string }> {
  return requireCreatorForUser(await currentUserId());
}

export async function subscriberForUser(
  userId: string,
  db: ActorDatabase = getDb(),
): Promise<{ subscriberId: string; developmentPreview: boolean } | null> {
  const result = await db.query<{ subscriber_id: string }>(
    `SELECT subscriber_id FROM account_links WHERE auth_user_id = $1 AND subscriber_id IS NOT NULL`,
    [userId],
  );
  if (result.rows[0]) return { subscriberId: result.rows[0].subscriber_id, developmentPreview: false };
  if (process.env.NODE_ENV !== "development") return null;
  const digest = createHash("sha256").update(userId).digest("hex").slice(0, 24);
  return { subscriberId: `platform-dev-subscriber-${digest}`, developmentPreview: true };
}

export async function requireSubscriberForUser(
  userId: string,
  db: ActorDatabase = getDb(),
): Promise<{ subscriberId: string }> {
  const resolved = await subscriberForUser(userId, db);
  if (!resolved) throw new AccessError(403, "Subscriber access is not linked to this account.");
  return { subscriberId: resolved.subscriberId };
}

export type AuthorizedRelationship = {
  id: string;
  creatorId: string;
  subscriberId: string;
  creatorName: string;
  subscriberName: string;
  stage: RelationshipStage;
  slug: string;
};

export async function requireSubscriberRelationshipForUser(
  userId: string,
  slug: string,
  db: ActorDatabase = getDb(),
): Promise<AuthorizedRelationship> {
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) throw new AccessError(404, "Conversation not found.");
  const result = await db.query<{
    id: string; creator_id: string; subscriber_id: string; creator_name: string;
    subscriber_name: string; stage: RelationshipStage; slug: string;
  }>(
    `SELECT r.id, r.creator_id, r.subscriber_id, c.display_name AS creator_name,
            s.display_name AS subscriber_name, r.stage, c.slug
     FROM account_links a
     JOIN relationships r ON r.subscriber_id = a.subscriber_id
     JOIN creators c ON c.id = r.creator_id
     JOIN subscribers s ON s.id = r.subscriber_id
     WHERE a.auth_user_id = $1 AND c.slug = $2`,
    [userId, slug],
  );
  const row = result.rows[0];
  if (!row) throw new AccessError(404, "Conversation not found.");
  return {
    id: row.id, creatorId: row.creator_id, subscriberId: row.subscriber_id,
    creatorName: row.creator_name, subscriberName: row.subscriber_name,
    stage: row.stage, slug: row.slug,
  };
}

export async function requireSubscriberRelationship(slug: string): Promise<AuthorizedRelationship> {
  return requireSubscriberRelationshipForUser(await currentUserId(), slug);
}

/**
 * Development-only Creator-owned Subscriber preview for the isolated beta-b
 * fixture. This never treats the Creator as the Subscriber and never mutates
 * account_links; the linked Creator may only preview their own fixture row.
 */
export async function requireCreatorPreviewRelationshipForUser(
  userId: string,
  slug: string,
  db: ActorDatabase = getDb(),
): Promise<AuthorizedRelationship> {
  if (process.env.NODE_ENV !== "development" || slug !== "beta-b") {
    throw new AccessError(404, "Conversation not found.");
  }

  const { creatorId } = await requireCreatorForUser(userId, db);
  const result = await db.query<{
    id: string; creator_id: string; subscriber_id: string; creator_name: string;
    subscriber_name: string; stage: RelationshipStage; slug: string;
  }>(
    `SELECT r.id, r.creator_id, r.subscriber_id, c.display_name AS creator_name,
            s.display_name AS subscriber_name, r.stage, c.slug
     FROM relationships r
     JOIN creators c ON c.id = r.creator_id
     JOIN subscribers s ON s.id = r.subscriber_id
     WHERE r.creator_id = $1 AND c.slug = $2
       AND (SELECT count(*) FROM relationships owned WHERE owned.creator_id = c.id) = 1`,
    [creatorId, slug],
  );
  const row = result.rows[0];
  if (!row) throw new AccessError(404, "Conversation not found.");
  return {
    id: row.id, creatorId: row.creator_id, subscriberId: row.subscriber_id,
    creatorName: row.creator_name, subscriberName: row.subscriber_name,
    stage: row.stage, slug: row.slug,
  };
}

export async function requireCreatorPreviewRelationship(slug: string): Promise<AuthorizedRelationship> {
  return requireCreatorPreviewRelationshipForUser(await currentUserId(), slug);
}