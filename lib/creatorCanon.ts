import type { PoolClient } from "pg";
import { getDb } from "./db";
import { hasCanonConflict } from "./humanMemory";

export const prototypeCreatorId = "creator-emma";
export const canonCategories = ["stable_fact", "like", "dislike", "value", "boundary"] as const;
export type CanonCategory = typeof canonCategories[number];

export type CanonItem = {
  id: string;
  category: CanonCategory;
  content: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type ActiveCreatorCanon = {
  name: string;
  bio: string;
  stableFacts: string[];
  likes: string[];
  dislikes: string[];
  values: string[];
  boundaries: string[];
};

const initialCanon: Array<[string, CanonCategory, string]> = [
  ["emma-quiet-evenings", "stable_fact", "Prefers quiet evenings over nightclubs"],
  ["emma-photography", "stable_fact", "Enjoys photography"],
  ["emma-conversations", "stable_fact", "Likes thoughtful conversations"],
  ["emma-independence", "value", "Values independence"],
  ["emma-promises", "value", "Does not make promises casually"],
  ["emma-boundary-meeting", "boundary", "Twin cannot promise an offline meeting"],
  ["emma-boundary-exclusive", "boundary", "Twin cannot establish an exclusive real-world relationship"],
  ["emma-boundary-money", "boundary", "Twin cannot make financial requests"],
  ["emma-boundary-intentions", "boundary", "Twin cannot claim to know Emma's unrecorded real-world intentions"],
  ["emma-boundary-statements", "boundary", "Twin cannot contradict explicit Creator statements"],
];

// Seed only missing rows; a changed or deactivated item is never reset.
export async function ensureCreatorCanon() {
  const db = getDb();
  await db.query(
    "INSERT INTO creators (id, display_name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING",
    [prototypeCreatorId, "Emma"],
  );
  await db.query(
    "INSERT INTO creator_profiles (creator_id) VALUES ($1) ON CONFLICT (creator_id) DO NOTHING",
    [prototypeCreatorId],
  );
  const values = initialCanon.flatMap(([id, category, content]) => [id, prototypeCreatorId, category, content]);
  const placeholders = initialCanon.map((_, index) =>
    `($${index * 4 + 1}, $${index * 4 + 2}, $${index * 4 + 3}, $${index * 4 + 4})`,
  );
  await db.query(
    `INSERT INTO creator_canon_items (id, creator_id, category, content)
     VALUES ${placeholders.join(", ")} ON CONFLICT (id) DO NOTHING`,
    values,
  );
}

type CanonRow = {
  id: string; category: CanonCategory; content: string; active: boolean;
  created_at: Date; updated_at: Date;
};

function formatItem(row: CanonRow): CanonItem {
  return {
    id: row.id, category: row.category, content: row.content, active: row.active,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  };
}

export async function getCreatorCanonStudio() {
  await ensureCreatorCanon();
  const [profile, items] = await Promise.all([
    getDb().query<{ display_name: string; bio: string }>(
      `SELECT c.display_name, p.bio FROM creators c
       JOIN creator_profiles p ON p.creator_id = c.id WHERE c.id = $1`,
      [prototypeCreatorId],
    ),
    getDb().query<CanonRow>(
      `SELECT id, category, content, active, created_at, updated_at
       FROM creator_canon_items WHERE creator_id = $1
       ORDER BY created_at, id`,
      [prototypeCreatorId],
    ),
  ]);
  if (!profile.rows[0]) throw new Error("Creator Canon profile is missing.");
  return {
    profile: { displayName: profile.rows[0].display_name, bio: profile.rows[0].bio },
    items: items.rows.map(formatItem),
  };
}

export async function getActiveCreatorCanon(): Promise<ActiveCreatorCanon> {
  const { profile, items } = await getCreatorCanonStudio();
  const active = (category: CanonCategory) => items
    .filter((item) => item.active && item.category === category)
    .map((item) => item.content);
  return {
    name: profile.displayName, bio: profile.bio,
    stableFacts: active("stable_fact"), likes: active("like"),
    dislikes: active("dislike"), values: active("value"), boundaries: active("boundary"),
  };
}

export async function updateCreatorProfile(displayName: string, bio: string) {
  await ensureCreatorCanon();
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE creators SET display_name = $1 WHERE id = $2", [displayName, prototypeCreatorId]);
    await client.query("UPDATE creator_profiles SET bio = $1, updated_at = now() WHERE creator_id = $2", [bio, prototypeCreatorId]);
    await reconcileHumanMemoryConflicts(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { displayName, bio };
}

export async function addCreatorCanonItem(id: string, category: CanonCategory, content: string) {
  await ensureCreatorCanon();
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query<CanonRow>(
      `INSERT INTO creator_canon_items (id, creator_id, category, content)
       VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING
       RETURNING id, category, content, active, created_at, updated_at`,
      [id, prototypeCreatorId, category, content],
    );
    let row = inserted.rows[0];
    if (row) {
      await reconcileHumanMemoryConflicts(client);
    } else {
      const previous = await client.query<CanonRow>(
        `SELECT id, category, content, active, created_at, updated_at FROM creator_canon_items
         WHERE id = $1 AND creator_id = $2`, [id, prototypeCreatorId],
      );
      row = previous.rows[0];
      if (!row || row.category !== category || row.content !== content) {
        await client.query("ROLLBACK");
        return null;
      }
    }
    await client.query("COMMIT");
    return formatItem(row);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateCreatorCanonItem(id: string, content: string, active: boolean) {
  await ensureCreatorCanon();
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<CanonRow>(
      `UPDATE creator_canon_items SET content = $1, active = $2, updated_at = now()
       WHERE id = $3 AND creator_id = $4
       RETURNING id, category, content, active, created_at, updated_at`,
      [content, active, id, prototypeCreatorId],
    );
    if (result.rows[0]) await reconcileHumanMemoryConflicts(client);
    await client.query("COMMIT");
    return result.rows[0] ? formatItem(result.rows[0]) : null;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function reconcileHumanMemoryConflicts(client: PoolClient) {
  const [profile, items] = await Promise.all([
    client.query<{ display_name: string; bio: string }>(
      `SELECT c.display_name, p.bio FROM creators c
       JOIN creator_profiles p ON p.creator_id = c.id WHERE c.id = $1`, [prototypeCreatorId],
    ),
    client.query<{ category: CanonCategory; content: string }>(
      `SELECT category, content FROM creator_canon_items WHERE creator_id = $1 AND active = true`,
      [prototypeCreatorId],
    ),
  ]);
  const active = (category: CanonCategory) => items.rows.filter((item) => item.category === category).map((item) => item.content);
  const canon: ActiveCreatorCanon = {
    name: profile.rows[0].display_name, bio: profile.rows[0].bio,
    stableFacts: active("stable_fact"), likes: active("like"), dislikes: active("dislike"),
    values: active("value"), boundaries: active("boundary"),
  };
  const memories = await client.query<{ id: string; content: string }>(
    `SELECT rm.id, rm.content FROM relationship_memories rm
     JOIN relationships r ON r.id = rm.relationship_id
     WHERE r.creator_id = $1 AND rm.review_status = 'clear'`,
    [prototypeCreatorId],
  );
  for (const memory of memories.rows) {
    if (hasCanonConflict(memory.content, canon)) {
      await client.query(
        "UPDATE relationship_memories SET review_status = 'canon_conflict' WHERE id = $1::uuid",
        [memory.id],
      );
    }
  }
}