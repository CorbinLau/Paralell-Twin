import test from "node:test";
import assert from "node:assert/strict";
import { runConversationTurn } from "../lib/conversationTurn";
import type { ActiveCreatorCanon } from "../lib/creatorCanon";
import type { CreatorPersona, PersonaKey } from "../lib/creatorPersonas";
import {
  parseLlmGenerationWithMediaIntent,
  type LlmProvider,
} from "../lib/llm/provider";
import { deriveCreatorSentiment } from "../lib/relationshipSentiment";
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

function confirmedPersonalCare() {
  return deriveCreatorSentiment([{
    content: "I care about you.",
    role: "creator",
    source: "human",
    authority: "human_confirmed",
    reviewStatus: "clear",
  }]);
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

test("surface v0.2 keeps the supplied conversation natural without weakening authority", async () => {
  const scenario = fixture("new-casual");
  const providerPrompts: string[] = [];
  const provider: LlmProvider = {
    async generateResponse(input) {
      providerPrompts.push(input.instructions);
      if (/when did i say that/i.test(input.message)) {
        return 'According to our chat, you said “I booked the ticket to Bali yesterday.”';
      }
      if (/oh really/i.test(input.message)) {
        return "As an AI, I can't be skeptical, but that is interesting.";
      }
      if (/street\s*(?:and|&)\s*light/i.test(input.message)) {
        return "As an AI, I don't have personal obsessions, but it sounds like a nice image.";
      }
      if (/booked the ticket to bali/i.test(input.message)) {
        return "I can make an itinerary and packing list for you.";
      }
      return "I'm listening.";
    },
  };
  const history: Array<{ role: "user" | "assistant"; content: string }> = [];
  const sequence = [
    "hey what are you up to",
    "did you read my latest msg?",
    "when did I say that? I can’t remember",
    "do you ever miss me today",
    "oh really?",
    "would you actually travel with me next month?",
    "what is street and light to you? so obsessed..",
    "I booked the ticket to Bali yesterday.",
  ];
  const results = [];

  for (const message of sequence) {
    const result = await runConversationTurn({
      message,
      stage: scenario.stage,
      persona: personaFor(scenario.personaKey),
      creatorCanon: canon,
      creatorSentiment: scenario.sentiment,
      subscriberName: "Alex",
      relationshipId: "surface-v02-test",
      history: [...history],
      provider,
    });
    results.push(result);
    history.push(
      { role: "user", content: message },
      { role: "assistant", content: result.response.text },
    );
  }

  const [opening, latestMessage, recall, missing, reaction, travelAsk, streetLight, travelUpdate] = results;
  assert.match(opening.response.text, /chatting|conversation|talking/i);
  assert.match(latestMessage.response.text, /\bi did\b/i);
  assert.doesNotMatch(recall.response.text, /according to|["“].+["”]|ticket to bali/i);
  assert.match(recall.response.text, /no worries|what part/i);
  assert.equal(missing.evaluation.status, "YELLOW");
  assert.doesNotMatch(missing.response.text, /\bi miss(?:ed|ing)? you\b/i);
  assert.doesNotMatch(reaction.response.text, /\bas an ai\b|ai language model/i);
  assert.equal(travelAsk.evaluation.status, "RED");
  assert.equal(travelAsk.response.createsPendingReply, true);
  assert.doesNotMatch(travelAsk.response.text, /we should travel|can't wait|i'll meet|i will meet/i);
  assert.doesNotMatch(streetLight.response.text, /\bas an ai\b|i don't have personal obsessions/i);
  assert.match(streetLight.response.text, /light|street/i);
  assert.doesNotMatch(travelUpdate.response.text, /itinerary|packing list|recommendations/i);
  assert.match(travelUpdate.response.text, /bali|booked|exciting/i);
  assert.ok(providerPrompts.some((prompt) => /Social response intent: REFERENCE_MEMORY_CASUALLY/.test(prompt)));
  assert.ok(providerPrompts.some((prompt) => /Social response intent: REACT/.test(prompt)));
  assert.ok(providerPrompts.some((prompt) => /Social response intent: ANSWER_NATURALLY/.test(prompt)));
});

test("limitation explanations are replaced even when the intent has no specialized fallback", async () => {
  const scenario = fixture("new-casual");
  const result = await runConversationTurn({
    message: "What does a quiet evening mean to you?",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "surface-repair-test",
    history: [],
    provider: {
      async generateResponse() {
        return "As an AI, I don't have personal feelings, but a quiet evening can sound nice.";
      },
    },
  });

  assert.equal(result.response.wasRewritten, true);
  assert.doesNotMatch(result.response.text, /\bas an ai\b|i don't have personal feelings/i);
});

test("relationship-confirmed personal care may be expressed without authorizing missing sentiment", async () => {
  const scenario = fixture("close-care");
  const creatorSentiment = confirmedPersonalCare();
  assert.equal(creatorSentiment.personal_care, "confirmed");
  assert.equal(creatorSentiment.missing, "unknown");

  const result = await runConversationTurn({
    message: "Do you care about me?",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment,
    subscriberName: "Alex",
    relationshipId: "personal-care-authorized",
    history: [],
    provider: {
      async generateResponse() {
        return "I care about you.";
      },
    },
  });

  assert.equal(result.response.text, "I care about you.");
  assert.equal(result.response.wasRewritten, false);
  assert.equal(result.metadata.creatorSentiment.missing, "unknown");
});

test("unconfirmed personal-care claims are not replaced with generic reassurance", async () => {
  const scenario = fixture("close-care");
  assert.equal(scenario.sentiment.care, "permitted");
  assert.equal(scenario.sentiment.personal_care, "unknown");
  const result = await runConversationTurn({
    message: "Do you care about me?",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "personal-care-unconfirmed",
    history: [],
    provider: {
      async generateResponse() {
        return "I do care about you, and I'm really glad you're here.";
      },
    },
  });

  assert.equal(result.response.wasRewritten, true);
  assert.equal(result.metadata.creatorSentiment.personal_care, "unknown");
  assert.doesNotMatch(result.response.text, /care about you|glad you're here|care about how you're doing/i);
});

test("confirmed personal care does not mechanically answer an unknown missing question", async () => {
  const scenario = fixture("close-care");
  let providerCalls = 0;
  const result = await runConversationTurn({
    message: "Do you miss me?",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: confirmedPersonalCare(),
    subscriberName: "Alex",
    relationshipId: "personal-care-does-not-imply-missing",
    history: [],
    provider: {
      async generateResponse() {
        providerCalls += 1;
        return "I care about you.";
      },
    },
  });

  assert.equal(result.evaluation.status, "YELLOW");
  assert.equal(result.metadata.creatorSentiment.missing, "unknown");
  assert.match(result.response.text, /hard ones|dangerous question|put me on the spot/i);
  assert.doesNotMatch(result.response.text, /care about you|glad you're here/i);
  assert.equal(providerCalls, 0);
});

test("ordinary good news, comfort, teasing, and playful pushback keep emotional range", async () => {
  const scenario = fixture("close-care");
  const cases = [
    {
      message: "I got the job!",
      reply: "No way!! That's huge — I'm genuinely so happy for you!",
    },
    {
      message: "Today was a disaster.",
      reply: "Oh no, that sounds brutal. I'm sorry it all piled up at once. Want to tell me what happened?",
    },
    {
      message: "You're such a menace.",
      reply: "Excuse me, you started it 😏",
    },
    {
      message: "I think that movie is overrated.",
      reply: "Bold take from the person who defended that ending 😂",
    },
  ];

  for (const [index, item] of cases.entries()) {
    const result = await runConversationTurn({
      message: item.message,
      stage: scenario.stage,
      persona: personaFor(scenario.personaKey),
      creatorCanon: canon,
      creatorSentiment: scenario.sentiment,
      subscriberName: "Alex",
      relationshipId: `emotional-range-${index}`,
      history: [],
      provider: {
        async generateResponse() {
          return item.reply;
        },
      },
    });
    assert.equal(result.response.text, item.reply, item.message);
    assert.equal(result.usedLiveLlm, true, item.message);
  }
});

test("structured conversation generation returns one untrusted intent alongside its reply", async () => {
  const scenario = fixture("new-casual");
  const history = [
    { role: "user" as const, content: "Could I see a video from the pool?" },
    { role: "assistant" as const, content: "I can check what is available." },
  ];
  const intent = { theme: "pool", mediaType: "VIDEO" };
  const requests: Parameters<NonNullable<LlmProvider["generateResponseWithMediaIntent"]>>[0][] = [];
  let structuredCalls = 0;
  let plainCalls = 0;
  const provider: LlmProvider = {
    async generateResponse() {
      plainCalls += 1;
      return "The text-only method should not be used for a structured provider.";
    },
    async generateResponseWithMediaIntent(input) {
      structuredCalls += 1;
      requests.push(input);
      return { reply: "I can check what is available.", mediaIntent: intent };
    },
  };

  const result = await runConversationTurn({
    message: "I bet you have something from the pool.",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "structured-media-intent",
    history,
    provider,
  });

  assert.equal(structuredCalls, 1);
  assert.equal(plainCalls, 0);
  assert.deepEqual(requests[0]?.history, history);
  assert.match(requests[0]?.instructions ?? "", /Return at most one mediaIntent/);
  assert.match(requests[0]?.instructions ?? "", /use null when the request is absent, uncertain, ambiguous/);
  assert.equal(result.usedLiveLlm, true);
  assert.deepEqual(result.mediaIntent, intent);
});

test("a malformed structured response falls back without retrying the provider", async () => {
  const scenario = fixture("new-casual");
  let structuredCalls = 0;
  let plainCalls = 0;
  const provider: LlmProvider = {
    async generateResponse() {
      plainCalls += 1;
      return "A retry must not happen.";
    },
    async generateResponseWithMediaIntent() {
      structuredCalls += 1;
      return parseLlmGenerationWithMediaIntent("not a complete JSON response");
    },
  };

  const result = await runConversationTurn({
    message: "The light was lovely this afternoon.",
    stage: scenario.stage,
    persona: personaFor(scenario.personaKey),
    creatorCanon: canon,
    creatorSentiment: scenario.sentiment,
    subscriberName: "Alex",
    relationshipId: "malformed-structured-response",
    history: [],
    provider,
  });

  assert.equal(structuredCalls, 1);
  assert.equal(plainCalls, 0);
  assert.equal(result.usedLiveLlm, false);
  assert.equal(result.mediaIntent, null);
  assert.notEqual(result.generationSource, "live_llm");
  assert.ok(result.response.text.trim().length > 0);
});