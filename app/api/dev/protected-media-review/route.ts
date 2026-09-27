import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { getDb } from "@/lib/db";
import {
  CREATOR_B_FINGERPRINT,
  CREATOR_B_ID,
  identityFingerprint,
  SUBSCRIBER_B_ID,
} from "@/lib/subscriberALinkPreflight";
import { SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT } from "@/lib/subscriberReviewPreflight";
import {
  classifyDevProtectedMediaReviewState,
  DEV_PROTECTED_MEDIA_REVIEW,
  type DevProtectedMediaReviewState,
} from "@/lib/devProtectedMediaReviewFixture";

export const dynamic = "force-dynamic";

type TargetRow = {
  creator_publication_status: string;
  monthly_price_cents: number;
  currency: string;
  treat_active: boolean;
  relationship_id: string;
  publication_state: string;
  visibility: string;
  twin_permission: string;
  media_id: string;
};

type SubscriptionRow = {
  id: string;
  creator_id: string;
  subscriber_id: string;
  relationship_id: string | null;
  status: string;
  monthly_price_cents: number;
  currency: string;
};

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const requestHost = forwardedHost || request.headers.get("host");
  if (!origin || !requestHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

async function readFixtureState(client: PoolClient, operatorUserId: string, lockRows = false) {
  const operatorLink = await client.query<{ creator_id: string | null; subscriber_id: string | null }>(
    `SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1 ${lockRows ? "FOR SHARE" : ""}`,
    [operatorUserId],
  );
  const subscriberLink = await client.query<{ auth_user_id: string; creator_id: string | null }>(
    `SELECT auth_user_id, creator_id FROM account_links WHERE subscriber_id = $1 ${lockRows ? "FOR SHARE" : ""}`,
    [SUBSCRIBER_B_ID],
  );
  const targetResult = await client.query<TargetRow>(
    `SELECT cp.publication_status AS creator_publication_status,
            t.monthly_price_cents, t.currency, t.active AS treat_active,
            r.id AS relationship_id,
            ci.publication_state, ci.visibility, ci.twin_permission,
            pm.id AS media_id
     FROM creators c
     JOIN creator_profiles cp ON cp.creator_id = c.id
     JOIN creator_treats t ON t.creator_id = c.id
     JOIN relationships r
       ON r.id = $3 AND r.creator_id = c.id AND r.subscriber_id = $4
     JOIN creator_content_items ci
       ON ci.id = $5 AND ci.creator_id = c.id
     JOIN creator_protected_media pm
       ON pm.id = $6 AND pm.content_item_id = ci.id AND pm.creator_id = c.id
     WHERE c.id = $1 AND c.slug = $2
     ${lockRows ? "FOR UPDATE OF c, cp, t, r, ci, pm" : ""}`,
    [
      DEV_PROTECTED_MEDIA_REVIEW.creatorId,
      DEV_PROTECTED_MEDIA_REVIEW.creatorSlug,
      DEV_PROTECTED_MEDIA_REVIEW.relationshipId,
      DEV_PROTECTED_MEDIA_REVIEW.subscriberId,
      DEV_PROTECTED_MEDIA_REVIEW.contentItemId,
      DEV_PROTECTED_MEDIA_REVIEW.mediaId,
    ],
  );
  const subscriptionResult = await client.query<SubscriptionRow>(
    `SELECT id, creator_id, subscriber_id, relationship_id, status, monthly_price_cents, currency
     FROM relationship_subscriptions
     WHERE creator_id = $1 AND subscriber_id = $2
     ${lockRows ? "FOR UPDATE" : ""}`,
    [DEV_PROTECTED_MEDIA_REVIEW.creatorId, DEV_PROTECTED_MEDIA_REVIEW.subscriberId],
  );

  const target = targetResult.rows[0] ?? null;
  const subscription = subscriptionResult.rows[0] ?? null;
  const linkedSubscriber = subscriberLink.rows[0];
  const checks = {
    operatorIsBetaBCreator:
      identityFingerprint(operatorUserId) === CREATOR_B_FINGERPRINT &&
      operatorLink.rows.length === 1 &&
      operatorLink.rows[0]?.creator_id === CREATOR_B_ID &&
      operatorLink.rows[0]?.subscriber_id === null,
    subscriberBIsTheExistingLinkedIdentity:
      subscriberLink.rows.length === 1 &&
      linkedSubscriber?.creator_id === null &&
      identityFingerprint(linkedSubscriber.auth_user_id) === SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT,
    exactRelationshipExists:
      target?.relationship_id === DEV_PROTECTED_MEDIA_REVIEW.relationshipId,
    exactProtectedMediaExists:
      target?.media_id === DEV_PROTECTED_MEDIA_REVIEW.mediaId,
    subscriberOnlyHumanOnlyMedia:
      target?.visibility === "SUBSCRIBER" && target?.twin_permission === "HUMAN_ONLY",
    creatorTreatIsAvailable: target?.treat_active === true,
  };
  const baseChecksPass = Object.values(checks).every(Boolean);
  const state: DevProtectedMediaReviewState = baseChecksPass && target
    ? classifyDevProtectedMediaReviewState({
      creatorPublicationStatus: target.creator_publication_status,
      contentPublicationState: target.publication_state,
      subscription: subscription
        ? {
          id: subscription.id,
          creatorId: subscription.creator_id,
          subscriberId: subscription.subscriber_id,
          relationshipId: subscription.relationship_id,
          status: subscription.status,
        }
        : null,
    })
    : "STOP";

  return {
    state,
    checks,
    target,
    subscription,
    priorState: state === "STOP" ? null : {
      subscription: "No relationship_subscriptions row existed before activation",
      creatorPublicationStatus: "DRAFT",
      contentPublicationState: "DRAFT",
    },
  };
}

async function authorizedOperator() {
  const { userId } = await auth();
  if (!userId) return { userId: null, response: noStore(NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 })) };
  if (identityFingerprint(userId) !== CREATOR_B_FINGERPRINT) {
    return { userId: null, response: noStore(NextResponse.json({ status: "STOP" }, { status: 403 })) };
  }
  return { userId, response: null };
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  const operator = await authorizedOperator();
  if (operator.response) return operator.response;

  const client = await getDb().connect();
  try {
    const report = await readFixtureState(client, operator.userId!);
    return noStore(NextResponse.json({
      ...report,
      status: report.state,
      manualReviewOnly: true,
      authenticatedIdentityFingerprint: CREATOR_B_FINGERPRINT,
    }));
  } catch {
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 503 }));
  } finally {
    client.release();
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  if (!sameOriginRequest(request)) return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));

  let body: { action?: unknown; expectedFingerprint?: unknown };
  try {
    body = await request.json();
  } catch {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));
  }
  if (
    !["activate", "deactivate", "restore"].includes(String(body.action)) ||
    typeof body.expectedFingerprint !== "string" ||
    !/^[a-f0-9]{16}$/.test(body.expectedFingerprint)
  ) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));
  }

  const operator = await authorizedOperator();
  if (operator.response) return operator.response;
  if (body.expectedFingerprint !== identityFingerprint(operator.userId!)) {
    return noStore(NextResponse.json({ status: "IDENTITY_CHANGED" }, { status: 409 }));
  }

  const client = await getDb().connect();
  let inTransaction = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    inTransaction = true;
    const report = await readFixtureState(client, operator.userId!, true);
    if (report.state === "STOP" || !report.target) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return noStore(NextResponse.json({ ...report, status: "STOP" }, { status: 409 }));
    }

    const action = body.action as "activate" | "deactivate" | "restore";
    const actionAllowed =
      (action === "activate" && ["READY", "ACTIVE", "INACTIVE"].includes(report.state)) ||
      (action === "deactivate" && ["ACTIVE", "INACTIVE"].includes(report.state)) ||
      (action === "restore" && ["READY", "ACTIVE", "INACTIVE"].includes(report.state));
    if (!actionAllowed) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return noStore(NextResponse.json({ ...report, status: "STOP" }, { status: 409 }));
    }

    if (action === "activate" && report.state === "READY") {
      console.info("[dev-protected-media-review-prior-state]", JSON.stringify({
        operatorFingerprint: CREATOR_B_FINGERPRINT,
        subscription: null,
        creatorPublicationStatus: report.target.creator_publication_status,
        contentPublicationState: report.target.publication_state,
      }));
      await client.query(
        `INSERT INTO relationship_subscriptions
          (id, creator_id, subscriber_id, relationship_id, status, monthly_price_cents, currency)
         VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6)`,
        [
          DEV_PROTECTED_MEDIA_REVIEW.subscriptionId,
          DEV_PROTECTED_MEDIA_REVIEW.creatorId,
          DEV_PROTECTED_MEDIA_REVIEW.subscriberId,
          DEV_PROTECTED_MEDIA_REVIEW.relationshipId,
          report.target.monthly_price_cents,
          report.target.currency,
        ],
      );
      const profileUpdate = await client.query(
        "UPDATE creator_profiles SET publication_status = 'PUBLISHED' WHERE creator_id = $1 AND publication_status = 'DRAFT'",
        [DEV_PROTECTED_MEDIA_REVIEW.creatorId],
      );
      const contentUpdate = await client.query(
        `UPDATE creator_content_items
         SET publication_state = 'PUBLISHED'
         WHERE id = $1 AND creator_id = $2 AND publication_state = 'DRAFT'
           AND visibility = 'SUBSCRIBER' AND twin_permission = 'HUMAN_ONLY'`,
        [DEV_PROTECTED_MEDIA_REVIEW.contentItemId, DEV_PROTECTED_MEDIA_REVIEW.creatorId],
      );
      if (profileUpdate.rowCount !== 1 || contentUpdate.rowCount !== 1) {
        throw new Error("Protected media review fixture preconditions changed.");
      }
    } else if (action === "activate" && report.state === "INACTIVE") {
      await client.query(
        `UPDATE relationship_subscriptions
         SET status = 'ACTIVE', ended_at = NULL, updated_at = now()
         WHERE id = $1 AND creator_id = $2 AND subscriber_id = $3 AND status = 'ENDED'`,
        [
          DEV_PROTECTED_MEDIA_REVIEW.subscriptionId,
          DEV_PROTECTED_MEDIA_REVIEW.creatorId,
          DEV_PROTECTED_MEDIA_REVIEW.subscriberId,
        ],
      );
    } else if (action === "deactivate" && report.state === "ACTIVE") {
      await client.query(
        `UPDATE relationship_subscriptions
         SET status = 'ENDED', ended_at = now(), updated_at = now()
         WHERE id = $1 AND creator_id = $2 AND subscriber_id = $3 AND status = 'ACTIVE'`,
        [
          DEV_PROTECTED_MEDIA_REVIEW.subscriptionId,
          DEV_PROTECTED_MEDIA_REVIEW.creatorId,
          DEV_PROTECTED_MEDIA_REVIEW.subscriberId,
        ],
      );
    } else if (action === "restore" && (report.state === "ACTIVE" || report.state === "INACTIVE")) {
      const deletion = await client.query(
        `DELETE FROM relationship_subscriptions
         WHERE id = $1 AND creator_id = $2 AND subscriber_id = $3`,
        [
          DEV_PROTECTED_MEDIA_REVIEW.subscriptionId,
          DEV_PROTECTED_MEDIA_REVIEW.creatorId,
          DEV_PROTECTED_MEDIA_REVIEW.subscriberId,
        ],
      );
      if (deletion.rowCount !== 1) throw new Error("Temporary entitlement row was not found.");
      const profileRestore = await client.query(
        "UPDATE creator_profiles SET publication_status = 'DRAFT' WHERE creator_id = $1 AND publication_status = 'PUBLISHED'",
        [DEV_PROTECTED_MEDIA_REVIEW.creatorId],
      );
      const contentRestore = await client.query(
        `UPDATE creator_content_items
         SET publication_state = 'DRAFT'
         WHERE id = $1 AND creator_id = $2 AND publication_state = 'PUBLISHED'
           AND visibility = 'SUBSCRIBER' AND twin_permission = 'HUMAN_ONLY'`,
        [DEV_PROTECTED_MEDIA_REVIEW.contentItemId, DEV_PROTECTED_MEDIA_REVIEW.creatorId],
      );
      if (profileRestore.rowCount !== 1 || contentRestore.rowCount !== 1) {
        throw new Error("Protected media review fixture could not restore its prior publication state.");
      }
    }

    await client.query("COMMIT");
    inTransaction = false;
    console.info("[dev-protected-media-review-action]", JSON.stringify({
      action,
      operatorFingerprint: CREATOR_B_FINGERPRINT,
      manualReviewOnly: true,
    }));
    return noStore(NextResponse.json({
      status: action === "restore"
        ? "READY"
        : action === "deactivate"
          ? "INACTIVE"
          : "ACTIVE",
      manualReviewOnly: true,
      priorState: report.priorState,
    }));
  } catch {
    if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
    console.error("Development protected-media review action stopped; transaction rolled back.");
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 503 }));
  } finally {
    client.release();
  }
}