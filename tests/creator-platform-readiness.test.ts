import test from "node:test";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { isConversationReady } from "../lib/creatorPlatform";

const databaseUrl = process.env.DATABASE_URL;

test("Mira's development Creator has a valid active default Persona and is conversation-ready", {
  skip: !databaseUrl,
}, async () => {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const result = await pool.query<{
      slug: string;
      publication_status: string;
      key: string;
      name: string;
      tagline: string;
      description: string;
      warmth: number;
      playfulness: number;
      flirtation: number;
      directness: number;
      humour: number;
      emoji_level: string;
      active: boolean;
    }>(
      `SELECT c.slug, p.publication_status, persona.key, persona.name,
              persona.tagline, persona.description, persona.warmth,
              persona.playfulness, persona.flirtation, persona.directness,
              persona.humour, persona.emoji_level, persona.active
       FROM creators c
       JOIN creator_profiles p ON p.creator_id = c.id
       JOIN creator_personas persona ON persona.creator_id = c.id
       WHERE c.id = $1 AND persona.key = 'real_me' AND persona.active = true`,
      ["platform-review-creator-a"],
    );
    assert.equal(result.rows.length, 1);
    const persona = result.rows[0]!;
    assert.equal(persona.slug, "sample-mira");
    assert.equal(persona.key, "real_me");
    assert.equal(persona.active, true);
    assert.ok(persona.name.trim());
    assert.equal(typeof persona.tagline, "string");
    assert.equal(typeof persona.description, "string");
    for (const value of [
      persona.warmth, persona.playfulness, persona.flirtation, persona.directness, persona.humour,
    ]) {
      assert.ok(Number.isInteger(value) && value >= 0 && value <= 100);
    }
    assert.ok(["low", "medium", "high"].includes(persona.emoji_level));
    assert.equal(isConversationReady(persona.publication_status, [persona]), true);
  } finally {
    await pool.end();
  }
});