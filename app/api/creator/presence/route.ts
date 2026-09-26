import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const intensities = ["QUIET", "NORMAL", "CLOSE"] as const;
type Intensity = typeof intensities[number];

function authError(error: unknown) {
  return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
}

function safeSettings(row: Record<string, unknown> | undefined) {
  return {
    proactivePresenceEnabled: row?.proactive_presence_enabled === true,
    intensity: intensities.includes(row?.presence_intensity as Intensity) ? row?.presence_intensity : "NORMAL",
    quietWindows: Array.isArray(row?.quiet_windows) ? row?.quiet_windows : [],
    timezoneName: typeof row?.timezone_name === "string" ? row.timezone_name : "UTC",
    flirtingPermitted: row?.flirting_permitted === true,
    suggestiveMediaPermitted: row?.suggestive_media_permitted === true,
    syntheticVoicePermitted: row?.synthetic_voice_permitted === true,
  };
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
      db.query(`SELECT proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name,
          flirting_permitted, suggestive_media_permitted, synthetic_voice_permitted
        FROM creator_presence_settings WHERE creator_id = $1`, [creatorId]),
      db.query(`SELECT id, media_type, internal_description, mood_context_tags, persona_eligibility,
          intensity, twin_delivery_allowed, reuse_allowed, subscriber_scope, relationship_stage, subscriber_id,
          active, created_at, updated_at
        FROM creator_media_assets WHERE creator_id = $1 ORDER BY created_at DESC LIMIT 100`, [creatorId]),
      db.query(`SELECT DISTINCT s.id, s.display_name
        FROM relationships r JOIN subscribers s ON s.id = r.subscriber_id
        WHERE r.creator_id = $1 ORDER BY s.display_name, s.id LIMIT 500`, [creatorId]),
    ]);
    return NextResponse.json({
      settings: safeSettings(settings.rows[0]),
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
    const result = await getDb().query(`INSERT INTO creator_presence_settings
      (creator_id, proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name,
       flirting_permitted, suggestive_media_permitted, synthetic_voice_permitted, updated_at)
      VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,now())
      ON CONFLICT (creator_id) DO UPDATE SET proactive_presence_enabled=EXCLUDED.proactive_presence_enabled,
       presence_intensity=EXCLUDED.presence_intensity, quiet_windows=EXCLUDED.quiet_windows,
       timezone_name=EXCLUDED.timezone_name, flirting_permitted=EXCLUDED.flirting_permitted,
       suggestive_media_permitted=EXCLUDED.suggestive_media_permitted,
       synthetic_voice_permitted=EXCLUDED.synthetic_voice_permitted, updated_at=now()
      RETURNING proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name,
       flirting_permitted, suggestive_media_permitted, synthetic_voice_permitted`,
      [creatorId, body.proactivePresenceEnabled, body.intensity, JSON.stringify(body.quietWindows), body.timezoneName,
        body.flirtingPermitted, body.suggestiveMediaPermitted, body.syntheticVoicePermitted]);
    return NextResponse.json({ settings: safeSettings(result.rows[0]) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Presence settings could not be saved." }, { status: 503 }); }
}