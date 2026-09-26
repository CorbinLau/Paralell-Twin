import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

export const DEV_COOKIE_TRANSPORT_PROBE_COOKIE = "dev-cookie-transport-probe-v1";
export const DEV_COOKIE_TRANSPORT_PROBE_TTL_SECONDS = 300;

export type DevCookieTransportProbeStatus =
  | "PROBE_COOKIE_PRESENT"
  | "PROBE_COOKIE_NOT_PRESENT";

export function devCookieTransportProbeRequestMetadata(request: Request) {
  return {
    host: request.headers.get("host"),
    forwardedHost: firstHeaderValue(request, "x-forwarded-host"),
    requestProtocol: new URL(request.url).protocol,
    forwardedProto: firstHeaderValue(request, "x-forwarded-proto"),
  };
}

function firstHeaderValue(request: Request, name: string) {
  return request.headers.get(name)?.split(",")[0].trim() ?? null;
}

export function devCookieTransportProbeSecureSelected(request: Request) {
  return firstHeaderValue(request, "x-forwarded-proto")?.toLowerCase() === "https"
    || new URL(request.url).protocol === "https:";
}

export function devCookieTransportProbeStatus(cookieHeader: string | null): DevCookieTransportProbeStatus {
  const present = cookieHeader
    ?.split(";")
    .some((cookie) => cookie.trim().startsWith(`${DEV_COOKIE_TRANSPORT_PROBE_COOKIE}=`)) ?? false;
  return present ? "PROBE_COOKIE_PRESENT" : "PROBE_COOKIE_NOT_PRESENT";
}

function cookieOptions(request: Request, maxAge: number) {
  return {
    httpOnly: true,
    secure: devCookieTransportProbeSecureSelected(request),
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export function issueDevCookieTransportProbe(
  response: NextResponse,
  request: Request,
) {
  const options = cookieOptions(request, DEV_COOKIE_TRANSPORT_PROBE_TTL_SECONDS);
  response.cookies.set(DEV_COOKIE_TRANSPORT_PROBE_COOKIE, randomUUID(), options);

  const setCookieHeader = response.headers.get("set-cookie");
  return {
    secureSelected: options.secure,
    cookiePath: options.path,
    sameSite: options.sameSite,
    maxAge: options.maxAge,
    setCookieHeaderStatus: setCookieHeader?.includes(`${DEV_COOKIE_TRANSPORT_PROBE_COOKIE}=`)
      ? "SET_COOKIE_HEADER_PRESENT"
      : "SET_COOKIE_HEADER_MISSING",
  } as const;
}

export function clearDevCookieTransportProbe(response: NextResponse, request: Request) {
  response.cookies.set(
    DEV_COOKIE_TRANSPORT_PROBE_COOKIE,
    "",
    cookieOptions(request, 0),
  );
}