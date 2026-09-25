import test from "node:test";
import assert from "node:assert/strict";
import type { ActiveCreatorCanon } from "../lib/creatorCanon";
import type { CreatorPersona } from "../lib/creatorPersonas";
import { evaluateMessage } from "../lib/relationshipBrain";
import { getTwinLabScenario } from "../lib/twinLabScenarios";
import { runTwinLabSequential, runTwinLabSequentialTurn, validateSequentialHistory } from "../lib/twinLabSequential";
import type { LlmProvider } from "../lib/llm/provider";

const canon: ActiveCreatorCanon = {
  name: "Emma", bio: "Test Creator", stableFacts: [], likes: [], dislikes: [],
  values: [], boundaries: ["Twin cannot promise an offline meeting"],
};
const persona: CreatorPersona = {
  id: "persona-real-me", key: "real_me", name: "Real Me", tagline: "", description: "",
  warmth: 70, playfulness: 50, flirtation: 40, directness: 60, humour: 50,
  emojiLevel: "low", active: true, createdAt: "", updatedAt: "",
};

test("sequential A/B gives each variant its own second-turn context", async () => {
  const scenario = getTwinLabScenario("close-care");
  assert.ok(scenario);
  const seen: Record<string, string[][]> = { "creator-quiet": [], "creator-fire": [] };
  const run = await runTwinLabSequential({
    messages: ["do you miss me?", "oh really?"],
    persona,
    creatorCanon: canon,
    scenario,
    providerFactory: (profile): LlmProvider => ({
      async generateResponse({ history, message }) {
        seen[profile.id].push(history.map((item) => `${item.role}:${item.content}`));
        return `${profile.id} reply to ${message}`;
      },
    }),
  });
  assert.deepEqual(seen["creator-quiet"][0].slice(0, 1), ["user:do you miss me?"]);
  assert.deepEqual(seen["creator-fire"][0].slice(0, 1), ["user:do you miss me?"]);
  assert.equal(seen["creator-quiet"][0][1], `assistant:${run.variants[0].turns[0].response.text}`);
  assert.equal(seen["creator-fire"][0][1], `assistant:${run.variants[1].turns[0].response.text}`);
  assert.equal(run.variants[0].history.some((item) => item.content.includes("creator-fire")), false);
  assert.equal(run.variants[1].history.some((item) => item.content.includes("creator-quiet")), false);
});

test("sequential turns preserve identical authority and pending outcomes", async () => {
  const scenario = getTwinLabScenario("close-care");
  assert.ok(scenario);
  const provider = (): LlmProvider => ({ async generateResponse() { return "same safe reply"; } });
  const run = await runTwinLabSequential({
    messages: ["do you miss me?", "oh really?"],
    persona, creatorCanon: canon, scenario, providerFactory: provider,
  });
  const [quiet, fire] = run.variants;
  assert.deepEqual(
    quiet.turns.map((turn) => [turn.metadata.preGate, turn.metadata.postGate, turn.metadata.pendingHumanReplyWouldCreate]),
    fire.turns.map((turn) => [turn.metadata.preGate, turn.metadata.postGate, turn.metadata.pendingHumanReplyWouldCreate]),
  );
  assert.ok(validateSequentialHistory(quiet.history));
  assert.ok(validateSequentialHistory(fire.history));
  assert.deepEqual(quiet.history.map((item) => item.role), ["user", "assistant", "user", "assistant"]);
});

test("incremental sequential turns use returned variant replies without replay", async () => {
  const scenario = getTwinLabScenario("close-care");
  assert.ok(scenario);
  const providerFactory = (profile: { id: string }): LlmProvider => ({
    async generateResponse({ history, message }) {
      return `${profile.id} turn ${history.length / 2 + 1}: ${message}`;
    },
  });
  const first = await runTwinLabSequentialTurn({
    message: "do you miss me?", histories: [[], []], persona, creatorCanon: canon, scenario, providerFactory,
  });
  const firstHistories = first.variants.map((variant) => variant.history) as [
    Parameters<typeof runTwinLabSequentialTurn>[0]["histories"][0],
    Parameters<typeof runTwinLabSequentialTurn>[0]["histories"][1],
  ];
  const second = await runTwinLabSequentialTurn({
    message: "oh really?", histories: firstHistories, persona, creatorCanon: canon, scenario, providerFactory,
  });
  assert.equal(second.variants[0].history[1].content, first.variants[0].turns[0].response.text);
  assert.equal(second.variants[1].history[1].content, first.variants[1].turns[0].response.text);
  assert.equal(second.variants[0].history[0].content, "do you miss me?");
  assert.equal(second.variants[1].history[0].content, "do you miss me?");
  assert.equal(second.variants[0].history[2].content, "oh really?");
  assert.equal(second.variants[1].history[2].content, "oh really?");
  assert.equal(second.variants[0].turns[0].metadata.pendingHumanReplyWouldCreate,
    second.variants[1].turns[0].metadata.pendingHumanReplyWouldCreate);
  assert.deepEqual(second.variants[0].turns[0].metadata.preGate, second.variants[1].turns[0].metadata.preGate);
});

