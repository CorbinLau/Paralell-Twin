import { NextResponse } from "next/server";
import {
  accessErrorResponse,
  requireCreator,
} from "@/lib/actor";
import {
  CreatorCalibrationError,
  getCreatorCalibrationState,
  startCreatorCalibration,
  submitCreatorCalibrationAnswer,
} from "@/lib/creatorCalibrationStore";

export const dynamic = "force-dynamic";

function jsonResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

function errorResponse(error: unknown) {
  const accessResponse = accessErrorResponse(error);
  if (accessResponse) {
    accessResponse.headers.set("Cache-Control", "no-store, max-age=0");
    return accessResponse;
  }
  if (error instanceof CreatorCalibrationError) {
    return jsonResponse({ error: error.message }, error.status);
  }
  console.error("[creator-calibration] request failed", error);
  return jsonResponse({ error: "Calibration could not be saved right now. Please try again." }, 500);
}

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    return jsonResponse(await getCreatorCalibrationState(creatorId));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const { creatorId } = await requireCreator();
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Send a valid calibration response." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonResponse({ error: "Send a valid calibration response." }, 400);
    }
    const input = body as Record<string, unknown>;
    if (input.action === "start") {
      return jsonResponse(await startCreatorCalibration(creatorId));
    }
    if (input.action === "answer") {
      return jsonResponse(await submitCreatorCalibrationAnswer(creatorId, input));
    }
    return jsonResponse({ error: "Choose a valid calibration action." }, 400);
  } catch (error) {
    return errorResponse(error);
  }
}