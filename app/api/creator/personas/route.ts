import { NextResponse } from "next/server";
import { getCreatorPersonas } from "@/lib/creatorPersonas";

export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  try {
    return NextResponse.json({ personas: await getCreatorPersonas() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not load Creator Personas.");
    return NextResponse.json({ error: "Personas unavailable." }, { status: 503 });
  }
}