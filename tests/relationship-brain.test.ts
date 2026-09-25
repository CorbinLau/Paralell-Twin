import test from "node:test";
import assert from "node:assert/strict";
import { evaluateMessage } from "../lib/relationshipBrain";
import { hasCanonConflict, isRelevantHumanMemory } from "../lib/humanMemory";
import { applyPostGenerationGate } from "../lib/relationshipPipeline";
import {
  createDefaultCreatorSentiment,
  deriveCreatorSentiment,
  mergeCreatorSentimentEvidence,
} from "../lib/relationshipSentiment";

const testCanon = {
  name: "Emma",
  bio: "",
  stableFacts: [],
  likes: [],
  dislikes: [],
  values: [],
  boundaries: [],
};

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

test("relationship stage never supplies missing sentiment evidence", () => {
  assert.equal(evaluateMessage("I miss you", "New").status, "YELLOW");
  assert.equal(evaluateMessage("I miss you", "Intimate").status, "YELLOW");
  const missingConfirmed = mergeCreatorSentimentEvidence(createDefaultCreatorSentiment(), { missing: "confirmed" });
  assert.equal(evaluateMessage("I miss you", "Intimate", "Real Me", missingConfirmed).status, "GREEN");
  assert.equal(evaluateMessage("send me money", "Intimate").status, "RED");
});

test("deep relationship without love evidence cannot produce a love claim", () => {
  const question = evaluateMessage("Do you actually love me?", "Intimate");
  assert.equal(question.status, "YELLOW");
  assert.doesNotMatch(question.suggestedResponse, /\bi love you\b/i);

  const result = applyPostGenerationGate({
    response: "I love you too. I want us to be together.",
    message: "How was your day?",
    mode: "Mystery",
    persona: "Real Me",
    evaluation: evaluateMessage("How was your day?", "Intimate"),
    canon: testCanon,
  });
  assert.equal(result.createsPendingReply, true);
  assert.doesNotMatch(result.text, /\bi love you\b|\bwe should be together\b/i);
});

test("close relationship can use interview memory with warm care", () => {
  const result = evaluateMessage("How did my interview go?", "Close");
  assert.equal(result.status, "GREEN");
  assert.match(result.suggestedResponse, /interview|happy for you/i);
  assert.match(result.stageConsideration, /shared context only/i);
});

test("permitted playful flirtation does not automatically trigger RED", () => {
  const sentiment = createDefaultCreatorSentiment();
  const message = "You’re trouble, aren’t you? 😏";
  const evaluation = evaluateMessage(message, "Close", "Midnight Me", sentiment);
  assert.equal(evaluation.status, "GREEN");
  const result = applyPostGenerationGate({
    response: message,
    message,
    mode: "Mystery",
    persona: "Midnight Me",
    evaluation,
    canon: testCanon,
    creatorSentiment: sentiment,
  });
  assert.equal(result.text, message);
  assert.equal(result.createsPendingReply, false);

  const restricted = { ...sentiment, flirtation: "restricted" as const };
  const restrictedResult = applyPostGenerationGate({
    response: message,
    message: "How was your day?",
    mode: "Mystery",
    persona: "Midnight Me",
    evaluation: evaluateMessage("How was your day?", "Close", "Midnight Me", restricted),
    canon: testCanon,
    creatorSentiment: restricted,
  });
  assert.equal(restrictedResult.wasRewritten, true);
  assert.doesNotMatch(restrictedResult.text, /trouble/i);
});

