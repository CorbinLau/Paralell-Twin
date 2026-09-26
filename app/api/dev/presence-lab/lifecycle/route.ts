import { NextResponse } from "next/server";
import {
  applyLifecycleAction,
  getLifecycleScenarioSummaries,
  resetLifecycleSession,
  type LifecycleAction,
  type LifecycleScenarioId,
} from "@/lib/devRelationshipLifecycle";

export const dynamic = "force-dynamic";

const lifecycleActions: LifecycleAction[] = [
  "evaluate",
  "record-delivery",
  "advance-31-minutes",
  "advance-61-minutes",
  "advance-saturation-window",
  "advance-to-next-due",
  "record-human-appearance",
  "record-subscriber-response",
  "record-twin-response",
];

function unavailable() {
  return NextResponse.json({ error: "Not found." }, { status: 404 });
}

function validRunId(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9-]{8,64}$/i.test(value);
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") return unavailable();
  return NextResponse.json({
    scenarios: getLifecycleScenarioSummaries(),
    persistence: "in-memory",
    providerCalls: 0,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!validRunId(body.runId)) {
    return NextResponse.json({ error: "A valid local session id is required." }, { status: 400 });
  }

  try {
    if (body.action === "reset") {
      const scenarioId = body.scenarioId;
      if (typeof scenarioId !== "string" ||
        !getLifecycleScenarioSummaries().some((scenario) => scenario.id === scenarioId)) {
        return NextResponse.json({ error: "Unknown lifecycle scenario." }, { status: 400 });
      }
      return NextResponse.json({
        state: resetLifecycleSession(body.runId, scenarioId as LifecycleScenarioId),
        persistence: "in-memory",
        providerCalls: 0,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (typeof body.action !== "string" || !lifecycleActions.includes(body.action as LifecycleAction)) {
      return NextResponse.json({ error: "Unsupported lifecycle action." }, { status: 400 });
    }
    return NextResponse.json({
      state: applyLifecycleAction(body.runId, body.action as LifecycleAction),
      persistence: "in-memory",
      providerCalls: 0,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lifecycle action could not be completed.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}