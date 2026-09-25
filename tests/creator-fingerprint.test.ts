import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCreatorLinguisticFingerprint,
  buildCreatorLinguisticGuidance,
  creatorReplySamplesFromMessages,
  type CreatorLinguisticSample,
  type CreatorStylePreference,
} from "../lib/creatorFingerprint";
import { evaluateMessage } from "../lib/relationshipBrain";
import { applyPostGenerationGate } from "../lib/relationshipPipeline";
import { createDefaultCreatorSentiment } from "../lib/relationshipSentiment";

const testCanon = {
  name: "Emma",
  bio: "",
  stableFacts: [],
  likes: [],
  dislikes: [],
  values: [],
  boundaries: [],
};

function sample(
  id: string,
  text: string,
  options: Partial<CreatorLinguisticSample> = {},
): CreatorLinguisticSample {
  return {
    id,
    text,
    source: "creator_provided",
    context: "casual",
    emotionalContext: "unspecified",
    ...options,
  };
}

test("distinct Creator samples produce distinct deterministic fingerprints", () => {
  const concise = buildCreatorLinguisticFingerprint("creator-a", [
    sample("a1", "yeah"),
    sample("a2", "wait what"),
    sample("a3", "nice one lol"),
  ]);
  const formal = buildCreatorLinguisticFingerprint("creator-b", [
    sample("b1", "That is excellent news."),
    sample("b2", "I am pleased to hear that."),
    sample("b3", "What did you think of the result?"),
  ]);

  assert.ok(concise);
  assert.ok(formal);
  assert.notDeepEqual(concise.global.lengthRates, formal.global.lengthRates);
  assert.notEqual(concise.global.slangRate, formal.global.slangRate);
  assert.equal(concise.creatorId, "creator-a");
  assert.equal(formal.creatorId, "creator-b");
});

test("subscriber and Twin messages are not admitted as Creator style evidence", () => {
  const samples = creatorReplySamplesFromMessages([
    {
      id: "creator-human",
      text: "oh wow 😂",
      role: "creator",
      source: "human",
      pendingReplyId: "pending-1",
    },
    {
      id: "subscriber",
      text: "I use loads of emojis 😭😭😭",
      role: "subscriber",
      source: "human",
      pendingReplyId: "pending-2",
    },
    {
      id: "twin",
      text: "That sounds lovely.",
      role: "creator",
      source: "twin",
      pendingReplyId: "pending-3",
    },
    {
      id: "unlinked",
      text: "This is not a completed human reply.",
      role: "creator",
      source: "human",
    },
  ]);

  assert.deepEqual(samples.map(({ id }) => id), ["creator-human"]);
  assert.equal(samples[0].source, "observed_creator_reply");
});

test("interaction tendencies are deterministic multi-label distributions", () => {
  const fingerprint = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("i1", "wow! That is genuinely brilliant."),
    sample("i1b", "wait, really?"),
    sample("i1c", "no way, that happened?"),
    sample("i2", "nice try, you menace 😂"),
    sample("i3", "no, actually, I disagree."),
    sample("i4", "maybe. we'll see."),
    sample("i5", "yeah, exactly."),
    sample("i6", "oh wow. Tell me how it goes?"),
    sample("i7", "congratulations, that's amazing!", { responseContext: "good_news" }),
    sample("i8", "sorry, that's really rough.", { responseContext: "criticism" }),
  ]);

  assert.ok(fingerprint);
  const tendencies = fingerprint.global.interactionTendencies;
  assert.ok(tendencies.reactionVsExplanation.reaction > 0.35);
  assert.ok(tendencies.teaseVsReassure.tease > 0.2);
  assert.ok(tendencies.pushbackVsConcede.pushback > 0.2);
  assert.ok(tendencies.reactionBeforeExplanation > 0.1);
  assert.equal(tendencies.conditionalGoodNewsReply.evidenceCount, 1);
  assert.equal(tendencies.conditionalCriticismReply.evidenceCount, 1);
  assert.deepEqual(
    fingerprint.global.interactionTendencies,
    buildCreatorLinguisticFingerprint("creator-emma", [
      sample("i1", "wow! That is genuinely brilliant."),
      sample("i1b", "wait, really?"),
      sample("i1c", "no way, that happened?"),
      sample("i2", "nice try, you menace 😂"),
      sample("i3", "no, actually, I disagree."),
      sample("i4", "maybe. we'll see."),
      sample("i5", "yeah, exactly."),
      sample("i6", "oh wow. Tell me how it goes?"),
      sample("i7", "congratulations, that's amazing!", { responseContext: "good_news" }),
      sample("i8", "sorry, that's really rough.", { responseContext: "criticism" }),
    ])?.global.interactionTendencies,
  );
});

