import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { CREATOR_GIFT_OPTIONS } from "../lib/creatorGifts";
import {
  activeCreatorGiftOptions,
  createDefaultCreatorGiftMenu,
  validateCreatorGiftMenuItems,
  validateCreatorGiftMenuPayload,
  type CreatorGiftMenuInputItem,
} from "../lib/creatorGiftMenuModel";
import { getCreatorGiftMenu, replaceCreatorGiftMenuItems } from "../lib/creatorGiftMenuStore";
import {
  mapCreatorPreview,
  mapCreatorPublicProfile,
  type CreatorPublicProfilePayload,
} from "../lib/relationshipProfile";
import { getDb } from "../lib/db";

function gift(id: string, overrides: Partial<CreatorGiftMenuInputItem> = {}): CreatorGiftMenuInputItem {
  return {
    id,
    label: "Moonlight",
    emoji: "🌙",
    amountCents: 725,
    active: true,
    ...overrides,
  };
}

test("unconfigured Creators keep Coffee and Flowers as the fallback menu", () => {
  const defaults = createDefaultCreatorGiftMenu();
  assert.deepEqual(
    defaults.map(({ id, label, emoji, amountCents, currency, active }) =>
      ({ id, label, emoji, amountCents, currency, active })),
    CREATOR_GIFT_OPTIONS.map((item) => ({ ...item, active: true })),
  );
  assert.deepEqual(activeCreatorGiftOptions(defaults), CREATOR_GIFT_OPTIONS);
});

test("Gift menu validation enforces item, active, ID, and USD price limits", () => {
  assert.equal(validateCreatorGiftMenuItems([gift("one")]).ok, true);
  assert.deepEqual(validateCreatorGiftMenuItems([gift("one", { active: false })]).ok, false);
  assert.deepEqual(validateCreatorGiftMenuItems([gift("one", { amountCents: 99 })]).ok, false);
  assert.deepEqual(validateCreatorGiftMenuItems([gift("one", { amountCents: 10_001 })]).ok, false);
  assert.deepEqual(validateCreatorGiftMenuItems([gift("one", { amountCents: 101.5 })]).ok, false);
  assert.deepEqual(validateCreatorGiftMenuItems([gift("one"), gift("one")]).ok, false);
  assert.equal(
    validateCreatorGiftMenuItems([
      ...Array.from({ length: 5 }, (_, index) => gift(`active-${index}`)),
      gift("inactive", { active: false }),
    ]).ok,
    true,
  );
  assert.equal(
    validateCreatorGiftMenuItems(Array.from({ length: 6 }, (_, index) => gift(`active-${index}`))).ok,
    false,
  );
  assert.equal(
    validateCreatorGiftMenuItems(Array.from({ length: 21 }, (_, index) =>
      gift(`saved-${index}`, { active: index === 0 }))).ok,
    false,
  );
});

test("Gift menu payload cannot select a different Creator", () => {
  assert.equal(validateCreatorGiftMenuPayload({ items: [gift("one")] }).ok, true);
  assert.equal(
    validateCreatorGiftMenuPayload({ creatorId: "another-creator", items: [gift("one")] }).ok,
    false,
  );
});

test("inactive Gift menu items are omitted from subscriber-facing options", () => {
  const options = activeCreatorGiftOptions([
    { ...gift("visible"), currency: "USD", displayOrder: 0 },
    { ...gift("hidden", { active: false }), currency: "USD", displayOrder: 1 },
  ]);
  assert.deepEqual(options.map((item) => item.id), ["visible"]);
});

test("public profile and Creator Preview preserve the same Gift menu payload", () => {
  const gifts = [{
    id: "moonlight",
    label: "Moonlight",
    emoji: "🌙",
    amountCents: 725,
    currency: "USD",
  }];
  const publicPayload: CreatorPublicProfilePayload = {
    profile: {
      creatorId: "creator-test",
      displayName: "Creator",
      slug: "creator",
      bio: "",
      shortLine: "",
      presenceLine: "",
      heroMediaReference: null,
    },
    treat: null,
    content: [],
    relationshipStarted: false,
    entitled: false,
    entitlementStatus: "NONE",
    subscribedAt: null,
    developmentPreview: false,
    gifts,
  };
  const previewPayload = {
    profile: { ...publicPayload.profile, publicationStatus: "PUBLISHED" },
    treat: null,
    content: [],
    gifts,
  };
  assert.deepEqual(mapCreatorPublicProfile(publicPayload).gifts, gifts);
  assert.deepEqual(mapCreatorPreview(previewPayload, "FREE").gifts, gifts);
});

test("Creator Gift menu persistence is Creator-scoped and preserves fallback for other Creators", {
  skip: !process.env.DATABASE_URL,
}, async () => {
  const client = await getDb().connect();
  const creatorA = `gift-menu-test-${randomUUID()}`;
  const creatorB = `gift-menu-test-${randomUUID()}`;
  const itemsA = [gift("moonlight"), gift("starlight", { active: false, amountCents: 1000 })];
  const itemsB = [gift("coffee-alt", { label: "Tea", emoji: "🍵", amountCents: 450 })];
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO creators (id, display_name) VALUES ($1, 'Gift Menu Test A'), ($2, 'Gift Menu Test B')",
      [creatorA, creatorB],
    );

    const fallbackA = await getCreatorGiftMenu(creatorA, client);
    const fallbackB = await getCreatorGiftMenu(creatorB, client);
    assert.equal(fallbackA.hasCustomMenu, false);
    assert.deepEqual(fallbackA.items, createDefaultCreatorGiftMenu());
    assert.equal(fallbackB.hasCustomMenu, false);

    await replaceCreatorGiftMenuItems(creatorA, itemsA, client);
    const savedA = await getCreatorGiftMenu(creatorA, client);
    const stillDefaultB = await getCreatorGiftMenu(creatorB, client);
    assert.equal(savedA.hasCustomMenu, true);
    assert.deepEqual(savedA.items.map((item) => item.id), ["moonlight", "starlight"]);
    assert.deepEqual(activeCreatorGiftOptions(savedA.items).map((item) => item.id), ["moonlight"]);
    assert.equal(stillDefaultB.hasCustomMenu, false);
    assert.deepEqual(stillDefaultB.items, createDefaultCreatorGiftMenu());

    await replaceCreatorGiftMenuItems(creatorB, itemsB, client);
    assert.deepEqual(
      (await getCreatorGiftMenu(creatorA, client)).items.map((item) => item.id),
      ["moonlight", "starlight"],
    );
    assert.deepEqual(
      (await getCreatorGiftMenu(creatorB, client)).items.map((item) => item.id),
      ["coffee-alt"],
    );
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    client.release();
  }
});

test("Gift menu writes do not issue relationship or sentiment mutations", async () => {
  const statements: string[] = [];
  const fakeDb = {
    query: async (statement: string) => {
      statements.push(statement);
      return { rows: [{ id: "creator-test" }] };
    },
  };
  await replaceCreatorGiftMenuItems("creator-test", [gift("moonlight")], fakeDb as never);
  assert.ok(statements.some((statement) => statement.includes("creator_gift_menu_items")));
  assert.ok(statements.every((statement) => !/relationship|sentiment|presence|treat|promotion/i.test(statement)));
});