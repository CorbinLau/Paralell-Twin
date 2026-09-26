import assert from "node:assert/strict";
import test from "node:test";
import { GET } from "../app/api/creator-platform/relationship/route";

test("relationship route warm-up is side-effect-free and development-only", async () => {
  const originalNodeEnv = process.env.NODE_ENV;

  try {
    Object.defineProperty(process.env, "NODE_ENV", {
      configurable: true,
      enumerable: true,
      writable: true,
      value: "development",
    });
    const developmentResponse = await GET();
    assert.equal(developmentResponse.status, 204);
    assert.equal(developmentResponse.headers.get("Cache-Control"), "no-store");
    assert.equal(await developmentResponse.text(), "");

    Object.defineProperty(process.env, "NODE_ENV", {
      configurable: true,
      enumerable: true,
      writable: true,
      value: "production",
    });
    const productionResponse = await GET();
    assert.equal(productionResponse.status, 405);
    assert.equal(productionResponse.headers.get("Cache-Control"), "no-store");
  } finally {
    if (originalNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV");
    else Object.defineProperty(process.env, "NODE_ENV", {
      configurable: true,
      enumerable: true,
      writable: true,
      value: originalNodeEnv,
    });
  }
});