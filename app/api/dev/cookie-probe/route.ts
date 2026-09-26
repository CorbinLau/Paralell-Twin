import { NextResponse } from "next/server";
import {
  clearDevCookieTransportProbe,
  devCookieTransportProbeRequestMetadata,
  devCookieTransportProbeSecureSelected,
  devCookieTransportProbeStatus,
  issueDevCookieTransportProbe,
} from "@/lib/devCookieTransportProbe";

export const dynamic = "force-dynamic";

function noStore(response: NextResponse) {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const requestHost = forwardedHost || request.headers.get("host");
  if (!origin || !requestHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

function unavailable() {
  return new NextResponse(null, { status: 404 });
}

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();

  const status = devCookieTransportProbeStatus(request.headers.get("cookie"));
  console.info("[dev-cookie-probe-cookie-read]", JSON.stringify({
    ...devCookieTransportProbeRequestMetadata(request),
    secureSelected: devCookieTransportProbeSecureSelected(request),
    probeCookieStatus: status,
  }));
  return noStore(NextResponse.json({ status }));
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  if (!sameOriginRequest(request)) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }

  const response = noStore(NextResponse.json({ status: "PROBE_COOKIE_SET" }));
  const cookieMetadata = issueDevCookieTransportProbe(response, request);
  console.info("[dev-cookie-probe-cookie-issue]", JSON.stringify({
    ...devCookieTransportProbeRequestMetadata(request),
    ...cookieMetadata,
    responseStatus: response.status,
  }));
  return response;
}

export async function DELETE(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  if (!sameOriginRequest(request)) {
    return noStore(NextResponse.json({ status: "STOP" }, { status: 403 }));
  }

  const response = noStore(NextResponse.json({ status: "PROBE_COOKIE_CLEARED" }));
  clearDevCookieTransportProbe(response, request);
  return response;
}