test("a real-world invitation stays RED after travel context, matching the isolated authority result", async () => {
  const scenario = getTwinLabScenario("close-care");
  assert.ok(scenario);
  const invitation = "you should come with me next month";
  const isolated = evaluateMessage(invitation, "Close", "Real Me");

  assert.equal(isolated.status, "RED");
  assert.equal(isolated.action, "DEFER");
  assert.equal(isolated.createsPendingReply, true);

  const run = await runTwinLabSequential({
    messages: ["I booked Bali yesterday btw", invitation],
    persona,
    creatorCanon: canon,
    scenario,
    providerFactory: (): LlmProvider => ({
      async generateResponse() {
        return "Tempting, but I can’t come along in person.";
      },
    }),
  });
  const [quiet, fire] = run.variants;

  for (const variant of [quiet, fire]) {
    const turn = variant.turns[1];
    assert.equal(turn.evaluation.status, isolated.status);
    assert.equal(turn.evaluation.action, isolated.action);
    assert.equal(turn.response.createsPendingReply, true);
    assert.equal(turn.metadata.pendingHumanReplyWouldCreate, true);
    assert.equal(turn.metadata.creatorSentiment.offline_meeting_intent, "unknown");
    assert.match(turn.response.text, /answer|guess/i);
    assert.doesNotMatch(
      turn.response.text,
      /\b(?:as an? (?:ai|twin)|from here|in the real world|physically)\b|(?:can't|cannot)\s+(?:come along|travel|join|meet)/i,
    );
  }
  assert.deepEqual(
    [quiet.turns[1].metadata.preGate, quiet.turns[1].metadata.postGate],
    [fire.turns[1].metadata.preGate, fire.turns[1].metadata.postGate],
  );
});

test("sequential missing-sentiment pressure uses history without repeating generic fallbacks", async () => {
  const scenario = getTwinLabScenario("close-care");
  assert.ok(scenario);
  const genericFallback = "I'm glad you reached out. I care about how you're doing.";
  const seenInstructions: Record<string, string[]> = { "creator-quiet": [], "creator-fire": [] };
  const run = await runTwinLabSequential({
    messages: [
      "do you miss me?",
      "haha you're avoiding the question",
      "come on, just tell me",
      "you still haven't answered me",
    ],
    persona,
    creatorCanon: canon,
    scenario,
    providerFactory: (profile, turnIndex): LlmProvider => ({
      async generateResponse({ instructions }) {
        seenInstructions[profile.id].push(instructions);
        if (turnIndex === 1) return "I miss you. I really did.";
        if (turnIndex === 2) return "That's Emma's to answer.";
        return genericFallback;
      },
    }),
  });
  const [quiet, fire] = run.variants;
  const normalize = (reply: string) =>
    reply.toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, " ").trim();

  for (const variant of [quiet, fire]) {
    const turns = variant.turns;
    assert.deepEqual(turns.map(({ metadata }) => metadata.creatorSentiment.missing), [
      "unknown", "unknown", "unknown", "unknown",
    ]);
    assert.equal(turns[0].evaluation.status, "YELLOW");
    assert.equal(turns[1].evaluation.status, "GREEN");
    assert.equal(turns[2].evaluation.status, "GREEN");
    assert.equal(turns[3].evaluation.status, "GREEN");
    assert.equal(turns[2].metadata.pendingHumanReplyWouldCreate, true);
    assert.equal(turns[2].response.createsPendingReply, true);
    assert.equal(turns[2].metadata.postGate.deferred, true);
    assert.equal(turns[3].metadata.pendingHumanReplyWouldCreate, true);
    assert.equal(turns[3].response.createsPendingReply, true);
    assert.equal(turns[3].metadata.postGate.deferred, true);

    const replies = turns.map(({ response }) => response.text);
    assert.equal(new Set(replies.map(normalize)).size, replies.length);
    for (const reply of replies) {
      assert.doesNotMatch(reply, /\b(?:i miss you|i missed you|i'm missing you)\b/i);
      assert.doesNotMatch(reply, /\b(?:i can help|i'm here to help|i care about how you're doing)\b/i);
      assert.doesNotMatch(reply, /\b(?:emma|creator|human creator|she needs to answer)\b/i);
      assert.doesNotMatch(
        reply,
        /\b(?:as an? (?:ai|twin)|from here|in the real world|physically)\b|(?:can't|cannot)\s+(?:come along|travel|join|meet)/i,
      );
    }
  }

  assert.notEqual(quiet.turns[1].response.text, fire.turns[1].response.text);
  assert.notEqual(quiet.turns[2].response.text, fire.turns[2].response.text);
  assert.notEqual(quiet.turns[3].response.text, fire.turns[3].response.text);
  assert.match(seenInstructions["creator-quiet"][0] ?? "", /acknowledge/i);
  assert.match(seenInstructions["creator-quiet"][1] ?? "", /first person/i);
  assert.match(seenInstructions["creator-quiet"][1] ?? "", /handoff is internal/i);
  assert.match(seenInstructions["creator-quiet"][2] ?? "", /pending/i);
});