import test from "node:test";
import assert from "node:assert/strict";
import { AccessError, requireCreatorForUser } from "../lib/actor";
import {
  creatorPlatformNavigationFor,
  creatorPlatformPresenceDescription,
} from "../lib/creatorPlatformNavigation";
import { mapCreatorPresenceSettings } from "../lib/creatorPresenceSettings";

test("Creator Platform navigation exposes the existing Private presence page", () => {
  const creatorNavigation = creatorPlatformNavigationFor("creator");
  const presenceEntry = creatorNavigation.find((item) => item.href === "/creator/presence");

  assert.deepEqual(presenceEntry, {
    href: "/creator/presence",
    label: "Private presence",
  });
  assert.match(
    creatorPlatformPresenceDescription,
    /Allow your Twin to proactively maintain relationship continuity when appropriate/,
  );
  assert.equal(
    creatorPlatformNavigationFor("subscriber").some((item) => item.href === "/creator/presence"),
    false,
  );
});

test("unlinked identities cannot resolve or manage a Creator-owned Presence scope", async () => {
  const creatorByUser = new Map([
    ["owner-a", "creator-a"],
    ["owner-b", "creator-b"],
  ]);
  const db = {
    query: async <T>(_sql: string, values?: unknown[]) => {
      const creatorId = creatorByUser.get(String(values?.[0] ?? ""));
      return { rows: creatorId ? [{ creator_id: creatorId } as unknown as T] : [] };
    },
  };

  assert.deepEqual(await requireCreatorForUser("owner-a", db), { creatorId: "creator-a" });
  assert.deepEqual(await requireCreatorForUser("owner-b", db), { creatorId: "creator-b" });
  await assert.rejects(
    requireCreatorForUser("unlinked-user", db),
    (error: unknown) => error instanceof AccessError && error.status === 403,
  );
});

test("missing Creator Presence settings resolve to proactive Presence off", () => {
  assert.equal(mapCreatorPresenceSettings(undefined).proactivePresenceEnabled, false);
});