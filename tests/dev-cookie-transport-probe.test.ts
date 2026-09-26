import assert from "node:assert/strict";
import test from "node:test";
import { NextResponse } from "next/server";
import {
  clearDevCookieTransportProbe,
  DEV_COOKIE_TRANSPORT_PROBE_COOKIE,
  devCookieTransportProbeStatus,
  issueDevCookieTransportProbe,
} from "../lib/devCookieTransportProbe";

test("probe status detects only the uniquely named cookie", () => {
  assert.equal(devCookieTransportProbeStatus(null), "PROBE_COOKIE_NOT_PRESENT");
  assert.equal(
    devCookieTransportProbeStatus("other=value; dev-cookie-transport-probe-v1=opaque"),
    "PROBE_COOKIE_PRESENT",
  );
  assert.equal(
    devCookieTransportProbeStatus("dev-cookie-transport-probe-v10=other"),
    "PROBE_COOKIE_NOT_PRESENT",
  );
});

test("probe cookie is HttpOnly, Secure on HTTPS, Lax, root-scoped, and short-lived", () => {
  const request = new Request("http://internal.test/api/dev/cookie-probe", {
    headers: { "x-forwarded-proto": "https" },
  });
  const response = NextResponse.json({ status: "PROBE_COOKIE_SET" });

  const metadata = issueDevCookieTransportProbe(response, request);
  const header = response.headers.get("set-cookie");

  assert.equal(metadata.setCookieHeaderStatus, "SET_COOKIE_HEADER_PRESENT");
  assert.equal(metadata.secureSelected, true);
  assert.equal(metadata.cookiePath, "/");
  assert.equal(metadata.sameSite, "lax");
  assert.equal(metadata.maxAge, 300);
  assert.equal(header?.startsWith(`${DEV_COOKIE_TRANSPORT_PROBE_COOKIE}=`), true);
  assert.equal(header?.includes("HttpOnly"), true);
  assert.equal(header?.includes("Secure"), true);
  assert.equal(header?.includes("Path=/"), true);
  assert.equal(header?.includes("Max-Age=300"), true);
  assert.equal(header?.toLowerCase().includes("samesite=lax"), true);
});

test("probe cleanup expires only the probe cookie", () => {
  const request = new Request("https://preview.test/api/dev/cookie-probe");
  const response = NextResponse.json({ status: "PROBE_COOKIE_CLEARED" });
  clearDevCookieTransportProbe(response, request);

  const header = response.headers.get("set-cookie");
  assert.equal(header?.startsWith(`${DEV_COOKIE_TRANSPORT_PROBE_COOKIE}=`), true);
  assert.equal(header?.includes("Max-Age=0"), true);
  assert.equal(header?.includes("Path=/"), true);
  assert.equal(header?.includes("HttpOnly"), true);
});