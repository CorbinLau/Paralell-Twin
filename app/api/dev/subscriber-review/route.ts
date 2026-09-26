import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createDevSubscriberReviewToken, DEV_SUBSCRIBER_REVIEW_COOKIE, DEV_SUBSCRIBER_REVIEW_TTL_SECONDS, diagnoseDevSubscriberReviewSession } from "@/lib/devSubscriberReviewSession";
import { CREATOR_B_FINGERPRINT, identityFingerprint } from "@/lib/subscriberALinkPreflight";
import { readSubscriberReviewPreflight } from "@/lib/subscriberReviewPreflight";

export const dynamic = "force-dynamic";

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

function secureCookie(request: Request) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return forwardedProto === "https" || new URL(request.url).protocol === "https:";
}

function isReviewOperator(userId: string) {
  return identityFingerprint(userId) === CREATOR_B_FINGERPRINT;
}

async function runReadOnlyPreflight(userId: string) {
  const client = await getDb().connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = await readSubscriberReviewPreflight(client, userId);
    await client.query("COMMIT");
    return report;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });

  const { userId } = await auth();
  if (!userId) return noStore(NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 }));
  if (!isReviewOperator(userId)) return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));

  try {
    const report = await runReadOnlyPreflight(userId);
    const review = await diagnoseDevSubscriberReviewSession(userId);
    const reviewSessionActive = review.status === "REVIEW_ACTIVE";
    return noStore(NextResponse.json({
      ...report,
      preflightStatus: report.status,
      reviewSessionActive,
      reviewDiagnostic: review.status,
      resolvedReviewTarget: reviewSessionActive ? report.target : null,
      status: reviewSessionActive ? "ACTIVE" : report.status,
    }));
  } catch {
    console.error("Subscriber review preflight failed without changing data.");
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 500 }));
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  if (!sameOriginRequest(request)) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }

  let body: { action?: unknown; expectedFingerprint?: unknown };
  try {
    body = await request.json();
  } catch {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));
  }

  const { userId } = await auth();
  if (!userId) return noStore(NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 }));
  if (!isReviewOperator(userId)) return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  if (
    typeof body.expectedFingerprint !== "string" ||
    !/^[a-f0-9]{16}$/.test(body.expectedFingerprint) ||
    body.expectedFingerprint !== identityFingerprint(userId)
  ) {
    return noStore(NextResponse.json({ status: "IDENTITY_CHANGED" }, { status: 409 }));
  }

  if (body.action === "exit") {
    const response = noStore(NextResponse.json({ status: "EXITED" }));
    response.cookies.set(DEV_SUBSCRIBER_REVIEW_COOKIE, "", {
      httpOnly: true,
      secure: secureCookie(request),
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  }
  if (body.action !== "enter") {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));
  }

  try {
    const report = await runReadOnlyPreflight(userId);
    if (report.status !== "PASS") {
      return noStore(NextResponse.json(report, { status: 409 }));
    }
    const secret = process.env.SESSION_SECRET;
    if (!secret) {
      return noStore(NextResponse.json({ status: "CONFIGURATION_ERROR" }, { status: 503 }));
    }

    const { token, expiresAt } = createDevSubscriberReviewToken(userId, secret);
    const response = noStore(NextResponse.json({ status: "ACTIVE", target: report.target }));
    response.cookies.set(DEV_SUBSCRIBER_REVIEW_COOKIE, token, {
      httpOnly: true,
      secure: secureCookie(request),
      sameSite: "lax",
      path: "/",
      expires: new Date(expiresAt * 1000),
      maxAge: DEV_SUBSCRIBER_REVIEW_TTL_SECONDS,
    });
    console.info("[dev-subscriber-review-started]", JSON.stringify({
      operatorFingerprint: report.authenticatedIdentityFingerprint,
      subscriberLinkFingerprint: report.subscriberLinkFingerprint,
      expiresAt,
    }));
    return response;
  } catch {
    console.error("Subscriber review session could not be started; no database data was changed.");
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 500 }));
  }
}