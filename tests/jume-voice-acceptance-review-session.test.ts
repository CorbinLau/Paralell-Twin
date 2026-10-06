import assert from "node:assert/strict";
import test from "node:test";
import {
  authorizeJumeVoiceReviewEntry,
  classifyJumeVoiceAcceptanceTarget,
  createJumeVoiceReviewToken,
  inspectJumeVoiceReviewToken,
  readJumeVoiceAcceptanceTarget,
  JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT,
  JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS,
  JUME_VOICE_ACCEPTANCE_TARGET,
  isSameOriginJumeVoiceReviewRequest,
  jumeVoiceAcceptanceFingerprint,
  jumeVoiceReviewCookieOptions,
  parseJumeVoiceReviewRequest,
} from "../lib/jumeVoiceAcceptanceReviewSession";

const secret = "test-only-jume-review-session-secret";
const validInput = {
  creatorLinks: [{
    authUserId: "synthetic-creator-identity",
    identityFingerprint: "a14a3381f77904ad3479e0290864f37761db0d88c845bdd4a086373feda73e9e",
    creatorId: JUME_VOICE_ACCEPTANCE_TARGET.creatorId,
    subscriberId: null,
  }],
  subscriberLinks: [{
    authUserId: "synthetic-subscriber-identity",
    identityFingerprint: "8c0f55abae0fb4d041b07d9a4acf7f3d636a14c6db7d7a555054120ff8510732",
    creatorId: null,
    subscriberId: JUME_VOICE_ACCEPTANCE_TARGET.subscriberId,
  }],
  relationships: [{
    id: JUME_VOICE_ACCEPTANCE_TARGET.relationshipId,
    creator_id: JUME_VOICE_ACCEPTANCE_TARGET.creatorId,
    subscriber_id: JUME_VOICE_ACCEPTANCE_TARGET.subscriberId,
    creator_slug: JUME_VOICE_ACCEPTANCE_TARGET.creatorSlug,
  }],
};

test("the exact Development operator may select either fixed Voice role when enabled", () => {
  assert.equal(
    jumeVoiceAcceptanceFingerprint("operator-fixture"),
    "788c542df1e54b7117b40e7734c6cf6f366d76de0372d83b7c7053397cfb8042",
  );
  for (const role of ["voice_subscriber", "voice_creator"] as const) {
    assert.equal(authorizeJumeVoiceReviewEntry({
      nodeEnv: "development",
      enabled: "true",
      authenticatedFingerprint: JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT,
      role,
    }), "AUTHORIZED");
  }
});

test("other, unauthenticated, disabled, and non-Development entry fails closed", () => {
  const base = {
    nodeEnv: "development",
    enabled: "true",
    authenticatedFingerprint: JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT,
    role: "voice_subscriber",
  };
  assert.equal(authorizeJumeVoiceReviewEntry({ ...base, authenticatedFingerprint: null }), "UNAUTHENTICATED");
  assert.equal(authorizeJumeVoiceReviewEntry({ ...base, authenticatedFingerprint: "another-user" }), "UNAUTHORIZED");
  assert.equal(authorizeJumeVoiceReviewEntry({ ...base, enabled: "false" }), "DISABLED");
  assert.equal(authorizeJumeVoiceReviewEntry({ ...base, enabled: undefined }), "DISABLED");
  assert.equal(authorizeJumeVoiceReviewEntry({ ...base, nodeEnv: "production" }), "ENVIRONMENT_MISMATCH");
  assert.equal(authorizeJumeVoiceReviewEntry({ ...base, role: "subscriber" }), "INVALID_ROLE");
});

test("request accepts only enter/exit and the fixed role, never caller-supplied identities", () => {
  assert.deepEqual(parseJumeVoiceReviewRequest({ action: "enter", role: "voice_creator" }), {
    action: "enter",
    role: "voice_creator",
  });
  assert.deepEqual(parseJumeVoiceReviewRequest({ action: "exit" }), { action: "exit" });
  for (const request of [
    { action: "enter", role: "voice_admin" },
    { action: "enter", role: "voice_subscriber", creatorId: "attacker-choice" },
    { action: "enter", role: "voice_subscriber", subscriberId: "attacker-choice" },
    { action: "enter", role: "voice_subscriber", relationshipId: "attacker-choice" },
    { action: "enter", role: "voice_subscriber", operatorId: "attacker-choice" },
    { action: "exit", role: "voice_creator" },
  ]) {
    assert.equal(parseJumeVoiceReviewRequest(request), null);
  }
});

test("entry requires a valid same-origin request", () => {
  assert.equal(isSameOriginJumeVoiceReviewRequest("https://review.example", "review.example"), true);
  assert.equal(isSameOriginJumeVoiceReviewRequest("https://attacker.example", "review.example"), false);
  assert.equal(isSameOriginJumeVoiceReviewRequest(null, "review.example"), false);
  assert.equal(isSameOriginJumeVoiceReviewRequest("not a URL", "review.example"), false);
});

