import { NextResponse } from "next/server";
import {
  addCreatorCanonItem, canonCategories, getCreatorCanonStudio, updateCreatorProfile,
  type CanonCategory,
} from "@/lib/creatorCanon";

export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json({ error: "Not found." }, { status: 404 });
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") return unavailable();
  try {
    const canon = await getCreatorCanonStudio();
    return NextResponse.json(canon, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not load Creator Canon.");
    return NextResponse.json({ error: "Creator details unavailable." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  let body: { displayName?: unknown; bio?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body.displayName !== "string" || typeof body.bio !== "string" ||
      !body.displayName.trim() || body.displayName.trim().length > 80 || body.bio.length > 500) {
    return NextResponse.json({ error: "Use a name up to 80 characters and a bio up to 500 characters." }, { status: 400 });
  }
  try {
    const profile = await updateCreatorProfile(body.displayName.trim(), body.bio.trim());
    return NextResponse.json({ profile }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not save Creator profile.");
    return NextResponse.json({ error: "Profile could not be saved." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") return unavailable();
  let body: { id?: unknown; category?: unknown; content?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof body.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id) ||
      typeof body.category !== "string" || !canonCategories.includes(body.category as CanonCategory) ||
      typeof body.content !== "string" || !body.content.trim() || body.content.trim().length > 300) {
    return NextResponse.json({ error: "Choose a section and write up to 300 characters with a request ID." }, { status: 400 });
  }
  try {
    const item = await addCreatorCanonItem(body.id, body.category as CanonCategory, body.content.trim());
    if (!item) return NextResponse.json({ error: "Request ID was already used for a different detail." }, { status: 409 });
    return NextResponse.json({ item }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not add Creator Canon item.");
    return NextResponse.json({ error: "Could not add this detail." }, { status: 503 });
  }
}