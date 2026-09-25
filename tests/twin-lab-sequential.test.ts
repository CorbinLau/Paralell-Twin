import test from "node:test";
import assert from "node:assert/strict";
import type { ActiveCreatorCanon } from "../lib/creatorCanon";
import type { CreatorPersona } from "../lib/creatorPersonas";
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