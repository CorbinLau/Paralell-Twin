import { NextResponse } from "next/server";
import { personaKeys, updateCreatorPersona, type EmojiLevel, type PersonaEdit, type PersonaKey } from "@/lib/creatorPersonas";
import { accessErrorResponse, requireCreator } from "@/lib/actor";

export async function PATCH(request: Request, { params }: { params: Promise<{ key: string }> }) {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    const response = accessErrorResponse(error);
    if (response) return response;
    throw error;
  }
  const { key } = await params;
  if (!personaKeys.includes(key as PersonaKey)) {
    return NextResponse.json({ error: "Persona not found." }, { status: 404 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const traits = ["warmth", "playfulness", "flirtation", "directness", "humour"] as const;
  if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 50 ||
      typeof body.tagline !== "string" || body.tagline.length > 140 ||
      typeof body.description !== "string" || body.description.length > 400 ||
      typeof body.active !== "boolean" ||
      !["low", "medium", "high"].includes(String(body.emojiLevel)) ||
      !traits.every((trait) => Number.isInteger(body[trait]) && Number(body[trait]) >= 0 && Number(body[trait]) <= 100)) {
    return NextResponse.json({ error: "Check the name, description and expression settings." }, { status: 400 });
  }
  const edit: PersonaEdit = {
    name: body.name.trim(), tagline: body.tagline.trim(), description: body.description.trim(),
    warmth: body.warmth as number, playfulness: body.playfulness as number,
    flirtation: body.flirtation as number, directness: body.directness as number,
    humour: body.humour as number, emojiLevel: body.emojiLevel as EmojiLevel, active: body.active,
  };
  try {
    const result = await updateCreatorPersona(creatorId, key as PersonaKey, edit);
    if (result.error === "last_active") {
      return NextResponse.json({ error: "Keep at least one side available for conversations." }, { status: 409 });
    }
    if (!result.persona) return NextResponse.json({ error: "Persona not found." }, { status: 404 });
    return NextResponse.json({ persona: result.persona }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not update Creator Persona.");
    return NextResponse.json({ error: "Could not save this side of you." }, { status: 503 });
  }
}