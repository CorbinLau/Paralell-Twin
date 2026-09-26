import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { requireCreatorForUser } from "../lib/actor";
import { getDb } from "../lib/db";
import {
  getCreatorPresenceSettings,
  saveCreatorPresenceSettings,
} from "../lib/creatorPresenceSettings";

const dbAvailable = Boolean(process.env.DATABASE_URL);

test("authenticated Creator presence gate round-trips in both directions without changing timezone or permissions", {
  skip: !dbAvailable
    ? "DATABASE_URL is not configured; database round-trip fixture is unavailable"
    : false,
}, async () => {
  const db = getDb();
  const client = await db.connect();
  const suffix = randomUUID();
  const creatorId = `test-presence-creator-${suffix}`;
  const authUserId = `test-presence-auth-${suffix}`;
  let transactionOpen = false;

  try {
    await client.query("BEGIN");
    transactionOpen = true;
    await client.query(
      "INSERT INTO creators (id, display_name, slug) VALUES ($1, 'Presence Test Creator', $2)",
      [creatorId, `presence-test-${suffix}`],
    );
    await client.query(
      "INSERT INTO account_links (auth_user_id, creator_id) VALUES ($1, $2)",
      [authUserId, creatorId],
    );
    const settingsBeforeLoad = await client.query(
      "SELECT creator_id FROM creator_presence_settings WHERE creator_id = $1",
      [creatorId],
    );
    assert.equal(settingsBeforeLoad.rows.length, 0);

    const authenticatedCreator = await requireCreatorForUser(authUserId, client);
    assert.equal(authenticatedCreator.creatorId, creatorId);

    const defaults = await getCreatorPresenceSettings(authenticatedCreator.creatorId, client);
    assert.equal(defaults.proactivePresenceEnabled, false);
    const settingsAfterLoad = await client.query(
      "SELECT creator_id FROM creator_presence_settings WHERE creator_id = $1",
      [creatorId],
    );
    assert.equal(settingsAfterLoad.rows.length, 0);

    const initial = {
      ...defaults,
      timezoneName: "Australia/Sydney",
      quietWindows: [{ start: "22:00", end: "07:00" }],
      flirtingPermitted: true,
      suggestiveMediaPermitted: false,
      syntheticVoicePermitted: true,
    };
    await saveCreatorPresenceSettings(authenticatedCreator.creatorId, initial, client);
    assert.deepEqual(await getCreatorPresenceSettings(authenticatedCreator.creatorId, client), initial);

    await saveCreatorPresenceSettings(
      authenticatedCreator.creatorId,
      { ...initial, proactivePresenceEnabled: true },
      client,
    );
    const enabledAfterFreshLoad = await getCreatorPresenceSettings(authenticatedCreator.creatorId, client);
    assert.equal(enabledAfterFreshLoad.proactivePresenceEnabled, true);
    assert.equal(enabledAfterFreshLoad.timezoneName, "Australia/Sydney");
    assert.deepEqual(enabledAfterFreshLoad.quietWindows, [{ start: "22:00", end: "07:00" }]);
    assert.equal(enabledAfterFreshLoad.flirtingPermitted, true);
    assert.equal(enabledAfterFreshLoad.suggestiveMediaPermitted, false);
    assert.equal(enabledAfterFreshLoad.syntheticVoicePermitted, true);

    await saveCreatorPresenceSettings(
      authenticatedCreator.creatorId,
      { ...enabledAfterFreshLoad, proactivePresenceEnabled: false },
      client,
    );
    const disabledAfterFreshLoad = await getCreatorPresenceSettings(authenticatedCreator.creatorId, client);
    assert.equal(disabledAfterFreshLoad.proactivePresenceEnabled, false);
    assert.equal(disabledAfterFreshLoad.timezoneName, "Australia/Sydney");
    assert.equal(disabledAfterFreshLoad.flirtingPermitted, true);
    assert.equal(disabledAfterFreshLoad.suggestiveMediaPermitted, false);
    assert.equal(disabledAfterFreshLoad.syntheticVoicePermitted, true);
  } finally {
    if (transactionOpen) await client.query("ROLLBACK");
    client.release();
  }
});