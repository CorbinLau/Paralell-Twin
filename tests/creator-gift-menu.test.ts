import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { CREATOR_GIFT_OPTIONS } from "../lib/creatorGifts";
import {
  activeCreatorGiftOptions,
  createDefaultCreatorGiftMenu,
  normalizeCreatorGiftContextTag,
  selectContextualCreatorGift,
  validateCreatorGiftSendPayload,
  validateCreatorGiftMenuItems,
  validateCreatorGiftMenuPayload,
  type CreatorGiftMenuInputItem,
} from "../lib/creatorGiftMenuModel";
import { getCreatorGiftMenu, replaceCreatorGiftMenuItems } from "../lib/creatorGiftMenuStore";
import { recordCreatorGiftEvent } from "../lib/creatorGiftEventStore";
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

test("optional Gift context tags normalize safely and support just-because as a normal option", () => {
  assert.deepEqual(
    [" just because ", "CAFÉ", "late_night", "just because"].map(normalizeCreatorGiftContextTag),
    ["just-because", "cafe", "late-night", "just-because"],
  );
  const neutralGift = validateCreatorGiftMenuItems([
    gift("little-something", {
      label: "A little something",
      emoji: "✨",
      amountCents: 500,
      contextTags: ["just-because"],
    }),
  ]);
  assert.equal(neutralGift.ok, true);
  if (neutralGift.ok) {
    assert.deepEqual(neutralGift.items[0].contextTags, ["just-because"]);
    assert.deepEqual(activeCreatorGiftOptions([
      { ...neutralGift.items[0], currency: "USD", displayOrder: 0 },
    ]), [{
      id: "little-something",
      label: "A little something",
      emoji: "✨",
      amountCents: 500,
      currency: "USD",
    }]);
  }
  assert.equal(
    validateCreatorGiftMenuItems([
      gift("too-many-tags", { contextTags: ["one", "two", "three", "four", "five", "six"] }),
    ]).ok,
    false,
  );
  assert.equal(validateCreatorGiftMenuItems([gift("unsafe-tag", { contextTags: ["---"] })]).ok, false);
  assert.equal(validateCreatorGiftMenuItems([{ ...gift("null-tags"), contextTags: null }]).ok, false);
});

test("Gift send payload accepts optional context but rejects client price changes", () => {
  const idempotencyKey = "00000000-0000-4000-8000-000000000001";
  assert.deepEqual(
    validateCreatorGiftSendPayload({
      slug: "sample-creator",
      giftId: "little-something",
      idempotencyKey,
      sourceSurface: "relationship_home",
      contextTag: " Just Because ",
    }),
    {
      ok: true,
      payload: {
        slug: "sample-creator",
        giftId: "little-something",
        idempotencyKey,
        sourceSurface: "relationship_home",
        contextTag: "just-because",
      },
    },
  );
  assert.equal(
    validateCreatorGiftSendPayload({ slug: "sample-creator", giftId: "little-something", idempotencyKey }).ok,
    true,
  );
  assert.deepEqual(
    validateCreatorGiftSendPayload({ slug: "sample-creator", giftId: "little-something" }),
    { ok: false, error: "Gift idempotency key is required." },
  );
  assert.deepEqual(
    validateCreatorGiftSendPayload({
      slug: "sample-creator",
      giftId: "little-something",
      idempotencyKey: "not-a-uuid",
    }),
    { ok: false, error: "Gift idempotency key is invalid." },
  );
  assert.equal(
    validateCreatorGiftSendPayload({
      slug: "sample-creator",
      giftId: "little-something",
      idempotencyKey,
      amountCents: 1,
    }).ok,
    false,
  );
});

