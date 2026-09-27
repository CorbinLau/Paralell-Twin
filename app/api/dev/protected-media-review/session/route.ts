import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import type { PoolClient } from "pg";
import { getDb } from "@/lib/db";
import {
  createDevSubscriberReviewToken,
  DEV_SUBSCRIBER_REVIEW_COOKIE,
  DEV_SUBSCRIBER_REVIEW_TTL_SECONDS,
  diagnoseDevSubscriberReviewSession,
} from "@/lib/devSubscriberReviewSession";
import {
  CREATOR_B_FINGERPRINT,
  identityFingerprint,
  SUBSCRIBER_B_ID,
} from "@/lib/subscriberALinkPreflight";
import {
  readDevProtectedMediaReviewSessionPreflight,
} from "@/lib/devProtectedMediaReviewSession";
import { SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT } from "@/lib/subscriberReviewPreflight";

export const dynamic = "force-dynamic";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function firstHeaderValue(request: Request, name: string) {
  return request.headers.get(name)?.split(",")[0].trim() ?? null;
}

function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const requestHost = firstHeaderValue(request, "x-forwarded-host") || request.headers.get("host");
  if (!origin || !requestHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

function secureCookie(request: Request) {
  const forwardedProto = firstHeaderValue(request, "x-forwarded-proto");
  return forwardedProto === "https" || new URL(request.url).protocol === "https:";
}

async function authorizedOperator() {
  const { userId } = await auth();
  if (!userId) {
    return {
      userId: null,
      response: noStore(NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 })),
    };
  }
  if (identityFingerprint(userId) !== CREATOR_B_FINGERPRINT) {
    return {
      userId: null,
      response: noStore(NextResponse.json({ status: "STOP" }, { status: 403 })),
    };
  }
  return { userId, response: null };
}

async function runReadOnlyPreflight(client: PoolClient, userId: string) {
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = await readDevProtectedMediaReviewSessionPreflight(client, userId);
    await client.query("COMMIT");
    return report;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  }
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  const operator = await authorizedOperator();
  if (operator.response) return operator.response;

  const client = await getDb().connect();
  try {
    const preflight = await runReadOnlyPreflight(client, operator.userId!);
    if (preflight.status !== "PASS") {
      return noStore(NextResponse.json({ ...preflight, reviewSessionActive: false }, { status: 409 }));
    }
    const review = await diagnoseDevSubscriberReviewSession(operator.userId!);
    const reviewSessionActive =
      review.status === "REVIEW_ACTIVE" &&
      review.subscriberUserId !== null &&
      identityFingerprint(review.subscriberUserId) === SUBSCRIBER_B_REVIEW_LINK_FINGERPRINT;
    return noStore(NextResponse.json({
      ...preflight,
      status: reviewSessionActive ? "ACTIVE" : preflight.status,
      reviewSessionActive,
      reviewDiagnostic: review.status,
      resolvedReviewTarget: reviewSessionActive
        ? { subscriberId: SUBSCRIBER_B_ID, creatorSlug: preflight.target.creatorSlug }
        : null,
    }));
  } catch {
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 503 }));
  } finally {
    client.release();
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  if (!sameOriginRequest(request)) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }

  let body: { expectedFingerprint?: unknown };
  try {
    body = await request.json();
  } catch {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));
  }

  const operator = await authorizedOperator();
  if (operator.response) return operator.response;
  if (
    typeof body.expectedFingerprint !== "string" ||
    !/^[a-f0-9]{16}$/.test(body.expectedFingerprint) ||
    body.expectedFingerprint !== identityFingerprint(operator.userId!)
  ) {
    return noStore(NextResponse.json({ status: "IDENTITY_CHANGED" }, { status: 409 }));
  }

  const client = await getDb().connect();
  try {
    const preflight = await runReadOnlyPreflight(client, operator.userId!);
    if (preflight.status !== "PASS") {
      return noStore(NextResponse.json(preflight, { status: 409 }));
    }
    const secret = process.env.SESSION_SECRET;
    if (!secret) {
      return noStore(NextResponse.json({ status: "CONFIGURATION_ERROR" }, { status: 503 }));
    }

    const { token, expiresAt } = createDevSubscriberReviewToken(operator.userId!, secret);
    const response = noStore(NextResponse.json({
      status: "SESSION_ISSUED",
      target: preflight.target,
    }));
    response.cookies.set(DEV_SUBSCRIBER_REVIEW_COOKIE, token, {
      httpOnly: true,
      secure: secureCookie(request),
      sameSite: "lax",
      path: "/",
      expires: new Date(expiresAt * 1000),
      maxAge: DEV_SUBSCRIBER_REVIEW_TTL_SECONDS,
    });
    console.info("[dev-protected-media-review-session-started]", JSON.stringify({
      operatorFingerprint: preflight.authenticatedIdentityFingerprint,
      subscriberLinkFingerprint: preflight.subscriberLinkFingerprint,
      creatorSlug: preflight.target.creatorSlug,
      expiresAt,
      databaseMutations: false,
    }));
    return response;
  } catch {
    console.error("Protected Media review session could not be started; no database data was changed.");
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 503 }));
  } finally {
    client.release();
  }
}