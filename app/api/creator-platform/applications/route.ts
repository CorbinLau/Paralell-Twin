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
  const optional = new Set(["socialProfile", "audienceSize", "contentCategory", "dmFrequency", "twinInterest", "voiceInterest", "notes"]);
  const validFieldTypes = strings.every((key) => body[key] === undefined || typeof body[key] === "string");
  const validLengths = strings.every((key) => {
    const value = typeof body[key] === "string" ? body[key] as string : "";
    return value.length <= (key === "notes" ? 2000 : key === "creatorName" ? 120 : key === "email" ? 320 : 300);
  });
  if (Object.keys(body).some((key) => !strings.includes(key)) ||
      strings.some((key) => !optional.has(key) && typeof body[key] !== "string") ||
      !validFieldTypes || !validLengths ||
      String(body.creatorName).trim().length < 1 ||
      String(body.email).trim().length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(body.email))) {
    return NextResponse.json({ error: "Please complete the application fields with valid values." }, { status: 400 });
  }
  const applicationValues = strings.map((key) =>
    typeof body[key] === "string" ? String(body[key]).trim() : "",
  );
  try {
    const id = randomUUID();
    await getDb().query(
      `INSERT INTO creator_applications
        (id, auth_user_id, creator_name, email, social_profile, audience_size, content_category,
         dm_frequency, twin_interest, voice_interest, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id, userId, ...applicationValues],
    );
    return NextResponse.json({ id, status: "SUBMITTED" }, { status: 201 });
  } catch { return NextResponse.json({ error: "Your application could not be saved. Please try again." }, { status: 503 }); }
}