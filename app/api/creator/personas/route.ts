import { NextResponse } from "next/server";
import { getCreatorPersonas } from "@/lib/creatorPersonas";
import { accessErrorResponse, requireCreator } from "@/lib/actor";

export const dynamic = "force-dynamic";

export async function GET() {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    const response = accessErrorResponse(error);
    if (response) return response;
    throw error;
  }
  try {
    return NextResponse.json({ personas: await getCreatorPersonas(creatorId) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not load Creator Personas.");
    return NextResponse.json({ error: "Personas unavailable." }, { status: 503 });
  }
}