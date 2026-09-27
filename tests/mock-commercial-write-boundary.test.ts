import test from "node:test";
import assert from "node:assert/strict";
import { POST as subscribe } from "../app/api/creator-platform/subscribe/route";
import { POST as sendGift } from "../app/api/creator-platform/gift/route";
import { isDevelopmentMockCommercialWriteAllowed } from "../lib/creatorPlatform";

async function withNodeEnv<T>(nodeEnv: string, action: () => Promise<T>): Promise<T> {
  const prior = process.env.NODE_ENV;
  Object.defineProperty(process.env, "NODE_ENV", {
    value: nodeEnv,
    configurable: true,
    enumerable: true,
    writable: true,
  });
  try {
    return await action();
  } finally {
    if (prior === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.defineProperty(process.env, "NODE_ENV", {
      value: prior,
      configurable: true,
      enumerable: true,
      writable: true,
    });
  }
}

function request(path: string) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
}

test("Development permits the mock Subscription route to continue to its existing auth boundary", {
  concurrency: false,
}, async () => {
  assert.equal(isDevelopmentMockCommercialWriteAllowed("development"), true);
  await withNodeEnv("development", async () => {
    const response = await subscribe(request("/api/creator-platform/subscribe"));
    assert.notEqual(response.status, 403);
    assert.notEqual((await response.json() as { code?: string }).code, "MOCK_SUBSCRIPTION_DEVELOPMENT_ONLY");
  });
});

test("Development permits the mock Gift route to continue to its existing auth boundary", {
  concurrency: false,
}, async () => {
  assert.equal(isDevelopmentMockCommercialWriteAllowed("development"), true);
  await withNodeEnv("development", async () => {
    const response = await sendGift(request("/api/creator-platform/gift"));
    assert.notEqual(response.status, 403);
    assert.notEqual((await response.json() as { code?: string }).code, "MOCK_GIFT_DEVELOPMENT_ONLY");
  });
});

test("non-Development mock Subscription fails closed before auth, parsing, or database access", {
  concurrency: false,
}, async () => {
  assert.equal(isDevelopmentMockCommercialWriteAllowed("production"), false);
  await withNodeEnv("production", async () => {
    const response = await subscribe(request("/api/creator-platform/subscribe"));
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: "Mock Subscription writes are available only in Development.",
      code: "MOCK_SUBSCRIPTION_DEVELOPMENT_ONLY",
    });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  });
});

test("non-Development mock Gift fails closed before auth, parsing, or database access", {
  concurrency: false,
}, async () => {
  assert.equal(isDevelopmentMockCommercialWriteAllowed("production"), false);
  await withNodeEnv("production", async () => {
    const response = await sendGift(request("/api/creator-platform/gift"));
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: "Mock Gift writes are available only in Development.",
      code: "MOCK_GIFT_DEVELOPMENT_ONLY",
    });
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  });
});
