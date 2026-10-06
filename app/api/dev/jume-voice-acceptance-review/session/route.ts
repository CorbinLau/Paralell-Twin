import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  authorizeJumeVoiceReviewEntry,
  createJumeVoiceReviewToken,
  JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT,
  JUME_VOICE_ACCEPTANCE_REVIEW_COOKIE,
  JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS,
  JUME_VOICE_ACCEPTANCE_TARGET,
  jumeVoiceAcceptanceFingerprint,
  jumeVoiceReviewCookieOptions,
  isSameOriginJumeVoiceReviewRequest,
  parseJumeVoiceReviewRequest,
  readJumeVoiceAcceptanceTarget,
} from "@/lib/jumeVoiceAcceptanceReviewSession";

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
  return isSameOriginJumeVoiceReviewRequest(origin, requestHost);
}

function secureCookie(request: Request) {
  return firstHeaderValue(request, "x-forwarded-proto") === "https" ||
    new URL(request.url).protocol === "https:";
}

function clearReviewCookie(request: Request) {
  const response = noStore(NextResponse.json({ status: "EXITED" }));
  response.cookies.set(JUME_VOICE_ACCEPTANCE_REVIEW_COOKIE, "", {
    ...jumeVoiceReviewCookieOptions(0, secureCookie(request)),
    maxAge: 0,
  });
  return response;
}

async function runReadOnlyPreflight(role: "voice_subscriber" | "voice_creator") {
  const client = await getDb().connect();
  let inTransaction = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    inTransaction = true;
    const report = await readJumeVoiceAcceptanceTarget(client, role);
    await client.query("COMMIT");
    inTransaction = false;
    return report;
  } catch (error) {
    if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return new NextResponse(null, { status: 404 });
  if (!sameOriginRequest(request)) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));
  }
  const body = parseJumeVoiceReviewRequest(rawBody);
  if (!body) return noStore(NextResponse.json({ status: "STOP" }, { status: 400 }));

  const { userId } = await auth();
  if (!userId) return noStore(NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 }));

  const operatorFingerprint = jumeVoiceAcceptanceFingerprint(userId);
  if (operatorFingerprint !== JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }
  if (body.action === "exit") return clearReviewCookie(request);

  const authorization = authorizeJumeVoiceReviewEntry({
    nodeEnv: process.env.NODE_ENV,
    enabled: process.env.JUME_DEV_ACCEPTANCE_REVIEW_ENABLED,
    authenticatedFingerprint: operatorFingerprint,
    role: body.role,
  });
  if (authorization === "DISABLED") {
    return noStore(NextResponse.json({ status: "DISABLED" }, { status: 404 }));
  }
  if (authorization !== "AUTHORIZED") {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }

  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    return noStore(NextResponse.json({ status: "CONFIGURATION_ERROR" }, { status: 503 }));
  }

  try {
    const preflight = await runReadOnlyPreflight(body.role);
    if (preflight.status !== "PASS" || !preflight.targetUserId) {
      return noStore(NextResponse.json({ status: "STOP" }, { status: 409 }));
    }

    const { token, expiresAt } = createJumeVoiceReviewToken(operatorFingerprint, body.role, secret);
    const response = noStore(NextResponse.json({
      status: "ACTIVE",
      role: body.role,
      target: {
        creatorSlug: JUME_VOICE_ACCEPTANCE_TARGET.creatorSlug,
        relationshipId: JUME_VOICE_ACCEPTANCE_TARGET.relationshipId,
      },
    }));
    response.cookies.set(
      JUME_VOICE_ACCEPTANCE_REVIEW_COOKIE,
      token,
      jumeVoiceReviewCookieOptions(expiresAt, secureCookie(request)),
    );
    console.info("[jume-voice-acceptance-review-started]", JSON.stringify({
      operatorFingerprint,
      role: body.role,
      expiresAt,
      databaseMutations: false,
    }));
    return response;
  } catch {
    console.error("JUME Voice acceptance review could not be started; no database data was changed.");
    return noStore(NextResponse.json({ status: "ERROR" }, { status: 503 }));
  }
}
