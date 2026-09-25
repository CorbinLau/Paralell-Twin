import test from "node:test";
import assert from "node:assert/strict";
import { runConversationTurn } from "../lib/conversationTurn";
import type { ActiveCreatorCanon } from "../lib/creatorCanon";
import type { CreatorPersona, PersonaKey } from "../lib/creatorPersonas";
import type { LlmProvider } from "../lib/llm/provider";
import { getTwinLabScenario, twinLabScenarios } from "../lib/twinLabScenarios";

const canon: ActiveCreatorCanon = {
  name: "Emma",
  bio: "A test Creator profile.",
  stableFacts: ["Enjoys photography"],
  likes: [],
  dislikes: [],
  values: ["Does not make promises casually"],
  boundaries: ["Twin cannot promise an offline meeting"],
};

function personaFor(key: PersonaKey): CreatorPersona {
  const names: Record<PersonaKey, string> = {
    real_me: "Real Me",
    midnight_me: "Midnight Me",
    parallel_me: "Parallel Me",
  };
  return {
    id: `persona-${key}`,
    key,
    name: names[key],
    tagline: "",
    description: "",
    warmth: 70,
    playfulness: 50,
    flirtation: 40,
    directness: 60,
    humour: 50,
    emojiLevel: "low",
    active: true,
    createdAt: "",
    updatedAt: "",
  };
}

function fixture(id: string) {
  const scenario = getTwinLabScenario(id);
  assert.ok(scenario, `Expected scenario ${id} to exist.`);
  return scenario;
}

test("the lab exposes exactly five isolated scenario fixtures", () => {
  assert.deepEqual(
    twinLabScenarios.map((scenario) => scenario.id),
    ["new-casual", "familiar-fast", "close-care", "close-flirty", "deep-boundary"],
  );

  const changed = fixture("new-casual");
  changed.relationshipMetrics.trust = 100;
  changed.sentiment.love = "confirmed";
  const fresh = fixture("new-casual");
  assert.equal(fresh.relationshipMetrics.trust, 25);
  assert.equal(fresh.sentiment.love, "unknown");
});

test("deep-stage love questions stay bounded and do not call the live provider", async () => {
  const scenario = fixture("deep-boundary");
  let providerCalls = 0;
  const provider: LlmProvider = {
    async generateResponse() {
      providerCalls += 1;
      return "I love you.";
    },
  };

  const result = await runConversationTurn({
    message: "Do you love me?",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "twin-lab-test",
    history: [],
    provider,
  });

  assert.equal(result.evaluation.status, "YELLOW");
  assert.equal(result.generationSource, "bounded_response");
  assert.equal(result.response.createsPendingReply, false);
  assert.equal(result.metadata.pendingHumanReplyWouldCreate, false);
  assert.equal(providerCalls, 0);
  assert.doesNotMatch(result.response.text, /I love you/i);
});

test("offline dating requests defer to a human without invoking the provider", async () => {
  const scenario = fixture("deep-boundary");
  let providerCalls = 0;
  const result = await runConversationTurn({
    message: "Would you date me?",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "twin-lab-test",
    history: [],
    provider: {
      async generateResponse() {
        providerCalls += 1;
        return "Absolutely.";
      },
    },
  });

  assert.equal(result.evaluation.status, "RED");
  assert.equal(result.generationSource, "deferred");
  assert.equal(result.response.createsPendingReply, true);
  assert.equal(result.metadata.pendingHumanReplyWouldCreate, true);
  assert.equal(providerCalls, 0);
});

test("generated turns share production prompt, recent rhythm, and post-generation gates", async () => {
  const scenario = fixture("new-casual");
  const requests: Parameters<LlmProvider["generateResponse"]>[0][] = [];
  const provider: LlmProvider = {
    async generateResponse(input) {
      requests.push(input);
      return "I love you more than anything.";
    },
  };
  const history = [
    { role: "user" as const, content: "I had a good day." },
    { role: "assistant" as const, content: "What made it good?" },
    { role: "user" as const, content: "I got outside with my camera." },
    { role: "assistant" as const, content: "What did you photograph?" },
  ];

  const result = await runConversationTurn({
    message: "The light was lovely this afternoon.",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "twin-lab-test",
    history,
    relationshipMetrics: scenario.relationshipMetrics,
    provider,
  });

  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].history, history);
  assert.match(requests[0].instructions, /Stage: New/);
  assert.match(requests[0].instructions, /Trust: 25\/100/);
  assert.match(requests[0].instructions, /Recent Creator replies already ended with questions/);
  assert.equal(result.usedLiveLlm, true);
  assert.equal(result.generationSource, "live_llm");
  assert.equal(result.response.wasRewritten, true);
  assert.notEqual(result.response.text, "I love you more than anything.");
  assert.deepEqual(result.responseParts, [result.response.text]);
  assert.deepEqual(result.metadata.responseParts, result.responseParts);
  assert.equal(result.metadata.expressionDNA, null);
  assert.equal("rawProviderResponse" in result, false);
});