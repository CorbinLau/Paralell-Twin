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

function firstHeaderValue(request: Request, name: string) {
  return request.headers.get(name)?.split(",")[0].trim() ?? null;
}

function requestMetadata(request: Request) {
  const origin = request.headers.get("origin");
  let originHost: string | null = null;
  try {
    originHost = origin ? new URL(origin).host : null;
  } catch {
    originHost = null;
  }
  return {
    host: request.headers.get("host"),
    forwardedHost: firstHeaderValue(request, "x-forwarded-host"),
    originHost,
    requestProtocol: new URL(request.url).protocol,
    forwardedProto: firstHeaderValue(request, "x-forwarded-proto"),
  };
}

function requestHasCookie(request: Request, name: string) {
  return request.headers.get("cookie")
    ?.split(";")
    .some((cookie) => cookie.trim().startsWith(`${name}=`)) ?? false;
}

function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const forwardedHost = firstHeaderValue(request, "x-forwarded-host");
  const requestHost = forwardedHost || request.headers.get("host");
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

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });

  const { userId } = await auth();
  if (!userId) return noStore(NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 }));
  if (!isReviewOperator(userId)) return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));

  try {
    const report = await runReadOnlyPreflight(userId);
    const review = await diagnoseDevSubscriberReviewSession(userId);
    const reviewSessionActive = review.status === "REVIEW_ACTIVE";
    console.info("[dev-subscriber-review-cookie-read]", JSON.stringify({
      ...requestMetadata(request),
      cookieHeaderStatus: requestHasCookie(request, DEV_SUBSCRIBER_REVIEW_COOKIE)
        ? "COOKIE_PRESENT"
        : "COOKIE_NOT_PRESENT",
      reviewDiagnostic: review.status,
    }));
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
      sameSite: "lax" as const,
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
    const cookieOptions = {
      httpOnly: true,
      secure: secureCookie(request),
      sameSite: "lax" as const,
      path: "/",
      expires: new Date(expiresAt * 1000),
      maxAge: DEV_SUBSCRIBER_REVIEW_TTL_SECONDS,
    };
    response.cookies.set(DEV_SUBSCRIBER_REVIEW_COOKIE, token, cookieOptions);
    const setCookieHeader = response.headers.get("set-cookie");
    const setCookieHeaderPresent = Boolean(
      setCookieHeader?.includes(`${DEV_SUBSCRIBER_REVIEW_COOKIE}=`),
    );
    console.info("[dev-subscriber-review-cookie-issue]", JSON.stringify({
      ...requestMetadata(request),
      secureSelected: cookieOptions.secure,
      cookiePath: cookieOptions.path,
      sameSite: cookieOptions.sameSite,
      maxAge: cookieOptions.maxAge,
      setCookieHeaderStatus: setCookieHeaderPresent
        ? "SET_COOKIE_HEADER_PRESENT"
        : "SET_COOKIE_HEADER_MISSING",
      responseStatus: response.status,
    }));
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