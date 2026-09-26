import type { Pool } from "pg";
import { getDb } from "./db";

export const presenceIntensities = ["QUIET", "NORMAL", "CLOSE"] as const;
export type PresenceIntensity = typeof presenceIntensities[number];

export type QuietWindowSetting = { start: string; end: string };

export type CreatorPresenceSettings = {
  proactivePresenceEnabled: boolean;
  intensity: PresenceIntensity;
  quietWindows: QuietWindowSetting[];
  timezoneName: string;
  flirtingPermitted: boolean;
  suggestiveMediaPermitted: boolean;
  syntheticVoicePermitted: boolean;
};

export type CreatorPresenceSettingsRow = {
  proactive_presence_enabled?: boolean;
  presence_intensity?: string;
  quiet_windows?: unknown;
  timezone_name?: string;
  flirting_permitted?: boolean;
  suggestive_media_permitted?: boolean;
  synthetic_voice_permitted?: boolean;
};

export function mapCreatorPresenceSettings(row?: CreatorPresenceSettingsRow): CreatorPresenceSettings {
  return {
    proactivePresenceEnabled: row?.proactive_presence_enabled === true,
    intensity: presenceIntensities.includes(row?.presence_intensity as PresenceIntensity)
      ? row!.presence_intensity as PresenceIntensity
      : "NORMAL",
    quietWindows: Array.isArray(row?.quiet_windows)
      ? row.quiet_windows as QuietWindowSetting[]
      : [],
    timezoneName: typeof row?.timezone_name === "string" ? row.timezone_name : "UTC",
    flirtingPermitted: row?.flirting_permitted === true,
    suggestiveMediaPermitted: row?.suggestive_media_permitted === true,
    syntheticVoicePermitted: row?.synthetic_voice_permitted === true,
  };
}

const SETTINGS_COLUMNS = `proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name,
  flirting_permitted, suggestive_media_permitted, synthetic_voice_permitted`;

export async function getCreatorPresenceSettings(
  creatorId: string,
  db: Pick<Pool, "query"> = getDb(),
): Promise<CreatorPresenceSettings> {
  const result = await db.query<CreatorPresenceSettingsRow>(
    `SELECT ${SETTINGS_COLUMNS} FROM creator_presence_settings WHERE creator_id = $1`,
    [creatorId],
  );
  return mapCreatorPresenceSettings(result.rows[0]);
}

export async function saveCreatorPresenceSettings(
  creatorId: string,
  settings: CreatorPresenceSettings,
  db: Pick<Pool, "query"> = getDb(),
): Promise<CreatorPresenceSettings> {
  const result = await db.query<CreatorPresenceSettingsRow>(
    `INSERT INTO creator_presence_settings
      (creator_id, proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name,
       flirting_permitted, suggestive_media_permitted, synthetic_voice_permitted, updated_at)
     VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8,now())
     ON CONFLICT (creator_id) DO UPDATE SET
       proactive_presence_enabled = EXCLUDED.proactive_presence_enabled,
       presence_intensity = EXCLUDED.presence_intensity,
       quiet_windows = EXCLUDED.quiet_windows,
       timezone_name = EXCLUDED.timezone_name,
       flirting_permitted = EXCLUDED.flirting_permitted,
       suggestive_media_permitted = EXCLUDED.suggestive_media_permitted,
       synthetic_voice_permitted = EXCLUDED.synthetic_voice_permitted,
       updated_at = now()
     RETURNING ${SETTINGS_COLUMNS}`,
    [
      creatorId,
      settings.proactivePresenceEnabled,
      settings.intensity,
      JSON.stringify(settings.quietWindows),
      settings.timezoneName,
      settings.flirtingPermitted,
      settings.suggestiveMediaPermitted,
      settings.syntheticVoicePermitted,
    ],
  );
  return mapCreatorPresenceSettings(result.rows[0]);
}