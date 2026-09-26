import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, currentUserId } from "@/lib/actor";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  try {
    const result = await getDb().query(
      `SELECT id, creator_name, email, social_profile, audience_size, content_category,
          dm_frequency, twin_interest, voice_interest, notes, status, created_at
       FROM creator_applications WHERE auth_user_id = $1 ORDER BY created_at DESC LIMIT 20`,
      [userId],
    );
    return NextResponse.json({ applications: result.rows }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Applications unavailable." }, { status: 503 }); }
}

export async function POST(request: Request) {
  let userId: string;
  try { userId = await currentUserId(); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Sign in to continue." }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const strings = ["creatorName", "email", "socialProfile", "audienceSize", "contentCategory", "dmFrequency", "twinInterest", "voiceInterest", "notes"];
  if (Object.keys(body).some((key) => !strings.includes(key)) ||
      strings.some((key) => typeof body[key] !== "string") ||
      String(body.creatorName).trim().length < 1 || String(body.creatorName).length > 120 ||
      String(body.email).trim().length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email)) ||
      strings.some((key) => String(body[key]).length > (key === "notes" ? 2000 : 300))) {
    return NextResponse.json({ error: "Please complete the application fields with valid values." }, { status: 400 });
  }
  try {
    const id = randomUUID();
    await getDb().query(
      `INSERT INTO creator_applications
        (id, auth_user_id, creator_name, email, social_profile, audience_size, content_category,
         dm_frequency, twin_interest, voice_interest, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, userId, ...strings.map((key) => String(body[key]).trim())],
    );
    return NextResponse.json({ id, status: "SUBMITTED" }, { status: 201 });
  } catch { return NextResponse.json({ error: "Your application could not be saved. Please try again." }, { status: 503 }); }
}