import { NextResponse } from "next/server";
import { getLiveMessages } from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { getCreatorPersonas } from "@/lib/creatorPersonas";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [messages, canon, personas] = await Promise.all([
      getLiveMessages(), getActiveCreatorCanon(), getCreatorPersonas(),
    ]);
    return NextResponse.json({
      messages, creatorDisplayName: canon.name,
      personas: personas.filter((persona) => persona.active)
        .map(({ key, name, tagline }) => ({ key, name, tagline })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not load persistent conversation messages.");
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
}