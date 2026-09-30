import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { persistChatExchangeWithRecovery } from "../lib/chatDurability";

test("successful RED persistence remains a committed exchange without retry", async () => {
  const exchange = {
    reply: "I need to check that before I answer.",
    messages: [
      { id: "subscriber-message", sender: "me" },
      { id: "twin-message", sender: "them" },
    ],
  };
  const requestIds: string[] = [];

  const result = await persistChatExchangeWithRecovery("request-1", async (requestId) => {
    requestIds.push(requestId);
    return exchange;
  });

  assert.deepEqual(result, { ok: true, attempts: 1, exchange });
  assert.deepEqual(requestIds, ["request-1"]);
});

test("transient RED persistence failure retries once with the same request ID", async () => {
  const requestIds: string[] = [];
  let attempt = 0;

  const result = await persistChatExchangeWithRecovery("request-2", async (requestId) => {
    requestIds.push(requestId);
    attempt += 1;
    if (attempt === 1) throw new Error("transient persistence failure");
    return { reply: "Persisted on recovery", messages: ["subscriber", "twin"] };
  });

  assert.deepEqual(result, {
    ok: true,
    attempts: 2,
    exchange: { reply: "Persisted on recovery", messages: ["subscriber", "twin"] },
  });
  assert.deepEqual(requestIds, ["request-2", "request-2"]);
});

test("a retry after a routed-delivery commit recovers one existing history entry", async () => {
  const requestId = "routed-delivery-request";
  const persisted = new Map<string, {
    reply: string;
    messages: Array<{ id: string; delivery?: { modality: string; mediaId: string } }>;
  }>();
  let attempts = 0;
  const result = await persistChatExchangeWithRecovery(requestId, async (retryRequestId) => {
    attempts += 1;
    const existing = persisted.get(retryRequestId);
    if (existing) return existing;

    const committed = {
      reply: "A shared moment",
      messages: [
        { id: "subscriber-message" },
        { id: "twin-message", delivery: { modality: "PHOTO", mediaId: "protected-media-a" } },
      ],
    };
    persisted.set(retryRequestId, committed);
    throw new Error("Commit succeeded but acknowledgement was lost.");
  });

  assert.equal(result.ok, true);
  assert.equal(attempts, 2);
  assert.equal(persisted.size, 1);
  assert.deepEqual(
    [...persisted.values()].flatMap((exchange) =>
      exchange.messages.filter((message) => message.delivery?.mediaId === "protected-media-a"),
    ).length,
    1,
  );
  if (result.ok) assert.equal(result.exchange.reply, "A shared moment");

  const conversation = readFileSync(resolve(process.cwd(), "lib/conversation.ts"), "utf8");
  const schema = readFileSync(resolve(process.cwd(), "db/schema.sql"), "utf8");
  assert.match(conversation, /ON CONFLICT \(relationship_id, request_id\) DO NOTHING/);
  assert.match(schema, /CREATE UNIQUE INDEX IF NOT EXISTS conversation_messages_relationship_request[\s\S]*?ON conversation_messages \(relationship_id, request_id\)/);
  assert.match(schema, /reply_to_message_id uuid UNIQUE REFERENCES conversation_messages/);
});

test("persistent RED persistence failure is a retryable 503 without fabricated exchange data", async () => {
  const requestIds: string[] = [];

  const result = await persistChatExchangeWithRecovery("request-3", async (requestId) => {
    requestIds.push(requestId);
    throw new Error("persistent persistence failure");
  });

  assert.equal(result.ok, false);
  if (result.ok) assert.fail("Persistent failure must not be reported as success.");
  assert.equal(result.status, 503);
  assert.deepEqual(result.body, {
    error: "Your message could not be saved. Please try again.",
    code: "CHAT_PERSISTENCE_FAILED",
    retryable: true,
    requestId: "request-3",
  });
  assert.equal("reply" in result.body, false);
  assert.equal("messages" in result.body, false);
  assert.equal("handoffSaved" in result.body, false);
  assert.deepEqual(requestIds, ["request-3", "request-3"]);
});

test("the client rejects uncommitted success shapes and preserves failed text as its draft", () => {
  const page = readFileSync(resolve(process.cwd(), "app/chat/[slug]/page.tsx"), "utf8");
  const route = readFileSync(resolve(process.cwd(), "app/api/chat/route.ts"), "utf8");

  assert.doesNotMatch(page, /handoffSaved/);
  assert.doesNotMatch(route, /handoffSaved/);
  assert.match(page, /current\.filter\(\(item\) => item\.id !== userMessage\.id\)/);
  assert.match(page, /setDraft\(text\)/);
  assert.match(route, /status: persistence\.status/);
  assert.match(route, /persistChatExchangeWithRecovery/);
});
