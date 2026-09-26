import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  getCreatorPresenceSettings,
  presenceIntensities,
  saveCreatorPresenceSettings,
  type CreatorPresenceSettings,
  type PresenceIntensity,
} from "@/lib/creatorPresenceSettings";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const intensities = presenceIntensities;
type Intensity = PresenceIntensity;

function authError(error: unknown) {
  return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
}

function isValidTimezone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

function isValidClockTime(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{2}:\d{2}$/.test(value)) return false;
  const [hours, minutes] = value.split(":").map(Number);
  return hours <= 23 && minutes <= 59;
}

export async function GET() {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) { return authError(error); }
  try {
    const db = getDb();
    const [settings, media, subscribers] = await Promise.all([
      getCreatorPresenceSettings(creatorId, db),
      db.query(`SELECT id, media_type, internal_description, mood_context_tags, persona_eligibility,
          intensity, twin_delivery_allowed, reuse_allowed, subscriber_scope, relationship_stage, subscriber_id,
          active, created_at, updated_at
        FROM creator_media_assets WHERE creator_id = $1 ORDER BY created_at DESC LIMIT 100`, [creatorId]),
      db.query(`SELECT DISTINCT s.id, s.display_name
        FROM relationships r JOIN subscribers s ON s.id = r.subscriber_id
        WHERE r.creator_id = $1 ORDER BY s.display_name, s.id LIMIT 500`, [creatorId]),
    ]);
    return NextResponse.json({
      settings,
      media: media.rows.map((item) => ({ ...item, id: String(item.id), createdAt: item.created_at, updatedAt: item.updated_at })),
      eligibleSubscribers: subscribers.rows,
      mediaStorageConnected: false,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Presence settings unavailable." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) { return authError(error); }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const allowed = [
    "proactivePresenceEnabled", "intensity", "quietWindows", "timezoneName",
    "flirtingPermitted", "suggestiveMediaPermitted", "syntheticVoicePermitted",
  ];
  if (Object.keys(body).some((key) => !allowed.includes(key))) return NextResponse.json({ error: "Unknown presence setting." }, { status: 400 });
  if (typeof body.proactivePresenceEnabled !== "boolean" ||
      !intensities.includes(body.intensity as Intensity) ||
       typeof body.timezoneName !== "string" || body.timezoneName.length > 100 || !isValidTimezone(body.timezoneName) ||
      !Array.isArray(body.quietWindows) || body.quietWindows.length > 12 ||
       !body.quietWindows.every((item) => {
         if (typeof item !== "object" || item === null) return false;
         const window = item as Record<string, unknown>;
         return Object.keys(window).every((key) => key === "start" || key === "end") &&
           isValidClockTime(window.start) && isValidClockTime(window.end);
       }) ||
      !["flirtingPermitted", "suggestiveMediaPermitted", "syntheticVoicePermitted"].every((key) => typeof body[key] === "boolean")) {
    return NextResponse.json({ error: "Presence settings are invalid." }, { status: 400 });
  }
  try {
    const settings = await saveCreatorPresenceSettings(
      creatorId,
      body as unknown as CreatorPresenceSettings,
    );
    return NextResponse.json({ settings }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Presence settings could not be saved." }, { status: 503 }); }
}