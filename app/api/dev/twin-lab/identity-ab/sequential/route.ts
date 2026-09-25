import { NextResponse } from "next/server";
import { getActiveCreatorCanon, prototypeCreatorId } from "@/lib/creatorCanon";
import { getActivePersona } from "@/lib/creatorPersonas";
import { getTwinLabScenario } from "@/lib/twinLabScenarios";
import { runTwinLabSequentialTurn, validateSequentialHistory, validateSequentialMessages } from "@/lib/twinLabSequential";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return NextResponse.json({ error: "Not found." }, { status: 404 });
  let body: { message?: unknown; quietHistory?: unknown; fireHistory?: unknown };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const messages = validateSequentialMessages([body.message]);
  if (!messages || !validateSequentialHistory(body.quietHistory) || !validateSequentialHistory(body.fireHistory)) {
    return NextResponse.json({ error: "Message and variant histories are invalid." }, { status: 400 });
  }
  try {
    const scenario = getTwinLabScenario("close-care");
    if (!scenario) return NextResponse.json({ error: "The shared relationship fixture is unavailable." }, { status: 503 });
    const [creatorCanon, persona] = await Promise.all([
      getActiveCreatorCanon(prototypeCreatorId),
      getActivePersona(prototypeCreatorId, scenario.personaKey),
    ]);
    if (!persona) return NextResponse.json({ error: "The shared Persona is unavailable." }, { status: 503 });
    const run = await runTwinLabSequentialTurn({
      message: messages[0],
      histories: [body.quietHistory, body.fireHistory],
      persona, creatorCanon, scenario,
    });
    return NextResponse.json({
      message: run.message,
      variants: run.variants.map(({ profile, turns, history }) => ({
        id: profile.id,
        label: profile.label,
        fingerprint: profile.fingerprint,
        history,
        turns: turns.map((turn) => ({
          reply: turn.response.text,
          responseParts: turn.responseParts,
          metadata: turn.metadata,
        })),
      })),
    });
  } catch (error) {
    console.error("Twin Conversation Lab sequential identity test failed.", error);
    return NextResponse.json({ error: "The sequential identity comparison could not be completed." }, { status: 503 });
  }
}