test("contextual Gift selection stays owner-scoped, active, price-authoritative, and non-targeting", () => {
  const items = [
    { ...gift("neutral", { contextTags: ["just-because"] }), currency: "USD" as const, displayOrder: 0 },
    { ...gift("inactive", { active: false }), currency: "USD" as const, displayOrder: 1 },
  ];
  const selection = selectContextualCreatorGift({
    creatorId: "creator-a",
    menuCreatorId: "creator-a",
    items,
    giftId: "neutral",
    contextTag: "Just Because",
    selectionBasis: "neutral_explicit_context",
  });
  assert.equal(selection.ok, true);
  if (selection.ok) {
    assert.equal(selection.gift.amountCents, 725);
    assert.equal(selection.contextTag, "just-because");
    assert.equal(selection.creatorAskedClaim, false);
  }
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a",
      menuCreatorId: "creator-a",
      items: [
        { ...gift("vulnerability", { contextTags: ["loneliness"] }), currency: "USD", displayOrder: 0 },
      ],
      giftId: "vulnerability",
      contextTag: "loneliness",
      selectionBasis: "neutral_explicit_context",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-b", items, giftId: "neutral",
      selectionBasis: "user_selected",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-a", items, giftId: "invented",
      selectionBasis: "user_selected",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-a", items, giftId: "inactive",
      selectionBasis: "user_selected",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-a", items, giftId: "neutral",
      amountCents: 500, selectionBasis: "user_selected",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-a", items, giftId: "neutral",
      selectionBasis: "emotional_vulnerability",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-a", items, giftId: "neutral",
      creatorAskedClaim: true, selectionBasis: "user_selected",
    }).ok,
    false,
  );
  assert.equal(
    selectContextualCreatorGift({
      creatorId: "creator-a", menuCreatorId: "creator-a", items, giftId: "neutral",
      creatorAskedClaim: true,
      humanCreatorEvidence: { source: "human_creator", evidenceId: "creator-confirmation-1" },
      selectionBasis: "user_selected",
    }).ok,
    true,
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
  const subscriberId = `gift-menu-subscriber-${randomUUID()}`;
  const itemsA = [
    gift("moonlight", { contextTags: ["coffee", "late-night", "just-because"] }),
    gift("starlight", { active: false, amountCents: 1000 }),
  ];
  const itemsB = [gift("coffee-alt", { label: "Tea", emoji: "🍵", amountCents: 450 })];
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO creators (id, display_name) VALUES ($1, 'Gift Menu Test A'), ($2, 'Gift Menu Test B')",
      [creatorA, creatorB],
    );
    await client.query(
      "INSERT INTO subscribers (id, display_name) VALUES ($1, 'Gift Menu Test Subscriber')",
      [subscriberId],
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
    assert.deepEqual(savedA.items[0].contextTags, ["coffee", "late-night", "just-because"]);
    assert.deepEqual(savedA.items[1].contextTags, []);
    assert.deepEqual(activeCreatorGiftOptions(savedA.items).map((item) => item.id), ["moonlight"]);
    assert.equal(stillDefaultB.hasCustomMenu, false);
    assert.deepEqual(stillDefaultB.items, createDefaultCreatorGiftMenu());

    const giftEventId = randomUUID();
    await recordCreatorGiftEvent(client, {
      id: giftEventId,
      idempotencyKey: randomUUID(),
      creatorId: creatorA,
      subscriberId,
      relationshipId: null,
      giftItemId: "moonlight",
      giftLabel: "Moonlight",
      amountCents: 725,
      currency: "USD",
      sourceSurface: "relationship_home",
      contextTag: "coffee",
      campaignId: null,
      campaignSlug: null,
    });
    const giftEvent = await client.query(
      `SELECT gift_item_id, gift_label_snapshot, amount_cents, source_surface, context_tag,
              campaign_id, campaign_slug_snapshot
       FROM gift_events WHERE id = $1`,
      [giftEventId],
    );
    assert.deepEqual(giftEvent.rows[0], {
      gift_item_id: "moonlight",
      gift_label_snapshot: "Moonlight",
      amount_cents: 725,
      source_surface: "relationship_home",
      context_tag: "coffee",
      campaign_id: null,
      campaign_slug_snapshot: null,
    });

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

test("Gift event snapshots supplied source and campaign context, and permits absent context", async () => {
  const writes: Array<{ sql: string; values: unknown[] }> = [];
  const fakeDb = {
    query: async (sql: string, values: unknown[] = []) => {
      writes.push({ sql, values });
      return { rows: [] };
    },
  };
  const baseEvent = {
    id: randomUUID(),
    idempotencyKey: randomUUID(),
    creatorId: "creator-a",
    subscriberId: "subscriber-a",
    relationshipId: "relationship-a",
    giftItemId: "little-something",
    giftLabel: "A little something",
    amountCents: 500,
    currency: "USD" as const,
  };

  await recordCreatorGiftEvent(fakeDb as never, {
    ...baseEvent,
    sourceSurface: "relationship_home",
    contextTag: "just-because",
    campaignId: "00000000-0000-4000-8000-000000000001",
    campaignSlug: "spring-thanks",
  });
  await recordCreatorGiftEvent(fakeDb as never, {
    ...baseEvent,
    id: randomUUID(),
    idempotencyKey: randomUUID(),
    relationshipId: null,
    sourceSurface: null,
    contextTag: null,
    campaignId: null,
    campaignSlug: null,
  });

  assert.equal(writes.length, 2);
  assert.ok(writes.every(({ sql }) => /INSERT INTO gift_events/.test(sql)));
  assert.match(writes[0].sql, /gift_item_id, gift_label_snapshot, source_surface, context_tag, campaign_id/);
  assert.match(writes[0].sql, /ON CONFLICT \(subscriber_id, idempotency_key\)/);
  assert.deepEqual(writes[0].values.slice(7, 12), [
    "A little something",
    "relationship_home",
    "just-because",
    "00000000-0000-4000-8000-000000000001",
    "spring-thanks",
  ]);
  assert.equal(writes[0].values[12], baseEvent.idempotencyKey);
  assert.deepEqual(writes[1].values.slice(7, 12), ["A little something", null, null, null, null]);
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
