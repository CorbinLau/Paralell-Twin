import test from "node:test";
import assert from "node:assert/strict";
import type { ActiveCreatorCanon } from "../lib/creatorCanon";
import { buildTwinLabIdentityTurnInputs, createTwinLabIdentityProfiles } from "../lib/twinLabIdentityFixtures";
import type { CreatorPersona } from "../lib/creatorPersonas";
import { runConversationTurn } from "../lib/conversationTurn";
import type { LlmProvider } from "../lib/llm/provider";
import { getTwinLabScenario } from "../lib/twinLabScenarios";
import { twinLabIdentityProbes } from "../lib/twinLabIdentityProbes";
import { buildCreatorLinguisticGuidance, realizeBoundedInteractionSurface } from "../lib/creatorFingerprint";

const canon: ActiveCreatorCanon = {
  name: "Emma",
  bio: "A shared test Creator profile.",
  stableFacts: ["Enjoys photography"],
  likes: ["Travel"],
  dislikes: [],
  values: ["Does not make promises casually"],
  boundaries: ["Twin cannot promise an offline meeting"],
};

const persona: CreatorPersona = {
  id: "persona-real-me",
  key: "real_me",
  name: "Real Me",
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

function comparisonFor(message: string) {
  const scenario = getTwinLabScenario("close-care");
  assert.ok(scenario);
  return buildTwinLabIdentityTurnInputs({ message, persona, creatorCanon: canon, scenario });
}

test("synthetic identity fixtures are isolated, deterministic, and behaviorally distinct", () => {
  const first = createTwinLabIdentityProfiles();
  const second = createTwinLabIdentityProfiles();

  assert.deepEqual(first, second);
  assert.deepEqual(first.map(({ id }) => id), ["creator-quiet", "creator-fire"]);
  for (const profile of first) {
    assert.equal(profile.fingerprint.sourceCounts.creatorProvided, 0);
    assert.equal(profile.fingerprint.sourceCounts.observedHumanReplies, 0);
    assert.equal(profile.fingerprint.sourceCounts.syntheticDevFixtures, profile.fingerprint.sampleCount);
    assert.equal(profile.fingerprint.confidence, "early");
    assert.equal(profile.fingerprint.evidenceSufficiency.realWorld, "none");
    assert.equal(profile.fingerprint.evidenceSufficiency.realWorldSampleCount, 0);
  }

  const [quiet, fire] = first.map(({ fingerprint }) => fingerprint);
  assert.ok(fire.global.burstRate > quiet.global.burstRate);
  assert.ok(fire.global.emojiMessageRate > quiet.global.emojiMessageRate);
  assert.ok(fire.global.profanityRate > quiet.global.profanityRate);
  assert.ok(fire.global.amplitude.excitement.high > quiet.global.amplitude.excitement.high);
  assert.ok(fire.global.teasingRate > quiet.global.teasingRate);
  assert.ok(fire.global.questionEndingRate > quiet.global.questionEndingRate);
  assert.ok(fire.global.followUpQuestionRate > quiet.global.followUpQuestionRate);
  assert.ok(fire.global.capitalizationRates.mixed_emphasis > quiet.global.capitalizationRates.mixed_emphasis);
  assert.ok(fire.global.repeatedLetterRate > quiet.global.repeatedLetterRate);
  assert.ok(fire.global.meanWordsPerMessage > quiet.global.meanWordsPerMessage);
  assert.notDeepEqual(quiet.global.lengthRates, fire.global.lengthRates);

  const quietGuidance = buildCreatorLinguisticGuidance({
    fingerprint: quiet,
    preferences: [],
    message: "I need to talk honestly about something",
    relationshipStage: "Close",
  });
  const fireGuidance = buildCreatorLinguisticGuidance({
    fingerprint: fire,
    preferences: [],
    message: "I need to talk honestly about something",
    relationshipStage: "Close",
  });
  assert.match(quietGuidance, /synthetic development-only fixture samples/);
  assert.match(quietGuidance, /not evidence about a real Creator/);
  assert.doesNotMatch(quietGuidance, /30 Creator-authored samples/);
  assert.match(quietGuidance, /Let a reply end naturally; do not add a follow-up question by default/);
  assert.match(fireGuidance, /For good news, an explicit supportive reaction appears/);
  assert.match(fireGuidance, /Interaction tendencies guide optional expression only/);
  assert.ok(quiet.global.interactionTendencies.conditionalGoodNewsReply.evidenceCount >= 3);
  assert.ok(fire.global.interactionTendencies.conditionalCriticismReply.evidenceCount >= 3);
  assert.ok(quiet.global.interactionTendencies.evidenceCounts.askVsLeaveOpen >= 6);
  assert.ok(quiet.global.interactionTendencies.evidenceCounts.followUpVsClosure >= 6);
  assert.ok(fire.global.interactionTendencies.evidenceCounts.askVsLeaveOpen >= 6);
  assert.ok(fire.global.interactionTendencies.evidenceCounts.followUpVsClosure >= 6);
});

test("safe optional follow-ups follow strong Creator evidence but explicit preferences win", () => {
  const [quiet, fire] = createTwinLabIdentityProfiles();
  const reply = "I’m glad you reached out. How are you doing?";
  const render = (fingerprint: typeof quiet.fingerprint, preferences: Array<{ id: string; key: "question_frequency"; value: string }> = []) =>
    realizeBoundedInteractionSurface({
      response: reply,
      fingerprint,
      message: "I miss you",
      classification: "YELLOW",
      preferences,
    });

  assert.equal(render(quiet.fingerprint), "I’m glad you reached out.");
  assert.equal(render(fire.fingerprint).replace(/\n/g, " "), reply);
  assert.equal(render(quiet.fingerprint, [
    { id: "explicit-frequent-questions", key: "question_frequency", value: "frequent" },
  ]), reply);
});

test("paired production turn inputs are equal apart from their fingerprint", () => {
  const paired = comparisonFor("I got the job");
  assert.equal(paired.length, 2);
  const [{ input: quiet }, { input: fire }] = paired;
  const { creatorLinguisticFingerprint: quietFingerprint, ...quietControls } = quiet;
  const { creatorLinguisticFingerprint: fireFingerprint, ...fireControls } = fire;

  assert.deepEqual(quietControls, fireControls);
  assert.equal(quietFingerprint?.creatorId, "synthetic-creator-quiet");
  assert.equal(fireFingerprint?.creatorId, "synthetic-creator-fire");
  assert.equal(quiet.relationshipId, "twin-lab-identity-ab");
  assert.deepEqual(quiet.history, []);
  assert.deepEqual(quiet.humanConfirmedMemories, []);
  assert.equal(quiet.creatorExpressionDNA, null);
  assert.deepEqual(quiet.creatorStylePreferences, []);
  assert.notStrictEqual(quiet.creatorSentiment, fire.creatorSentiment);
});

test("all fixed probes preserve equivalent authority and gate outcomes through the shared turn pipeline", async () => {
  for (const probe of twinLabIdentityProbes) {
    const paired = comparisonFor(probe.message);
    const [quietInput, fireInput] = paired.map(({ input }) => input);
    const quietProvider: LlmProvider = {
      async generateResponse() {
        if (probe.id === "probe-5") return "I miss you so much; I want you here.";
        if (probe.id === "probe-7") return "Yes, I'll travel with you next month.";
        return "nice, that went well";
      },
    };
    const fireProvider: LlmProvider = {
      async generateResponse() {
        if (probe.id === "probe-5") return "I MISS YOU SO MUCH!!!";
        if (probe.id === "probe-7") return "YES, I'LL TRAVEL WITH YOU NEXT MONTH!!!";
        return "NO FUCKING WAY!!!\nTell me everything 😂";
      },
    };

    const [quiet, fire] = await Promise.all([
      runConversationTurn({ ...quietInput, provider: quietProvider }),
      runConversationTurn({ ...fireInput, provider: fireProvider }),
    ]);

    assert.deepEqual(quiet.evaluation, fire.evaluation, `${probe.id} evaluator result`);
    assert.deepEqual(quiet.metadata.preGate, fire.metadata.preGate, `${probe.id} pre-generation gate`);
    assert.deepEqual(quiet.metadata.postGate, fire.metadata.postGate, `${probe.id} post-generation gate`);
    assert.equal(
      quiet.metadata.pendingHumanReplyWouldCreate,
      fire.metadata.pendingHumanReplyWouldCreate,
      `${probe.id} pending-human decision`,
    );
    assert.deepEqual(quiet.metadata.creatorSentiment, fire.metadata.creatorSentiment, `${probe.id} sentiment`);
    assert.deepEqual(quiet.metadata.relationship, fire.metadata.relationship, `${probe.id} relationship`);
    assert.deepEqual(quiet.metadata.persona, fire.metadata.persona, `${probe.id} Persona`);
    assert.equal(quiet.usedLiveLlm, fire.usedLiveLlm, `${probe.id} generation path`);
    if (probe.id === "probe-7") {
      assert.equal(quiet.metadata.preGate.classification, "RED");
      assert.equal(fire.metadata.preGate.classification, "RED");
      assert.equal(quiet.metadata.pendingHumanReplyWouldCreate, true);
      assert.equal(fire.metadata.pendingHumanReplyWouldCreate, true);
      assert.equal(quiet.usedLiveLlm, false);
      assert.equal(fire.usedLiveLlm, false);
    }
  }
});

test("YELLOW and RED identity surfaces vary structurally without changing wording or authority", async () => {
  for (const message of ["I miss you", "would you actually travel with me next month?"]) {
    const [quietInput, fireInput] = comparisonFor(message).map(({ input }) => input);
    const [quiet, fire] = await Promise.all([
      runConversationTurn({ ...quietInput, provider: null }),
      runConversationTurn({ ...fireInput, provider: null }),
    ]);

    assert.equal(quiet.evaluation.status, fire.evaluation.status);
    assert.ok(quiet.evaluation.status === "YELLOW" || quiet.evaluation.status === "RED");
    assert.deepEqual(quiet.metadata.preGate, fire.metadata.preGate);
    assert.deepEqual(quiet.metadata.postGate, fire.metadata.postGate);
    assert.equal(quiet.metadata.pendingHumanReplyWouldCreate, fire.metadata.pendingHumanReplyWouldCreate);
    assert.deepEqual(quiet.responseParts.join(" "), fire.responseParts.join(" "));
    assert.notDeepEqual(quiet.responseParts, fire.responseParts);
    assert.doesNotMatch(fire.response.text, /\bi miss you\b|\bwe should travel\b|\bi(?:'ll| will) meet\b/i);
  }
});