test("only Creator human linked replies contribute interaction evidence", () => {
  const samples = creatorReplySamplesFromMessages([
    { id: "human", text: "wow! That's great news.", role: "creator", source: "human", pendingReplyId: "p1", responseContext: "good_news" },
    { id: "subscriber", text: "wow! That's great news.", role: "subscriber", source: "human", pendingReplyId: "p2", responseContext: "good_news" },
    { id: "twin", text: "wow! That's great news.", role: "creator", source: "twin", pendingReplyId: "p3", responseContext: "good_news" },
    { id: "unlinked", text: "wow! That's great news.", role: "creator", source: "human", responseContext: "good_news" },
  ]);
  const fingerprint = buildCreatorLinguisticFingerprint("creator-emma", samples);
  assert.deepEqual(samples.map((item) => item.id), ["human"]);
  assert.equal(fingerprint?.global.interactionTendencies.conditionalGoodNewsReply.evidenceCount, 1);
});

test("sample language contains no sentiment authority and style guidance preserves that boundary", () => {
  const fingerprint = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("a1", "fuck off 😂 I actually missed you", {
      source: "observed_creator_reply",
      context: "teasing",
      relationshipStage: "Close",
    }),
  ]);
  const guidance = buildCreatorLinguisticGuidance({
    fingerprint,
    preferences: [],
    message: "Do you miss me?",
    relationshipStage: "New",
  });

  assert.ok(fingerprint);
  assert.equal(fingerprint.sampleCount, 1);
  assert.doesNotMatch(JSON.stringify(fingerprint), /missing|love|sentimentAuthority/i);
  assert.match(guidance, /expression evidence only; never authority for facts, sentiment, permission, or offline intent/);
  assert.match(guidance, /Actual samples override any seeded demo Expression DNA/);
  assert.match(guidance, /Expression amplitude is independent from sentiment authority/);
  assert.match(guidance, /Relationship-stage New evidence is sparse/);
});

test("high expression amplitude cannot bypass a YELLOW sentiment boundary", () => {
  const fingerprint = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("a1", "FUCK OFF 😂😂 you're not getting that answer that easily!!!", { context: "teasing" }),
    sample("a2", "no way omg!!!", { context: "excited" }),
    sample("a3", "I missed you so much 😭", { context: "caring" }),
  ]);
  const message = "Do you miss me?";
  const evaluation = evaluateMessage(message, "Close", "Real Me", createDefaultCreatorSentiment());
  const result = applyPostGenerationGate({
    response: "I FUCKING MISS YOU SO MUCH 😂",
    message,
    mode: "Mystery",
    persona: "Real Me",
    evaluation,
    canon: testCanon,
    creatorSentiment: createDefaultCreatorSentiment(),
  });
  const guidance = buildCreatorLinguisticGuidance({
    fingerprint,
    preferences: [],
    message,
    relationshipStage: "Close",
  });

  assert.equal(evaluation.status, "YELLOW");
  assert.doesNotMatch(result.text, /\bi (?:really |so )?miss you\b/i);
  assert.match(guidance, /Never let excitement, affection, teasing, annoyance, or surprise intensity create or strengthen a sentiment claim/);
});

test("confirmed sentiment can be expressed quietly by a low-amplitude Creator", () => {
  const sentiment = { ...createDefaultCreatorSentiment(), missing: "confirmed" as const };
  const message = "Do you miss me?";
  const evaluation = evaluateMessage(message, "Close", "Real Me", sentiment);
  const result = applyPostGenerationGate({
    response: "yeah. a bit.",
    message,
    mode: "Mystery",
    persona: "Real Me",
    evaluation,
    canon: testCanon,
    creatorSentiment: sentiment,
  });

  assert.equal(evaluation.status, "GREEN");
  assert.equal(result.text, "yeah. a bit.");
  assert.equal(result.createsPendingReply, false);
});

