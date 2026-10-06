import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import {
  CREATOR_B_FINGERPRINT,
  CREATOR_B_ID,
  identityFingerprint,
  SUBSCRIBER_B_ID,
} from "@/lib/subscriberALinkPreflight";
import { resolveJumeVoiceAcceptanceActor } from "./jumeVoiceAcceptanceReviewSession";

export const DEV_SUBSCRIBER_REVIEW_COOKIE = "dev-subscriber-review";
export const DEV_SUBSCRIBER_REVIEW_TTL_SECONDS = 4 * 60 * 60;
const SUBSCRIBER_B_LINK_FINGERPRINT = "7680fd4990b10c0a";

type ReviewPayload = {
  version: 1;
  purpose: "subscriber-review";
  operatorFingerprint: string;
  subscriberId: typeof SUBSCRIBER_B_ID;
  expiresAt: number;
};

export type DevSubscriberReviewDiagnostic =
  | "COOKIE_NOT_PRESENT"
  | "COOKIE_INVALID_OR_UNVERIFIABLE"
  | "OPERATOR_MISMATCH"
  | "SUBSCRIBER_LINK_MISSING"
  | "REVIEW_ACTIVE";

export type DevSubscriberReviewTokenInspection =
  | "VALID_FOR_OPERATOR"
  | "COOKIE_INVALID_OR_UNVERIFIABLE"
  | "OPERATOR_MISMATCH";

export class InvalidDevSubscriberReviewSessionError extends Error {}

function signature(encodedPayload: string, secret: string) {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

export function createDevSubscriberReviewToken(
  operatorUserId: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (!secret) throw new Error("Development review signing secret is not configured.");

  const payload: ReviewPayload = {
    version: 1,
    purpose: "subscriber-review",
    operatorFingerprint: identityFingerprint(operatorUserId),
    subscriberId: SUBSCRIBER_B_ID,
    expiresAt: nowSeconds + DEV_SUBSCRIBER_REVIEW_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    token: `${encodedPayload}.${signature(encodedPayload, secret)}`,
    expiresAt: payload.expiresAt,
  };
}

export function inspectDevSubscriberReviewToken(
  token: string,
  operatorUserId: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): DevSubscriberReviewTokenInspection {
  if (!secret || token.length > 1024) return "COOKIE_INVALID_OR_UNVERIFIABLE";
  const [encodedPayload, encodedSignature, ...extra] = token.split(".");
  if (
    extra.length > 0 ||
    !encodedPayload ||
    !encodedSignature ||
    !/^[A-Za-z0-9_-]+$/.test(encodedPayload) ||
    !/^[A-Za-z0-9_-]+$/.test(encodedSignature)
  ) {
    return "COOKIE_INVALID_OR_UNVERIFIABLE";
  }

  const actualSignature = Buffer.from(encodedSignature, "base64url");
  const expectedSignature = Buffer.from(signature(encodedPayload, secret), "base64url");
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return "COOKIE_INVALID_OR_UNVERIFIABLE";
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as Partial<ReviewPayload>;
    if (
      payload.version !== 1 ||
      payload.purpose !== "subscriber-review" ||
      typeof payload.operatorFingerprint !== "string" ||
      !/^[a-f0-9]{16}$/.test(payload.operatorFingerprint) ||
      payload.subscriberId !== SUBSCRIBER_B_ID ||
      !Number.isInteger(payload.expiresAt) ||
      (payload.expiresAt as number) <= nowSeconds
    ) {
      return "COOKIE_INVALID_OR_UNVERIFIABLE";
    }
    if (payload.operatorFingerprint !== identityFingerprint(operatorUserId)) {
      return "OPERATOR_MISMATCH";
    }
    return "VALID_FOR_OPERATOR";
  } catch {
    return "COOKIE_INVALID_OR_UNVERIFIABLE";
  }
}

export function verifyDevSubscriberReviewToken(
  token: string,
  operatorUserId: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  return inspectDevSubscriberReviewToken(token, operatorUserId, secret, nowSeconds) === "VALID_FOR_OPERATOR";
}

