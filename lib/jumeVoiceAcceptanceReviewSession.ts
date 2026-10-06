import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "./db";

export const JUME_VOICE_ACCEPTANCE_REVIEW_COOKIE = "jume-voice-acceptance-review";
export const JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS = 4 * 60 * 60;
export const JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT =
  "9a271d43ff1ef6603de7896e3305d1cfe74c97686e05d03052fbaaaddda2966e";
export const JUME_VOICE_ACCEPTANCE_TARGET = {
  creatorId: "pilot-creator-6225c368-946b-4609-a7c3-413f6e84054b",
  creatorSlug: "jume-voice-acceptance-105ff501",
  subscriberId: "pilot-subscriber-90aa7421-90b8-4e7b-b6d7-37975d33c5cf",
  relationshipId: "jume-voice-acceptance-64dae753-7caf-4f94-9fec-ac7cdc811904",
} as const;

const CREATOR_LINK_FINGERPRINT =
  "a14a3381f77904ad3479e0290864f37761db0d88c845bdd4a086373feda73e9e";
const SUBSCRIBER_LINK_FINGERPRINT =
  "8c0f55abae0fb4d041b07d9a4acf7f3d636a14c6db7d7a555054120ff8510732";
const REVIEW_ROLES = ["voice_subscriber", "voice_creator"] as const;

export type JumeVoiceReviewRole = (typeof REVIEW_ROLES)[number];

type Queryable = {
  query<T = unknown>(text: string, values?: unknown[]): Promise<{ rows: T[] }>;
};

type AccountLinkRow = {
  auth_user_id: string;
  creator_id: string | null;
  subscriber_id: string | null;
};

type ClassifiedAccountLink = {
  authUserId: string;
  identityFingerprint: string;
  creatorId: string | null;
  subscriberId: string | null;
};

type RelationshipRow = {
  id: string;
  creator_id: string;
  subscriber_id: string;
  creator_slug: string;
};

function identityDigest(userId: string) {
  return createHash("sha256").update(userId, "utf8").digest("hex");
}

export const jumeVoiceAcceptanceFingerprint = identityDigest;

function isReviewRole(value: unknown): value is JumeVoiceReviewRole {
  return REVIEW_ROLES.includes(value as JumeVoiceReviewRole);
}

export function authorizeJumeVoiceReviewEntry(input: {
  nodeEnv: string | undefined;
  enabled: string | undefined;
  authenticatedFingerprint: string | null;
  role: unknown;
}) {
  if (input.nodeEnv !== "development") return "ENVIRONMENT_MISMATCH" as const;
  if (input.enabled !== "true") return "DISABLED" as const;
  if (!input.authenticatedFingerprint) return "UNAUTHENTICATED" as const;
  if (input.authenticatedFingerprint !== JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT) {
    return "UNAUTHORIZED" as const;
  }
  if (!isReviewRole(input.role)) return "INVALID_ROLE" as const;
  return "AUTHORIZED" as const;
}