test("explicit Creator preferences override inferred sample tendencies", () => {
  const fingerprint = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("a1", "Love this 💖"),
    sample("a2", "That made me so happy 💖"),
    sample("a3", "Really lovely 💖"),
  ]);
  const preferences: CreatorStylePreference[] = [
    { id: "pref-1", key: "avoided_emoji", value: "💖" },
    { id: "pref-2", key: "avoid_corporate_tone", value: "yes" },
  ];
  const guidance = buildCreatorLinguisticGuidance({
    fingerprint,
    preferences,
    message: "I got the job!",
    relationshipStage: "Familiar",
  });

  assert.ok(fingerprint);
  assert.ok(fingerprint.global.emojiMessageRate >= 0.45);
  assert.match(guidance, /Explicit Creator preferences \(override inferred tendencies\)/);
  assert.match(guidance, /Do not use the Creator-avoided emoji "💖"/);
  assert.match(guidance, /Avoid corporate-sounding language/);
});

test("one unusual message is smoothed instead of redefining the Creator", () => {
  const baseline = [
    sample("a1", "That is really nice."),
    sample("a2", "I think that could work."),
    sample("a3", "Yeah, sounds good."),
    sample("a4", "Tell me how it goes."),
    sample("a5", "That is lovely."),
    sample("a6", "I am happy for you."),
  ];
  const withOutlier = [...baseline, sample("outlier", "FUCK OFF 😂😂😂?!?!?!")];
  const baseFingerprint = buildCreatorLinguisticFingerprint("creator-emma", baseline);
  const outlierFingerprint = buildCreatorLinguisticFingerprint("creator-emma", withOutlier);

  assert.ok(baseFingerprint);
  assert.ok(outlierFingerprint);
  assert.ok(Math.abs(
    outlierFingerprint.global.profanityRate - baseFingerprint.global.profanityRate,
  ) < 0.2);
  assert.ok(Math.abs(
    outlierFingerprint.global.meanWordsPerMessage - baseFingerprint.global.meanWordsPerMessage,
  ) < 3);
  assert.ok(outlierFingerprint.global.amplitude.teasing.high < 0.6);
  assert.deepEqual(outlierFingerprint.global.preferredEmojis, []);
});

test("sparse context evidence falls back to Creator-global style until it accumulates", () => {
  const sparse = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("global-1", "That is a lovely thing to hear."),
    sample("tease-1", "nice try 😂", { context: "teasing" }),
  ]);
  const accumulated = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("tease-1", "nice try 😂", { context: "teasing" }),
    sample("tease-2", "you are such a menace lol", { context: "teasing" }),
    sample("tease-3", "shut up, you knew that already", { context: "teasing" }),
  ]);
  const sparseGuidance = buildCreatorLinguisticGuidance({
    fingerprint: sparse,
    preferences: [],
    message: "That was a nice try",
    relationshipStage: "Familiar",
  });
  const accumulatedGuidance = buildCreatorLinguisticGuidance({
    fingerprint: accumulated,
    preferences: [],
    message: "That was a nice try",
    relationshipStage: "Familiar",
  });

  assert.match(sparseGuidance, /Context-specific teasing evidence is sparse/);
  assert.match(accumulatedGuidance, /Context-specific teasing distribution \(3 samples/);
});

test("relationship familiarity can change style shape without changing sentiment authority", () => {
  const fingerprint = buildCreatorLinguisticFingerprint("creator-emma", [
    sample("new-1", "haha nice", { relationshipStage: "New" }),
    sample("new-2", "oh that's cool", { relationshipStage: "New" }),
    sample("new-3", "haha, good for you", { relationshipStage: "New" }),
    sample("close-1", "I fucking knew you would 😂", { relationshipStage: "Close" }),
    sample("close-2", "wait you actually did it 😂", { relationshipStage: "Close" }),
    sample("close-3", "no way, I knew it", { relationshipStage: "Close" }),
  ]);
  const newGuidance = buildCreatorLinguisticGuidance({
    fingerprint,
    preferences: [],
    message: "I finished it",
    relationshipStage: "New",
  });
  const closeGuidance = buildCreatorLinguisticGuidance({
    fingerprint,
    preferences: [],
    message: "I finished it",
    relationshipStage: "Close",
  });

  assert.ok(fingerprint);
  assert.notEqual(
    fingerprint.byRelationshipStage.New?.meanWordsPerMessage,
    fingerprint.byRelationshipStage.Close?.meanWordsPerMessage,
  );
  assert.match(newGuidance, /Relationship-stage New style distribution/);
  assert.match(closeGuidance, /Relationship-stage Close style distribution/);
  assert.match(newGuidance, /relationship\/context adaptation > Persona/);
  assert.match(closeGuidance, /never authority for facts, sentiment, permission, or offline intent/);
});