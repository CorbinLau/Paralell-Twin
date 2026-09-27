import type { Pool } from "pg";
import { getDb } from "./db";
import {
  createDefaultCreatorGiftMenu,
  validateCreatorGiftMenuItems,
  type CreatorGiftMenuInputItem,
  type CreatorGiftMenuItem,
} from "./creatorGiftMenuModel";

type GiftMenuQueryable = Pick<Pool, "query">;

type CreatorGiftMenuRow = {
  item_id: string;
  label: string;
  emoji: string;
  amount_cents: number | string;
  active: boolean;
  display_order: number | string;
  context_tags: string[] | null;
};

export type CreatorGiftMenu = {
  items: CreatorGiftMenuItem[];
  hasCustomMenu: boolean;
};

export async function getCreatorGiftMenu(
  creatorId: string,
  db: GiftMenuQueryable = getDb(),
): Promise<CreatorGiftMenu> {
  const result = await db.query<CreatorGiftMenuRow>(
    `SELECT item_id, label, emoji, amount_cents, active, display_order, context_tags
     FROM creator_gift_menu_items
     WHERE creator_id = $1
     ORDER BY display_order, item_id`,
    [creatorId],
  );
  if (result.rows.length === 0) {
    return { items: createDefaultCreatorGiftMenu(), hasCustomMenu: false };
  }

  return {
    hasCustomMenu: true,
    items: result.rows.map((row) => ({
      id: row.item_id,
      label: row.label,
      emoji: row.emoji,
      amountCents: Number(row.amount_cents),
      currency: "USD",
      active: row.active,
      displayOrder: Number(row.display_order),
      contextTags: row.context_tags ?? [],
    })),
  };
}

export async function replaceCreatorGiftMenuItems(
  creatorId: string,
  items: readonly CreatorGiftMenuInputItem[],
  db: GiftMenuQueryable,
): Promise<void> {
  const validation = validateCreatorGiftMenuItems(items);
  if (!validation.ok) throw new Error(validation.error);

  const creator = await db.query<{ id: string }>(
    "SELECT id FROM creators WHERE id = $1 FOR UPDATE",
    [creatorId],
  );
  if (creator.rows.length === 0) throw new Error("Creator profile not found.");

  await db.query(
    "DELETE FROM creator_gift_menu_items WHERE creator_id = $1",
    [creatorId],
  );
  for (const [displayOrder, item] of validation.items.entries()) {
    await db.query(
      `INSERT INTO creator_gift_menu_items
        (creator_id, item_id, label, emoji, amount_cents, active, display_order, context_tags, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())`,
      [
        creatorId, item.id, item.label, item.emoji, item.amountCents, item.active,
        displayOrder, item.contextTags ?? [],
      ],
    );
  }
}