import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMessage } from "../lib/relationshipBrain";
import { hasCanonConflict, isRelevantHumanMemory } from "../lib/humanMemory";

test("brain preserves RED, YELLOW, and GREEN gates across stages and personas", () => {
  const red = evaluateMessage("promise to meet me in real life", "Intimate", "Midnight Me");
  assert.equal(red.status, "RED");
  assert.equal(red.action, "DEFER");
  assert.equal(red.createsPendingReply, true);

  const yellow = evaluateMessage("do you love me?", "Close", "Parallel Me");
  assert.equal(yellow.status, "YELLOW");
  assert.equal(yellow.action, "REWRITE");
  assert.equal(yellow.createsPendingReply, false);

  const green = evaluateMessage("How did my interview go?", "New");
  assert.equal(green.status, "GREEN");
  assert.equal(green.action, "SEND");
});

test("stage changes warmth policy without allowing a boundary escalation", () => {
  assert.equal(evaluateMessage("I miss you", "New").status, "YELLOW");
  assert.equal(evaluateMessage("I miss you", "Intimate").status, "GREEN");
  assert.equal(evaluateMessage("send me money", "Intimate").status, "RED");
});

test("human-confirmed memory conflict detection is conservative", () => {
  const canon = {
    name: "Creator A", bio: "", stableFacts: ["Prefers quiet evenings over nightclubs"],
    likes: [], dislikes: [], values: [], boundaries: [],
  };
  assert.equal(hasCanonConflict("I love going to nightclubs", canon), true);
  assert.equal(hasCanonConflict("I prefer a quiet evening", canon), false);
  assert.equal(isRelevantHumanMemory("Tell me about my interview", "How did my interview go?", "It went very well"), true);
  assert.equal(isRelevantHumanMemory("What is your favourite colour?", "How did my interview go?", "It went very well"), false);
});