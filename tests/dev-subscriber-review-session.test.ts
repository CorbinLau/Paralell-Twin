import assert from "node:assert/strict";
import test from "node:test";
import {
  createDevSubscriberReviewToken,
  verifyDevSubscriberReviewToken,
} from "../lib/devSubscriberReviewSession";

const secret = "test-only-review-session-signing-secret";

test("review token is bound to its operator and expires", () => {
  const operatorUserId = "clerk-operator-b";
  const { token, expiresAt } = createDevSubscriberReviewToken(operatorUserId, secret, 1000);

  assert.equal(verifyDevSubscriberReviewToken(token, operatorUserId, secret, expiresAt - 1), true);
  assert.equal(verifyDevSubscriberReviewToken(token, "different-operator", secret, expiresAt - 1), false);
  assert.equal(verifyDevSubscriberReviewToken(token, operatorUserId, secret, expiresAt), false);
});

test("review token rejects tampering, malformed values, and another signing key", () => {
  const operatorUserId = "clerk-operator-b";
  const { token } = createDevSubscriberReviewToken(operatorUserId, secret, 1000);
  const [payload, signature] = token.split(".");
  const tampered = `${payload.slice(0, -1)}${payload.endsWith("a") ? "b" : "a"}.${signature}`;

  assert.equal(verifyDevSubscriberReviewToken(tampered, operatorUserId, secret, 1001), false);
  assert.equal(verifyDevSubscriberReviewToken(token, operatorUserId, "different-key", 1001), false);
  assert.equal(verifyDevSubscriberReviewToken("not-a-token", operatorUserId, secret, 1001), false);
});