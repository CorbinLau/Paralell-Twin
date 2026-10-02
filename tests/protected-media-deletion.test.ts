import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  deleteProtectedMediaWithRevocationFirst,
  type ProtectedMediaDeletionDependencies,
} from "../lib/protectedMediaDeletion";

type DeletionState = {
  contentExists: boolean;
  deletionRequested: boolean;
  published: boolean;
  metadataExists: boolean;
  storageObjectExists: boolean;
};

function deletionFixture(protectedMedia = true) {
  const state: DeletionState = {
    contentExists: true,
    deletionRequested: false,
    published: true,
    metadataExists: protectedMedia,
    storageObjectExists: protectedMedia,
  };
  const events: string[] = [];
  let storageFails = false;
  let finalDeleteFails = false;
  const dependencies: ProtectedMediaDeletionDependencies = {
    persistDeletionIntent: async () => {
      events.push("intent");
      if (!state.contentExists) return null;
      state.deletionRequested = true;
      state.published = false;
      return { storageObjectKey: protectedMedia ? "protected-creator-content/media.png" : null };
    },
    deleteStorageObject: async () => {
      events.push("storage");
      if (storageFails) return false;
      state.storageObjectExists = false;
      return true;
    },
    deleteContentRow: async () => {
      events.push("content");
      if (finalDeleteFails) throw new Error("final database cleanup failed");
      state.contentExists = false;
      state.metadataExists = false;
    },
  };
  return {
    state,
    events,
    dependencies,
    setStorageFails(value: boolean) { storageFails = value; },
    setFinalDeleteFails(value: boolean) { finalDeleteFails = value; },
  };
}

test("durable deletion intent completes before physical storage deletion", async () => {
  const fixture = deletionFixture();

  const result = await deleteProtectedMediaWithRevocationFirst(fixture.dependencies);

  assert.deepEqual(result, { status: "deleted" });
  assert.deepEqual(fixture.events, ["intent", "storage", "content"]);
  assert.equal(fixture.state.contentExists, false);
  assert.equal(fixture.state.metadataExists, false);
  assert.equal(fixture.state.storageObjectExists, false);
});

test("failed deletion-intent persistence never touches storage", async () => {
  const events: string[] = [];

  await assert.rejects(deleteProtectedMediaWithRevocationFirst({
    persistDeletionIntent: async () => {
      events.push("intent");
      throw new Error("transaction failed");
    },
    deleteStorageObject: async () => {
      events.push("storage");
      return true;
    },
    deleteContentRow: async () => {
      events.push("content");
    },
  }), /transaction failed/);

  assert.deepEqual(events, ["intent"]);
});

test("storage failure preserves revoked content, metadata, and retry information", async () => {
  const fixture = deletionFixture();
  fixture.setStorageFails(true);

  const result = await deleteProtectedMediaWithRevocationFirst(fixture.dependencies);

  assert.deepEqual(result, { status: "storage_failed", retryable: true });
  assert.equal(fixture.state.deletionRequested, true);
  assert.equal(fixture.state.published, false);
  assert.equal(fixture.state.contentExists, true);
  assert.equal(fixture.state.metadataExists, true);
  assert.equal(fixture.state.storageObjectExists, true);
  assert.deepEqual(fixture.events, ["intent", "storage"]);
});

test("retry after storage failure resumes cleanup and completes deletion", async () => {
  const fixture = deletionFixture();
  fixture.setStorageFails(true);
  assert.equal((await deleteProtectedMediaWithRevocationFirst(fixture.dependencies)).status, "storage_failed");

  fixture.setStorageFails(false);
  const result = await deleteProtectedMediaWithRevocationFirst(fixture.dependencies);

  assert.deepEqual(result, { status: "deleted" });
  assert.equal(fixture.state.contentExists, false);
  assert.equal(fixture.state.metadataExists, false);
  assert.equal(fixture.state.storageObjectExists, false);
});

