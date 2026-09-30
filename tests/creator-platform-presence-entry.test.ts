import test from "node:test";
import assert from "node:assert/strict";
import { AccessError, requireCreatorForUser } from "../lib/actor";
import {
  creatorPlatformNavigationFor,
  creatorPlatformPresenceDescription,
} from "../lib/creatorPlatformNavigation";
import { mapCreatorPresenceSettings } from "../lib/creatorPresenceSettings";
import {
  presenceCheckInLabel,
  presenceRhythmLabel,
  presenceRhythmOptions,
  presenceSupportingCopy,
} from "../lib/creatorPresencePresentation";

test("Creator Studio navigation exposes the major Creator tools", () => {
  const creatorNavigation = creatorPlatformNavigationFor("creator");
  const presenceEntry = creatorNavigation.find((item) => item.href === "/creator/presence");

  assert.deepEqual(presenceEntry, {
    href: "/creator/presence",
    label: "Presence",
  });
  assert.deepEqual(creatorNavigation.map((item) => [item.label, item.href]), [
    ["Overview", "/creator/dashboard"],
    ["Audience", "/creator/platform"],
    ["Create & upload", "/creator/content"],
    ["Profile", "/creator/profile"],
    ["Twin", "/creator/twin"],
    ["Presence", "/creator/presence"],
    ["Creator Treat", "/creator/treat"],
    ["Gifts", "/creator/gifts"],
    ["Preview", "/creator/preview"],
    ["Relationship Brain · Lab", "/creator/brain"],
  ]);
  assert.equal(creatorPlatformPresenceDescription, presenceSupportingCopy);
  assert.equal(
    creatorPlatformNavigationFor("subscriber").some((item) => item.href === "/creator/presence"),
    false,
  );
});

test("Presence wording changes only labels, preserving stored values and safe defaults", () => {
  assert.equal(presenceCheckInLabel, "Let my Twin check in when it makes sense");
  assert.equal(presenceRhythmLabel, "Presence rhythm");
  assert.deepEqual(presenceRhythmOptions, [
    { value: "QUIET", label: "Quiet" },
    { value: "NORMAL", label: "Balanced" },
    { value: "CLOSE", label: "More present" },
  ]);
  assert.deepEqual(mapCreatorPresenceSettings(undefined), {
    proactivePresenceEnabled: false,
    intensity: "NORMAL",
    quietWindows: [],
    timezoneName: "UTC",
    flirtingPermitted: false,
    suggestiveMediaPermitted: false,
    syntheticVoicePermitted: false,
  });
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