export async function diagnoseDevSubscriberReviewSession(operatorUserId: string): Promise<{
  status: DevSubscriberReviewDiagnostic;
  subscriberUserId: string | null;
}> {
  if (process.env.NODE_ENV !== "development") {
    return { status: "COOKIE_INVALID_OR_UNVERIFIABLE", subscriberUserId: null };
  }

  let token: string | undefined;
  try {
    token = (await cookies()).get(DEV_SUBSCRIBER_REVIEW_COOKIE)?.value;
  } catch {
    return { status: "COOKIE_INVALID_OR_UNVERIFIABLE", subscriberUserId: null };
  }
  if (!token) return { status: "COOKIE_NOT_PRESENT", subscriberUserId: null };

  const tokenStatus = inspectDevSubscriberReviewToken(
    token,
    operatorUserId,
    process.env.SESSION_SECRET ?? "",
  );
  if (tokenStatus !== "VALID_FOR_OPERATOR") {
    return { status: tokenStatus, subscriberUserId: null };
  }
  if (identityFingerprint(operatorUserId) !== CREATOR_B_FINGERPRINT) {
    return { status: "OPERATOR_MISMATCH", subscriberUserId: null };
  }

  const db = getDb();
  const [linkedIdentity, operatorLink] = await Promise.all([
    db.query<{ auth_user_id: string; creator_id: string | null }>(
      `SELECT auth_user_id, creator_id
       FROM account_links
       WHERE subscriber_id = $1`,
      [SUBSCRIBER_B_ID],
    ),
    db.query<{ creator_id: string | null; subscriber_id: string | null }>(
      "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
      [operatorUserId],
    ),
  ]);

  if (
    operatorLink.rows.length !== 1 ||
    operatorLink.rows[0]?.creator_id !== CREATOR_B_ID ||
    operatorLink.rows[0]?.subscriber_id !== null
  ) {
    return { status: "OPERATOR_MISMATCH", subscriberUserId: null };
  }

  const row = linkedIdentity.rows[0];
  if (
    linkedIdentity.rows.length !== 1 ||
    !row ||
    row.creator_id !== null ||
    identityFingerprint(row.auth_user_id) !== SUBSCRIBER_B_LINK_FINGERPRINT
  ) {
    return { status: "SUBSCRIBER_LINK_MISSING", subscriberUserId: null };
  }

  return { status: "REVIEW_ACTIVE", subscriberUserId: row.auth_user_id };
}

export async function resolveDevSubscriberReviewUserId(operatorUserId: string): Promise<string | null> {
  if (process.env.NODE_ENV !== "development") return null;

  const jumeVoiceReview = await resolveJumeVoiceAcceptanceActor(operatorUserId);
  if (jumeVoiceReview.status === "INVALID") {
    throw new InvalidDevSubscriberReviewSessionError(
      "The Development JUME Voice review session no longer matches its fixed acceptance target.",
    );
  }
  if (jumeVoiceReview.status === "ACTIVE") return jumeVoiceReview.userId;

  let token: string | undefined;
  try {
    token = (await cookies()).get(DEV_SUBSCRIBER_REVIEW_COOKIE)?.value;
  } catch {
    return null;
  }
  if (!token) return null;

  const secret = process.env.SESSION_SECRET;
  if (!secret || !verifyDevSubscriberReviewToken(token, operatorUserId, secret)) return null;

  const db = getDb();
  const [linkedIdentity, operatorLink] = await Promise.all([
    db.query<{ auth_user_id: string; creator_id: string | null }>(
      `SELECT auth_user_id, creator_id
       FROM account_links
       WHERE subscriber_id = $1`,
      [SUBSCRIBER_B_ID],
    ),
    db.query<{ creator_id: string | null; subscriber_id: string | null }>(
      "SELECT creator_id, subscriber_id FROM account_links WHERE auth_user_id = $1",
      [operatorUserId],
    ),
  ]);
  const row = linkedIdentity.rows[0];
  if (
    linkedIdentity.rows.length !== 1 ||
    !row ||
    row.creator_id !== null ||
    identityFingerprint(row.auth_user_id) !== SUBSCRIBER_B_LINK_FINGERPRINT ||
    identityFingerprint(operatorUserId) !== CREATOR_B_FINGERPRINT ||
    operatorLink.rows.length !== 1 ||
    operatorLink.rows[0].creator_id !== CREATOR_B_ID ||
    operatorLink.rows[0].subscriber_id !== null
  ) {
    throw new InvalidDevSubscriberReviewSessionError(
      "The development Subscriber review session no longer matches its linked fixture.",
    );
  }
  return row.auth_user_id;
}