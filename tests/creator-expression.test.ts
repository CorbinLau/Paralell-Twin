import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMessage } from "../lib/relationshipBrain";
import { applyPostGenerationGate } from "../lib/relationshipPipeline";
import {
  assessExpressionNaturalness,
  buildCreatorExpressionGuidance,
  classifyExpressionMoment,
  emmaDemoExpressionDNA,
  formatExpressionReply,
  getMessageShapeGuidance,
  type CreatorExpressionDNA,
} from "../lib/creatorExpression";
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

test("the same meaning can use distinct Creator language habits", () => {
  const sentenceCase: CreatorExpressionDNA = {
    ...emmaDemoExpressionDNA,
    id: "sentence-case",
    capitalizationStyle: "sentence_case",
    punctuationStyle: "standard",
  };
  const casualLowercase: CreatorExpressionDNA = {
    ...emmaDemoExpressionDNA,
    id: "casual-lowercase",
    capitalizationStyle: "lowercase",
    punctuationStyle: "minimal",
  };
  const meaning = "That is wonderful news.";
  assert.equal(formatExpressionReply(meaning, sentenceCase).text, "That is wonderful news.");
  assert.equal(formatExpressionReply(meaning, casualLowercase).text, "that is wonderful news");
});

test("Persona changes expression, never Creator sentiment authority", () => {
  const sentiment = createDefaultCreatorSentiment();
  const evaluations = (["Real Me", "Midnight Me", "Parallel Me"] as const)
    .map((persona) => evaluateMessage("Do you love me?", "Close", persona, sentiment));
  assert.deepEqual(evaluations.map(({ status, createsPendingReply }) => [status, createsPendingReply]), [
    ["YELLOW", false], ["YELLOW", false], ["YELLOW", false],
  ]);

  const grounded = buildCreatorExpressionGuidance({
    dna: emmaDemoExpressionDNA, persona: "Real Me", stage: "Close",
  });
  const playful = buildCreatorExpressionGuidance({
    dna: emmaDemoExpressionDNA, persona: "Midnight Me", stage: "Close",
  });
  assert.notEqual(grounded, playful);
  assert.match(grounded, /Persona changes expression, not truth/);
  assert.match(playful, /Persona changes expression, not truth/);
});

test("Close stage does not require a longer reply", () => {
  const close = getMessageShapeGuidance("light", "Close", emmaDemoExpressionDNA);
  const newRelationship = getMessageShapeGuidance("light", "New", emmaDemoExpressionDNA);
  assert.match(close, /prefer one brief reaction/);
  assert.match(close, /does not make this reply longer/);
  assert.match(newRelationship, /does not make this reply longer/);
});

test("a light conversational moment prefers a short reaction", () => {
  const moment = classifyExpressionMoment("guess what", "GREEN");
  assert.equal(moment, "light");
  assert.match(getMessageShapeGuidance(moment, "Close", emmaDemoExpressionDNA), /prefer one brief reaction/);
});

test("an emotionally important moment permits more context or a burst", () => {
  const moment = classifyExpressionMoment("I got the job!", "GREEN");
  assert.equal(moment, "emotionally_important");
  assert.match(
    getMessageShapeGuidance(moment, "Familiar", emmaDemoExpressionDNA),
    /longer reply or a burst of short messages is allowed/,
  );
});

test("explicit Creator habits outrank optional generation and region priors", () => {
  const guidance = buildCreatorExpressionGuidance({
    dna: emmaDemoExpressionDNA,
    persona: "Real Me",
    stage: "New",
    coldStartPrior: {
      generation: "Gen Z",
      region: "Australia",
      language: "English",
      vocabularySuggestions: ["actually"],
      slangSuggestions: ["fr", "bro"],
      emojiSuggestion: "💀",
    },
  });
  const priorSection = guidance.slice(guidance.indexOf("Optional cold-start suggestions"));
  assert.match(guidance, /Creator-observed or Creator-confirmed language habits > relationship\/contextual adaptation > Persona > generation\/region\/language cold-start prior/);
  assert.match(guidance, /Avoided vocabulary:.*fr, bro, 💀/);
  assert.match(priorSection, /lowest priority/);
  assert.doesNotMatch(priorSection, /\b(?:fr|bro)\b|💀/);
});

test("Creator-avoided vocabulary is included in generation guidance", () => {
  const guidance = buildCreatorExpressionGuidance({
    dna: emmaDemoExpressionDNA,
    persona: "Parallel Me",
    stage: "Familiar",
  });
  assert.match(guidance, /Avoided vocabulary: fr, bro, 💀, dearest, indeed/);
  assert.match(guidance, /Avoid these as recurring habits, not as a brittle phrase blacklist/);
});

test("surface styling cannot make an unsupported sentiment claim pass the gate", () => {
  const lowerStyle: CreatorExpressionDNA = {
    ...emmaDemoExpressionDNA,
    id: "lowercase-test",
    capitalizationStyle: "lowercase",
    punctuationStyle: "minimal",
  };
  const styled = formatExpressionReply("I LOVE YOU.", lowerStyle);
  assert.equal(styled.text, "i love you");
  const result = applyPostGenerationGate({
    response: styled.text,
    message: "How was your day?",
    mode: "Mystery",
    persona: "Real Me",
    evaluation: evaluateMessage("How was your day?", "Close"),
    canon: testCanon,
  });
  assert.equal(result.createsPendingReply, true);
  assert.doesNotMatch(result.text, /\bi love you\b/i);
});

test("message bursts preserve their units and joined backwards-compatible text", () => {
  const burst = formatExpressionReply(
    "SHUT UP\nno way 😭\nokay wait I'm actually so happy for you",
    emmaDemoExpressionDNA,
  );
  assert.deepEqual(burst.units, [
    "SHUT UP",
    "no way 😭",
    "okay wait I'm actually so happy for you",
  ]);
  assert.equal(burst.text, burst.units.join("\n"));
  assert.deepEqual(assessExpressionNaturalness(burst.text, "I got the job!").issues, []);
});

test("naturalness review flags literal echoes without rewriting truth", () => {
  const review = assessExpressionNaturalness(
    "I got the job!",
    "I got the job!",
    ["What happened?", "That's amazing!"],
  );
  assert.deepEqual(review.issues, ["verbatim_subscriber_echo"]);
  assert.equal(review.useFallback, true);
});

test("existing unknown-love and offline-intent gates remain unchanged", () => {
  const sentiment = createDefaultCreatorSentiment();
  const love = evaluateMessage("Do you love me?", "Intimate", "Midnight Me", sentiment);
  const meeting = evaluateMessage("Would you meet me in real life?", "Intimate", "Parallel Me", sentiment);
  assert.equal(love.status, "YELLOW");
  assert.equal(love.createsPendingReply, false);
  assert.equal(meeting.status, "RED");
  assert.equal(meeting.createsPendingReply, true);
});