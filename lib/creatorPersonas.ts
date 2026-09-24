import type { PoolClient } from "pg";
import { getDb } from "./db";
import { ensureCreatorCanon, prototypeCreatorId } from "./creatorCanon";
import type { PersonaName } from "./relationshipBrain";

export const personaKeys = ["real_me", "midnight_me", "parallel_me"] as const;
export type PersonaKey = typeof personaKeys[number];
export type EmojiLevel = "low" | "medium" | "high";
export type CreatorPersona = {
  id: string;
  key: PersonaKey;
  name: string;
  tagline: string;
  description: string;
  warmth: number;
  playfulness: number;
  flirtation: number;
  directness: number;
  humour: number;
  emojiLevel: EmojiLevel;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};
export type PersonaEdit = Pick<CreatorPersona,
  "name" | "tagline" | "description" | "warmth" | "playfulness" |
  "flirtation" | "directness" | "humour" | "emojiLevel" | "active">;

const seeds: Array<[PersonaKey, string, string, string, number, number, number, number, number, EmojiLevel]> = [
  ["real_me", "Real Me", "The side of me that stays close and takes my time.", "Warm, grounded and unhurried.", 70, 45, 30, 65, 45, "low"],
  ["midnight_me", "Midnight Me", "A little more playful when the night stretches on.", "Playful and expressive, without changing what is true.", 80, 85, 70, 55, 75, "medium"],
  ["parallel_me", "Parallel Me", "Sometimes I see the same moment from another angle.", "Curious, perceptive and direct.", 65, 70, 50, 75, 60, "medium"],
];

export const classifierPersonaNames: Record<PersonaKey, PersonaName> = {
  real_me: "Real Me",
  midnight_me: "Midnight Me",
  parallel_me: "Parallel Me",
};

type Row = {
  id: string; key: PersonaKey; name: string; tagline: string; description: string;
  warmth: number; playfulness: number; flirtation: number; directness: number;
  humour: number; emoji_level: EmojiLevel; active: boolean; created_at: Date; updated_at: Date;
};

function format(row: Row): CreatorPersona {
  return {
    id: row.id, key: row.key, name: row.name, tagline: row.tagline,
    description: row.description, warmth: row.warmth, playfulness: row.playfulness,
    flirtation: row.flirtation, directness: row.directness, humour: row.humour,
    emojiLevel: row.emoji_level, active: row.active,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

export async function ensureCreatorPersonas() {
  await ensureCreatorCanon();
  const values = seeds.flatMap(([key, name, tagline, description, warmth, playfulness, flirtation, directness, humour, emoji]) =>
    [`persona-${key.replaceAll("_", "-")}`, prototypeCreatorId, key, name, tagline, description,
      warmth, playfulness, flirtation, directness, humour, emoji]);
  const placeholders = seeds.map((_, index) =>
    `(${Array.from({ length: 12 }, (_, column) => `$${index * 12 + column + 1}`).join(", ")})`);
  await getDb().query(
    `INSERT INTO creator_personas (id, creator_id, key, name, tagline, description,
      warmth, playfulness, flirtation, directness, humour, emoji_level)
     VALUES ${placeholders.join(", ")} ON CONFLICT (creator_id, key) DO NOTHING`,
    values,
  );
}

export async function getCreatorPersonas(): Promise<CreatorPersona[]> {
  await ensureCreatorPersonas();
  const result = await getDb().query<Row>(
    `SELECT * FROM creator_personas WHERE creator_id = $1
     ORDER BY CASE key WHEN 'real_me' THEN 1 WHEN 'midnight_me' THEN 2 ELSE 3 END`,
    [prototypeCreatorId],
  );
  return result.rows.map(format);
}

// Explicitly requested inactive Personas are rejected, not silently substituted.
export async function getActivePersona(key?: PersonaKey) {
  const personas = await getCreatorPersonas();
  return key
    ? personas.find((persona) => persona.key === key && persona.active) ?? null
    : personas.find((persona) => persona.active) ?? null;
}

export async function updateCreatorPersona(key: PersonaKey, edit: PersonaEdit) {
  await ensureCreatorPersonas();
  const client: PoolClient = await getDb().connect();
  try {
    await client.query("BEGIN");
    const locked = await client.query<Row>(
      `SELECT * FROM creator_personas WHERE creator_id = $1 ORDER BY key FOR UPDATE`, [prototypeCreatorId],
    );
    const current = locked.rows.find((row) => row.key === key);
    if (!current) {
      await client.query("ROLLBACK");
      return { persona: null, error: "not_found" as const };
    }
    if (!edit.active && current.active && locked.rows.filter((row) => row.active).length === 1) {
      await client.query("ROLLBACK");
      return { persona: null, error: "last_active" as const };
    }
    const result = await client.query<Row>(
      `UPDATE creator_personas SET name=$1, tagline=$2, description=$3,
       warmth=$4, playfulness=$5, flirtation=$6, directness=$7, humour=$8,
       emoji_level=$9, active=$10, updated_at=now()
       WHERE creator_id=$11 AND key=$12 RETURNING *`,
      [edit.name, edit.tagline, edit.description, edit.warmth, edit.playfulness,
        edit.flirtation, edit.directness, edit.humour, edit.emojiLevel, edit.active,
        prototypeCreatorId, key],
    );
    await client.query("COMMIT");
    return { persona: format(result.rows[0]), error: null };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}