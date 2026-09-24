import { NextResponse } from "next/server";
import { getLiveMessages } from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { getCreatorPersonas } from "@/lib/creatorPersonas";
import { accessErrorResponse, requireSubscriberRelationship } from "@/lib/actor";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const slug = new URL(request.url).searchParams.get("relationship") ?? "";
    const relationship = await requireSubscriberRelationship(slug);
    const [messages, canon, personas] = await Promise.all([
      getLiveMessages(relationship.id), getActiveCreatorCanon(relationship.creatorId),
      getCreatorPersonas(relationship.creatorId),
    ]);
    return NextResponse.json({
      messages, creatorDisplayName: canon.name,
      personas: personas.filter((persona) => persona.active)
        .map(({ key, name, tagline }) => ({ key, name, tagline })),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const accessError = accessErrorResponse(error);
    if (accessError) return accessError;
    console.error("Could not load persistent conversation messages.");
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
}