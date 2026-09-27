import assert from "node:assert/strict";
import test from "node:test";
import { getCreatorMessageClusterPositions } from "../lib/conversationClusters";

type TestMessage = {
  id: string;
  sender: "them" | "me" | "system";
  source?: "human" | "twin";
  text: string;
};

function mia(id: string, source: "human" | "twin"): TestMessage {
  return { id, sender: "them", source, text: `Message ${id}` };
}

function subscriber(id: string): TestMessage {
  return { id, sender: "me", source: "human", text: `Message ${id}` };
}

test("adjacent Twin Mia messages share one cluster", () => {
  assert.deepEqual(
    getCreatorMessageClusterPositions([mia("twin-1", "twin"), mia("twin-2", "twin")]),
    ["start", "end"],
  );
});

test("adjacent human Creator messages share one cluster", () => {
  assert.deepEqual(
    getCreatorMessageClusterPositions([mia("human-1", "human"), mia("human-2", "human")]),
    ["start", "end"],
  );
});

test("Twin to human source change starts separate clusters", () => {
  assert.deepEqual(
    getCreatorMessageClusterPositions([mia("twin", "twin"), mia("human", "human")]),
    ["single", "single"],
  );
});

test("human to Twin source change starts separate clusters", () => {
  assert.deepEqual(
    getCreatorMessageClusterPositions([mia("human", "human"), mia("twin", "twin")]),
    ["single", "single"],
  );
});

test("Subscriber messages terminate Mia clusters", () => {
  assert.deepEqual(
    getCreatorMessageClusterPositions([
      mia("twin-before", "twin"),
      subscriber("subscriber"),
      mia("twin-after", "twin"),
    ]),
    ["single", null, "single"],
  );
});

test("missing Creator source is not inferred or grouped", () => {
  const missingSource: TestMessage = { id: "unknown", sender: "them", text: "Unknown source" };

  assert.deepEqual(
    getCreatorMessageClusterPositions([
      mia("twin-before", "twin"),
      missingSource,
      mia("twin-after", "twin"),
    ]),
    ["single", null, "single"],
  );
});

test("system/platform entries terminate Mia clusters", () => {
  const systemMessage: TestMessage = {
    id: "system",
    sender: "system",
    text: "Platform event",
  };

  assert.deepEqual(
    getCreatorMessageClusterPositions([
      mia("twin-before", "twin"),
      systemMessage,
      mia("twin-after", "twin"),
    ]),
    ["single", null, "single"],
  );
});

test("clustering preserves message order, references, and records", () => {
  const messages = [
    mia("twin-1", "twin"),
    mia("twin-2", "twin"),
    subscriber("subscriber"),
    mia("human-1", "human"),
  ] as const;
  const before = structuredClone(messages);
  const originalReferences = [...messages];

  const positions = getCreatorMessageClusterPositions(messages);

  assert.deepEqual(positions, ["start", "end", null, "single"]);
  assert.deepEqual(messages, before);
  assert.deepEqual(messages.map((message) => message.id), [
    "twin-1",
    "twin-2",
    "subscriber",
    "human-1",
  ]);
  messages.forEach((message, index) => {
    assert.strictEqual(message, originalReferences[index]);
  });
});