test("both roles resolve only to their fixed linked synthetic actor and exact relationship", () => {
  for (const role of ["voice_subscriber", "voice_creator"] as const) {
    const result = classifyJumeVoiceAcceptanceTarget({ ...validInput, role });
    assert.equal(result.status, "PASS");
    assert.equal(result.role, role);
    assert.equal(
      result.targetUserId,
      role === "voice_creator" ? "synthetic-creator-identity" : "synthetic-subscriber-identity",
    );
  }
});

test("target resolution stops on missing, duplicate, mismatched link or relationship", () => {
  assert.equal(classifyJumeVoiceAcceptanceTarget({
    ...validInput,
    role: "voice_creator",
    creatorLinks: [],
  }).status, "STOP");
  assert.equal(classifyJumeVoiceAcceptanceTarget({
    ...validInput,
    role: "voice_creator",
    creatorLinks: [{
      ...validInput.creatorLinks[0],
      identityFingerprint: "unexpected-fingerprint",
    }],
  }).status, "STOP");
  assert.equal(classifyJumeVoiceAcceptanceTarget({
    ...validInput,
    role: "voice_creator",
    creatorLinks: [...validInput.creatorLinks, ...validInput.creatorLinks],
  }).status, "STOP");
  assert.equal(classifyJumeVoiceAcceptanceTarget({
    ...validInput,
    role: "voice_subscriber",
    subscriberLinks: [{
      ...validInput.subscriberLinks[0],
      creatorId: "unexpected-creator",
      identityFingerprint: "unexpected-fingerprint",
    }],
  }).status, "STOP");
  assert.equal(classifyJumeVoiceAcceptanceTarget({
    ...validInput,
    role: "voice_subscriber",
    relationships: [{ ...validInput.relationships[0], id: "unexpected-relationship" }],
  }).status, "STOP");
  assert.equal(classifyJumeVoiceAcceptanceTarget({
    ...validInput,
    role: "voice_creator",
    relationships: [{ ...validInput.relationships[0], creator_slug: "beta-b" }],
  }).status, "STOP");
});

test("read-only preflight looks up only the fixed target links and relationship, never the operator link", async () => {
  const calls: Array<{ sql: string; values?: unknown[] }> = [];
  const report = await readJumeVoiceAcceptanceTarget({
    query: async <T>(sql: string, values?: unknown[]) => {
      calls.push({ sql, values });
      return { rows: [] as T[] };
    },
  }, "voice_creator");

  assert.equal(report.status, "STOP");
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => call.values), [
    [JUME_VOICE_ACCEPTANCE_TARGET.creatorId],
    [JUME_VOICE_ACCEPTANCE_TARGET.subscriberId],
    [JUME_VOICE_ACCEPTANCE_TARGET.relationshipId],
  ]);
  assert.ok(calls.every(({ sql }) =>
    /^\s*SELECT\b/i.test(sql) &&
    !/\b(?:INSERT|UPDATE|DELETE)\b/i.test(sql) &&
    !/WHERE\s+auth_user_id\s*=/i.test(sql),
  ));
});

test("signed role cookie is operator-bound, HttpOnly, and expires", () => {
  const { token, expiresAt } = createJumeVoiceReviewToken(
    JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT,
    "voice_subscriber",
    secret,
    1000,
  );
  const payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
  assert.deepEqual(Object.keys(payload).sort(), [
    "expiresAt",
    "operatorFingerprint",
    "purpose",
    "role",
    "version",
  ]);
  assert.equal(expiresAt, 1000 + JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS);
  assert.equal(inspectJumeVoiceReviewToken(token, JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT, secret, expiresAt - 1), "VALID_FOR_OPERATOR");
  assert.equal(inspectJumeVoiceReviewToken(token, "another-operator-fingerprint", secret, expiresAt - 1), "OPERATOR_MISMATCH");
  assert.equal(inspectJumeVoiceReviewToken(token, JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT, secret, expiresAt), "COOKIE_INVALID_OR_UNVERIFIABLE");
  assert.equal(inspectJumeVoiceReviewToken(`${token}x`, JUME_VOICE_ACCEPTANCE_OPERATOR_FINGERPRINT, secret, 1001), "COOKIE_INVALID_OR_UNVERIFIABLE");

  const cookie = jumeVoiceReviewCookieOptions(expiresAt, true);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.secure, true);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.path, "/");
  assert.equal(cookie.maxAge, JUME_VOICE_ACCEPTANCE_REVIEW_TTL_SECONDS);
  assert.equal(cookie.expires.getTime(), expiresAt * 1000);
});