test("an already-missing storage object still permits final database cleanup", async () => {
  const fixture = deletionFixture();
  fixture.state.storageObjectExists = false;

  const result = await deleteProtectedMediaWithRevocationFirst(fixture.dependencies);

  assert.deepEqual(result, { status: "deleted" });
  assert.equal(fixture.state.contentExists, false);
  assert.equal(fixture.state.metadataExists, false);
});

test("final database failure leaves the item revoked and a repeat can finish", async () => {
  const fixture = deletionFixture();
  fixture.setFinalDeleteFails(true);

  await assert.rejects(
    deleteProtectedMediaWithRevocationFirst(fixture.dependencies),
    /final database cleanup failed/,
  );
  assert.equal(fixture.state.deletionRequested, true);
  assert.equal(fixture.state.published, false);
  assert.equal(fixture.state.contentExists, true);
  assert.equal(fixture.state.metadataExists, true);
  assert.equal(fixture.state.storageObjectExists, false);

  fixture.setFinalDeleteFails(false);
  assert.deepEqual(await deleteProtectedMediaWithRevocationFirst(fixture.dependencies), { status: "deleted" });
  assert.equal(fixture.state.contentExists, false);
  assert.equal(fixture.state.metadataExists, false);
});

test("legacy content without protected storage uses the same monotonic database lifecycle", async () => {
  const fixture = deletionFixture(false);

  const result = await deleteProtectedMediaWithRevocationFirst(fixture.dependencies);

  assert.deepEqual(result, { status: "deleted" });
  assert.deepEqual(fixture.events, ["intent", "content"]);
  assert.equal(fixture.state.contentExists, false);
});

test("concurrent deletion attempts converge without restoring access", async () => {
  const fixture = deletionFixture();

  const results = await Promise.all([
    deleteProtectedMediaWithRevocationFirst(fixture.dependencies),
    deleteProtectedMediaWithRevocationFirst(fixture.dependencies),
  ]);

  assert.deepEqual(results, [{ status: "deleted" }, { status: "deleted" }]);
  assert.equal(fixture.state.deletionRequested, true);
  assert.equal(fixture.state.published, false);
  assert.equal(fixture.state.contentExists, false);
  assert.equal(fixture.state.metadataExists, false);
  assert.equal(fixture.state.storageObjectExists, false);
});

test("route, schema, PATCH, projection, and tenant guards encode the approved lifecycle", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/creator-platform/content/[id]/route.ts"), "utf8");
  const deleteRoute = route.slice(route.indexOf("export async function DELETE"));
  const mediaRoute = readFileSync(resolve(process.cwd(), "app/api/media/[mediaId]/route.ts"), "utf8");
  const publicRoute = readFileSync(resolve(process.cwd(), "app/api/creator-platform/public/[slug]/route.ts"), "utf8");
  const schema = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8");
  const migration = readFileSync(resolve(process.cwd(), "db/migrations/007_creator_content_monotonic_delete.sql"), "utf8");

  assert.ok(deleteRoute.indexOf("requireCreator()") < deleteRoute.indexOf("deleteProtectedMediaWithRevocationFirst"));
  assert.match(route, /WHERE i\.id = \$1 AND i\.creator_id = \$2[\s\S]*FOR UPDATE OF i/);
  assert.match(route, /deletion_requested_at = COALESCE\(deletion_requested_at, now\(\)\)/);
  assert.match(route, /publication_state = 'DRAFT'/);
  assert.match(route, /routing_status = 'INACTIVE'/);
  assert.match(route, /ignoreNotFound: true/);
  assert.match(route, /WHERE id=\$14 AND creator_id=\$15 AND deletion_requested_at IS NULL/);
  assert.match(route, /deletion_requested_at !== null/);
  const mediaStore = readFileSync(resolve(process.cwd(), "lib/protectedMediaAccessStore.ts"), "utf8");
  assert.match(mediaRoute, /getProtectedMediaRecord\(mediaId\)/);
  assert.match(mediaStore, /ci\.deletion_requested_at/);
  assert.match(publicRoute, /i\.deletion_requested_at IS NULL/);
  assert.match(schema, /deletion_requested_at timestamptz/);
  assert.match(schema, /REFERENCES creator_content_items \(id, creator_id\) ON DELETE CASCADE/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz/);
});