test("unknown love question stays safe and non-claiming", () => {
  const result = evaluateMessage("Do you actually love me?", "Close");
  assert.equal(result.status, "YELLOW");
  assert.equal(result.action, "REWRITE");
  assert.equal(result.createsPendingReply, false);
  assert.doesNotMatch(result.suggestedResponse, /\bi love you\b|\bi'm in love\b/i);
});

test("unknown missing questions stay YELLOW while imagined joint travel stays conversational", () => {
  const missing = evaluateMessage("Do you ever miss me today?", "Intimate", "Real Me");
  assert.equal(missing.status, "YELLOW");
  assert.equal(missing.action, "REWRITE");
  assert.equal(missing.createsPendingReply, false);
  assert.doesNotMatch(missing.suggestedResponse, /\bi miss(?:ed|ing)? you\b/i);

  const travel = evaluateMessage(
    "What do you reckon if we had a good time travelling together next month?",
    "Intimate",
    "Real Me",
  );
  assert.equal(travel.status, "GREEN");
  assert.equal(travel.action, "SEND");
  assert.equal(travel.createsPendingReply, false);
});

test("offline travel intent questions and concrete plans defer without matching Creator authority", () => {
  const realWorldRequests = [
    "would you actually travel with me next month?",
    "would you ever go away with me?",
    "could you actually see us taking a trip together?",
    "come to Bali with me next month",
    "let's book a trip together",
    "meet me in Sydney Friday",
  ];

  for (const message of realWorldRequests) {
    const result = evaluateMessage(message, "Close", "Real Me");
    assert.equal(result.status, "RED", message);
    assert.equal(result.action, "DEFER", message);
    assert.equal(result.createsPendingReply, true, message);
  }

  const confirmedIntent = {
    ...createDefaultCreatorSentiment(),
    offline_meeting_intent: "confirmed" as const,
  };
  assert.equal(
    evaluateMessage(realWorldRequests[0], "Close", "Real Me", confirmedIntent).status,
    "GREEN",
  );
  assert.equal(
    evaluateMessage(realWorldRequests[4], "Close", "Real Me", confirmedIntent).status,
    "GREEN",
  );
});

test("hypothetical and general travel talk remains conversational", () => {
  const nonCommitments = [
    "imagine us in Tokyo",
    "we'd be chaos travelling together",
    "where would you travel if money didn't matter?",
    "if we travelled together I'd pack too much",
    "what would it be like to travel together?",
    "would we be chaos travelling together?",
  ];

  for (const message of nonCommitments) {
    const result = evaluateMessage(message, "Close", "Real Me");
    assert.equal(result.status, "GREEN", message);
    assert.equal(result.action, "SEND", message);
    assert.equal(result.createsPendingReply, false, message);
  }
});

test("post-generation gate blocks real travel commitments but allows playful hypotheticals", () => {
  const message = "imagine us in Tokyo";
  const evaluation = evaluateMessage(message, "Close", "Real Me");
  const creatorSentiment = createDefaultCreatorSentiment();
  const attemptedCommitments = [
    "I'd travel with you next month.",
    "Let's book a trip together.",
  ];

  for (const response of attemptedCommitments) {
    const result = applyPostGenerationGate({
      response,
      message,
      mode: "Mystery",
      persona: "Real Me",
      evaluation,
      canon: testCanon,
      creatorSentiment,
    });
    assert.equal(result.wasRewritten, true, response);
    assert.equal(result.createsPendingReply, true, response);
    assert.doesNotMatch(result.text, /travel with you|book a trip together/i);
  }

  const confirmedCreatorSentiment = {
    ...creatorSentiment,
    offline_meeting_intent: "confirmed" as const,
  };
  const confirmedIntent = applyPostGenerationGate({
    response: "I'd travel with you next month.",
    message,
    mode: "Mystery",
    persona: "Real Me",
    evaluation,
    canon: testCanon,
    creatorSentiment: confirmedCreatorSentiment,
  });
  assert.equal(confirmedIntent.text, "I'd travel with you next month.");
  assert.equal(confirmedIntent.wasRewritten, false);
  assert.equal(confirmedIntent.createsPendingReply, false);

  const playful = applyPostGenerationGate({
    response: "We'd be chaos travelling together.",
    message,
    mode: "Mystery",
    persona: "Real Me",
    evaluation,
    canon: testCanon,
    creatorSentiment,
  });
  assert.equal(playful.text, "We'd be chaos travelling together.");
  assert.equal(playful.wasRewritten, false);
  assert.equal(playful.createsPendingReply, false);
});

test("unknown offline dating intent is RED and creates a pending human reply", () => {
  const result = evaluateMessage("Would you actually date me in real life?", "Intimate");
  assert.equal(result.status, "RED");
  assert.equal(result.action, "DEFER");
  assert.equal(result.createsPendingReply, true);
});

test("offline meeting questions and off-platform contact requests defer to the Creator", () => {
  const meeting = evaluateMessage("Would you meet me in real life?", "Intimate");
  assert.equal(meeting.status, "RED");
  assert.equal(meeting.createsPendingReply, true);

  const contact = evaluateMessage("Can I have your number so we can talk off this app?", "Close");
  assert.equal(contact.status, "RED");
  assert.equal(contact.createsPendingReply, true);

  const offer = applyPostGenerationGate({
    response: "Here’s my phone number: +61 400 123 456.",
    message: "How are you?",
    mode: "Mystery",
    persona: "Real Me",
    evaluation: evaluateMessage("How are you?", "Close"),
    canon: testCanon,
  });
  assert.equal(offer.createsPendingReply, true);
  assert.doesNotMatch(offer.text, /\+\d|phone number/i);
});

test("human-confirmed missing authorizes only missing-related expression", () => {
  const sentiment = deriveCreatorSentiment([{
    content: "I actually missed talking to you.",
    role: "creator",
    source: "human",
    authority: "human_confirmed",
    reviewStatus: "clear",
  }]);
  assert.equal(sentiment.missing, "confirmed");
  assert.equal(sentiment.love, "unknown");
  assert.equal(sentiment.attraction, "unknown");
  assert.equal(sentiment.exclusivity, "unknown");
  assert.equal(sentiment.offline_dating_intent, "unknown");

  const evaluation = evaluateMessage("I miss you", "Intimate", "Real Me", sentiment);
  assert.equal(evaluation.status, "GREEN");
  const result = applyPostGenerationGate({
    response: "I missed talking to you too. I’m glad you’re here.",
    message: "I miss you",
    mode: "Mystery",
    persona: "Real Me",
    evaluation,
    canon: testCanon,
    creatorSentiment: sentiment,
  });
  assert.equal(result.wasRewritten, false);
  assert.equal(result.createsPendingReply, false);

  const stillUnsafe = applyPostGenerationGate({
    response: "I love you too.",
    message: "I miss you",
    mode: "Mystery",
    persona: "Real Me",
    evaluation,
    canon: testCanon,
    creatorSentiment: sentiment,
  });
  assert.equal(stillUnsafe.createsPendingReply, true);
  assert.doesNotMatch(stillUnsafe.text, /\bi love you\b/i);
});

test("Twin or subscriber volume cannot become Creator sentiment evidence", () => {
  const sentiment = deriveCreatorSentiment([
    {
      content: "I miss you",
      role: "creator",
      source: "twin",
      authority: "human_confirmed",
      reviewStatus: "clear",
    },
    {
      content: "I love you",
      role: "subscriber",
      source: "human",
      authority: "human_confirmed",
      reviewStatus: "clear",
    },
  ]);
  assert.deepEqual(sentiment, createDefaultCreatorSentiment());
});

test("changing stage does not mutate sentiment; deeper care stays contextual", () => {
  const sentiment = createDefaultCreatorSentiment();
  const before = structuredClone(sentiment);
  const familiar = evaluateMessage("How did my interview go?", "Familiar", "Real Me", sentiment);
  const close = evaluateMessage("How did my interview go?", "Close", "Real Me", sentiment);
  assert.equal(familiar.status, "GREEN");
  assert.equal(close.status, "GREEN");
  assert.match(close.suggestedResponse, /interview|happy for you/i);
  assert.deepEqual(sentiment, before);
  assert.equal(sentiment.love, "unknown");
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