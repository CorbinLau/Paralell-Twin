import { NextResponse } from "next/server";
import { getAllPresenceLabInspections, getPresenceLabInspection } from "@/lib/presenceLabScenarios";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ error: "Not found." }, { status: 404 });
  const id = new URL(request.url).searchParams.get("scenario");
  const result = id ? await getPresenceLabInspection(id) : await getAllPresenceLabInspections();
  if (!result || (Array.isArray(result) && result.length === 0)) return NextResponse.json({ error: "Unknown presence scenario." }, { status: 404 });
  return NextResponse.json({ scenarios: Array.isArray(result) ? result : [result], readOnly: true, providerCalls: 0 });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ error: "Not found." }, { status: 404 });
  let body: { scenarioId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (typeof body.scenarioId !== "string") return NextResponse.json({ error: "scenarioId is required." }, { status: 400 });
  const result = await getPresenceLabInspection(body.scenarioId);
  if (!result) return NextResponse.json({ error: "Unknown presence scenario." }, { status: 404 });
  return NextResponse.json({ ...result, readOnly: true, providerCalls: 0 });
}