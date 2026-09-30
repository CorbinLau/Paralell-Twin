import test from "node:test";
import assert from "node:assert/strict";
import { parseLlmGenerationWithMediaIntent } from "../lib/llm/provider";
import { mediaIntentResponseFormat } from "../lib/llm/openai";

test("the chat response format is strict and limits intent to theme and media type", () => {
  assert.equal(mediaIntentResponseFormat.type, "json_schema");
  assert.equal(mediaIntentResponseFormat.strict, true);

  const schema = mediaIntentResponseFormat.schema;
  assert.equal(schema.type, "object");
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual([...schema.required].sort(), ["mediaIntent", "reply"]);
  assert.deepEqual(Object.keys(schema.properties).sort(), ["mediaIntent", "reply"]);

  const intentSchema = schema.properties.mediaIntent.anyOf[0];
  assert.equal(intentSchema.type, "object");
  assert.equal(intentSchema.additionalProperties, false);
  assert.deepEqual([...intentSchema.required].sort(), ["mediaType", "theme"]);
  assert.deepEqual(Object.keys(intentSchema.properties).sort(), ["mediaType", "theme"]);
  assert.deepEqual(intentSchema.properties.mediaType.enum, ["PHOTO", "VIDEO"]);
  assert.equal(schema.properties.mediaIntent.anyOf[1].type, "null");
});

test("the structured provider parser separates a normal reply from untrusted intent", () => {
  const output = parseLlmGenerationWithMediaIntent(JSON.stringify({
    reply: "I can check what is available.",
    mediaIntent: { theme: "pool", mediaType: "VIDEO" },
  }));

  assert.deepEqual(output, {
    reply: "I can check what is available.",
    mediaIntent: { theme: "pool", mediaType: "VIDEO" },
  });
});

test("the structured provider parser rejects prose and malformed response envelopes", () => {
  for (const output of [
    "Here is the JSON: {\"reply\":\"Hi\",\"mediaIntent\":null}",
    "not JSON",
    JSON.stringify({ reply: "Hi" }),
    JSON.stringify({ reply: "Hi", mediaIntent: null, extra: "not allowed" }),
    JSON.stringify({ reply: "  ", mediaIntent: null }),
    JSON.stringify(["Hi", null]),
  ]) {
    assert.throws(() => parseLlmGenerationWithMediaIntent(output), /invalid structured response/);
  }
});