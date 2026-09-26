import test from "node:test";
import assert from "node:assert/strict";
import { persistedSubscriberIdForCommercialEvent } from "../lib/creatorCommercialEvents";

test("public commercial events omit synthetic development-preview subscriber IDs", () => {
  assert.equal(
    persistedSubscriberIdForCommercialEvent({
      subscriberId: "platform-dev-subscriber-preview",
      developmentPreview: true,
    }),
    null,
  );
});

test("public commercial events retain persisted linked subscriber IDs", () => {
  assert.equal(
    persistedSubscriberIdForCommercialEvent({
      subscriberId: "subscriber-linked",
      developmentPreview: false,
    }),
    "subscriber-linked",
  );
});

test("anonymous public commercial events have no subscriber ID", () => {
  assert.equal(persistedSubscriberIdForCommercialEvent(null), null);
});