export function isSameOriginJumeVoiceReviewRequest(
  origin: string | null,
  requestHost: string | null,
) {
  if (!origin || !requestHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

export type JumeVoiceReviewRequest =
  | { action: "enter"; role: JumeVoiceReviewRole }
  | { action: "exit" };

export function parseJumeVoiceReviewRequest(value: unknown): JumeVoiceReviewRequest | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const keys = Object.keys(body).sort().join(",");
  if (body.action === "exit" && keys === "action") return { action: "exit" };
  if (
    body.action === "enter" &&
    keys === "action,role" &&
    isReviewRole(body.role)
  ) {
    return { action: "enter", role: body.role };
  }
  return null;
}

export function classifyJumeVoiceAcceptanceTarget(input: {
  role: unknown;
  creatorLinks: ClassifiedAccountLink[];
  subscriberLinks: ClassifiedAccountLink[];
  relationships: RelationshipRow[];
}) {
  const creatorLink = input.creatorLinks[0];
  const subscriberLink = input.subscriberLinks[0];
  const relationship = input.relationships[0];
  const checks = {
    roleIsAllowlisted: isReviewRole(input.role),
    fixedCreatorHasExactlyOneExpectedLink:
      input.creatorLinks.length === 1 &&
      creatorLink?.creatorId === JUME_VOICE_ACCEPTANCE_TARGET.creatorId &&
      creatorLink.subscriberId === null &&
      creatorLink.identityFingerprint === CREATOR_LINK_FINGERPRINT,
    fixedSubscriberHasExactlyOneExpectedLink:
      input.subscriberLinks.length === 1 &&
      subscriberLink?.creatorId === null &&
      subscriberLink?.subscriberId === JUME_VOICE_ACCEPTANCE_TARGET.subscriberId &&
      subscriberLink.identityFingerprint === SUBSCRIBER_LINK_FINGERPRINT,
    exactAcceptanceRelationship:
      input.relationships.length === 1 &&
      relationship?.id === JUME_VOICE_ACCEPTANCE_TARGET.relationshipId &&
      relationship.creator_id === JUME_VOICE_ACCEPTANCE_TARGET.creatorId &&
      relationship.subscriber_id === JUME_VOICE_ACCEPTANCE_TARGET.subscriberId &&
      relationship.creator_slug === JUME_VOICE_ACCEPTANCE_TARGET.creatorSlug,
  };
  const passed = Object.values(checks).every(Boolean);
  const role = isReviewRole(input.role) ? input.role : null;

  return {
    status: passed ? "PASS" as const : "STOP" as const,
    checks,
    role,
    targetUserId: passed
      ? role === "voice_creator"
        ? creatorLink.authUserId
        : subscriberLink.authUserId
      : null,
  };
}

export async function readJumeVoiceAcceptanceTarget(
  db: Queryable,
  role: JumeVoiceReviewRole,
) {
  const [creatorLinks, subscriberLinks, relationships] = await Promise.all([
    db.query<AccountLinkRow>(
      `SELECT auth_user_id, creator_id, subscriber_id
       FROM account_links
       WHERE creator_id = $1`,
      [JUME_VOICE_ACCEPTANCE_TARGET.creatorId],
    ),
    db.query<AccountLinkRow>(
      `SELECT auth_user_id, creator_id, subscriber_id
       FROM account_links
       WHERE subscriber_id = $1`,
      [JUME_VOICE_ACCEPTANCE_TARGET.subscriberId],
    ),
    db.query<RelationshipRow>(
      `SELECT r.id, r.creator_id, r.subscriber_id, c.slug AS creator_slug
       FROM relationships r
       JOIN creators c ON c.id = r.creator_id
       WHERE r.id = $1`,
      [JUME_VOICE_ACCEPTANCE_TARGET.relationshipId],
    ),
  ]);
  return classifyJumeVoiceAcceptanceTarget({
    role,
    creatorLinks: creatorLinks.rows.map((row) => ({
      authUserId: row.auth_user_id,
      identityFingerprint: identityDigest(row.auth_user_id),
      creatorId: row.creator_id,
      subscriberId: row.subscriber_id,
    })),
    subscriberLinks: subscriberLinks.rows.map((row) => ({
      authUserId: row.auth_user_id,
      identityFingerprint: identityDigest(row.auth_user_id),
      creatorId: row.creator_id,
      subscriberId: row.subscriber_id,
    })),
    relationships: relationships.rows,
  });
}

type ReviewPayload = {
  version: 1;
  purpose: "jume-voice-acceptance-review";
  operatorFingerprint: string;
  role: JumeVoiceReviewRole;
  expiresAt: number;
};

export type JumeVoiceReviewTokenInspection =
  | "VALID_FOR_OPERATOR"
  | "COOKIE_INVALID_OR_UNVERIFIABLE"
  | "OPERATOR_MISMATCH";

function signature(payload: string, secret: string) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createJumeVoiceReviewToken(
  operatorFingerprint: string,
  role: JumeVoiceReviewRole,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (operatorFingerprint !== JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT) {
    throw new Error("Not an authorized Development review operator.");
  }
  if (!isReviewRole(role)) throw new Error("Invalid Development review role.");
  if (!secret) throw new Error("Development review signing secret is not configured.");

  const payload: ReviewPayload = {
    version: 1,
    purpose: "jume-voice-acceptance-review",
    operatorFingerprint: JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT,
    role,
    expiresAt: nowSeconds + JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return {
    token: `${encodedPayload}.${signature(encodedPayload, secret)}`,
    expiresAt: payload.expiresAt,
  };
}

export function inspectJumeVoiceReviewToken(
  token: string,
  operatorFingerprint: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): JumeVoiceReviewTokenInspection {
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
    const keys = Object.keys(payload).sort().join(",");
    if (
      keys !== "expiresAt,operatorFingerprint,purpose,role,version" ||
      payload.version !== 1 ||
      payload.purpose !== "jume-voice-acceptance-review" ||
      payload.operatorFingerprint !== JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT ||
      !isReviewRole(payload.role) ||
      !Number.isInteger(payload.expiresAt) ||
      (payload.expiresAt as number) <= nowSeconds
    ) {
      return "COOKIE_INVALID_OR_UNVERIFIABLE";
    }
    if (operatorFingerprint !== payload.operatorFingerprint) {
      return "OPERATOR_MISMATCH";
    }
    return "VALID_FOR_OPERATOR";
  } catch {
    return "COOKIE_INVALID_OR_UNVERIFIABLE";
  }
}

export function jumeVoiceReviewCookieOptions(expiresAt: number, secure: boolean) {
  return {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
    expires: new Date(expiresAt * 1000),
    maxAge: JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS,
  };
}

export type JumeVoiceReviewActorResolution =
  | { status: "NO_SESSION" | "INVALID"; userId: null }
  | { status: "ACTIVE"; userId: string; role: JumeVoiceReviewRole };

export async function resolveJumeVoiceAcceptanceActor(
  operatorUserId: string,
): Promise<JumeVoiceReviewActorResolution> {
  if (
    process.env.NODE_ENV !== "development" ||
    identityDigest(operatorUserId) !== JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT
  ) {
    return { status: "NO_SESSION", userId: null };
  }

  let token: string | undefined;
  try {
    token = (await cookies()).get(JUME_VOICE_ACCEPTANCE_REVIEW_COOKIE)?.value;
  } catch {
    return { status: "INVALID", userId: null };
  }
  if (!token) return { status: "NO_SESSION", userId: null };
  if (process.env.JUME_DEV_ACCEPTANCE_REVIEW_ENABLED !== "true") {
    return { status: "INVALID", userId: null };
  }

  const secret = process.env.SESSION_SECRET ?? "";
  const operatorFingerprint = identityDigest(operatorUserId);
  let payload: Partial<ReviewPayload> | null = null;
  const tokenStatus = inspectJumeVoiceReviewToken(token, operatorFingerprint, secret);
  if (tokenStatus !== "VALID_FOR_OPERATOR") return { status: "INVALID", userId: null };
  try {
    payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")) as Partial<ReviewPayload>;
  } catch {
    return { status: "INVALID", userId: null };
  }
  if (!isReviewRole(payload.role)) return { status: "INVALID", userId: null };

  const client = await getDb().connect();
  let inTransaction = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    inTransaction = true;
    const preflight = await readJumeVoiceAcceptanceTarget(client, payload.role);
    if (preflight.status !== "PASS" || !preflight.targetUserId) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return { status: "INVALID", userId: null };
    }
    await client.query("COMMIT");
    inTransaction = false;
    return { status: "ACTIVE", userId: preflight.targetUserId, role: payload.role };
  } catch (error) {
    if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
