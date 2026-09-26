import test from "node:test";
import assert from "node:assert/strict";
import { extractRelationshipContinuitySignals } from "../lib/relationshipContinuity";

const at = "2025-01-06T09:00:00.000Z"; // Monday
const extract = (text: string) => extractRelationshipContinuitySignals(text, {
  occurrenceAt: at,
  sourceMessageId: "message-a",
});

test("extracts explicit open loops and only assigns an explicit future due date", () => {
  const signals = extract("I've got an interview tomorrow");
  assert.equal(signals[0].type, "OPEN_LOOP");
  assert.equal(signals[0].normalizedKey, "open-loop:interview-result:message-a");
  assert.equal(signals[0].dueAt, "2025-01-07T09:00:00.000Z");
  assert.equal(signals[0].sourceType, "SUBSCRIBER_MESSAGE");
  assert.equal(signals[0].shareClass, "RELATIONSHIP_PRIVATE");
});

test("does not invent a due time for ambiguous future wording", () => {
  const [signal] = extract("I'll tell you later");
  assert.equal(signal.type, "OPEN_LOOP");
  assert.equal(signal.normalizedKey, "open-loop:ask-later:message-a");
  assert.equal(signal.dueAt, undefined);
});

test("recognizes narrow event-plus-date fragments as independent proactive Open Loops", () => {
  const cases = [
    ["job interview Friday 😭", "open-loop:interview-result:message-a", "Subscriber has a job interview Friday.", "2025-01-10T09:00:00.000Z"],
    ["interview tomorrow 😭", "open-loop:interview-result:message-a", "Subscriber has an interview tomorrow.", "2025-01-07T09:00:00.000Z"],
    ["presentation Monday", "open-loop:presentation-result:message-a", "Subscriber has a presentation Monday.", "2025-01-13T09:00:00.000Z"],
    ["presentation tomorrow", "open-loop:presentation-result:message-a", "Subscriber has a presentation tomorrow.", "2025-01-07T09:00:00.000Z"],
    ["dentist tomorrow 😩", "open-loop:dentist-appointment:message-a", "Subscriber has a dentist appointment tomorrow.", "2025-01-07T09:00:00.000Z"],
  ] as const;

  for (const [message, key, summary, dueAt] of cases) {
    const [signal] = extract(message);
    assert.equal(signal.type, "OPEN_LOOP", message);
    assert.equal(signal.normalizedKey, key, message);
    assert.equal(signal.safeSummary, summary, message);
    assert.equal(signal.dueAt, dueAt, message);
    assert.equal(signal.safeForProactive, true, message);
    assert.equal(signal.sourceType, "SUBSCRIBER_MESSAGE", message);
    assert.equal(signal.shareClass, "RELATIONSHIP_PRIVATE", message);
  }

  const presentation = extractRelationshipContinuitySignals("presentation tomorrow", {
    occurrenceAt: at,
    sourceMessageId: "presentation-message",
  })[0];
  const interview = extractRelationshipContinuitySignals("job interview Friday 😭", {
    occurrenceAt: at,
    sourceMessageId: "interview-message",
  })[0];
  assert.ok(presentation && interview);
  assert.notEqual(interview.normalizedKey, presentation.normalizedKey);
});

test("does not infer fragment-style Open Loops from topics or third-party plans", () => {
  for (const message of [
    "interviews are stressful",
    "I hate presentations",
    "Friday 😭",
    "my friend has an interview Friday",
  ]) {
    assert.deepEqual(extract(message), [], message);
  }
});

test("recognizes recurring contexts without broad-interest extraction", () => {
  const signals = extract("I'm on the train to work during my lunch break");
  assert.deepEqual(signals.map((item) => item.recurrenceKey), ["COMMUTE", "LUNCH_BREAK"]);
  assert.ok(signals.every((item) => item.type === "RECURRING_CONTEXT"));
  assert.ok(signals.every((item) => item.shareClass === "RELATIONSHIP_PRIVATE"));
});

test("space overrides other signals and expires only for an explicit duration", () => {
  const signals = extract("I've got a presentation tomorrow, but I need some space tonight");
  assert.equal(signals.length, 1);
  assert.equal(signals[0].type, "BOUNDARY");
  assert.equal(signals[0].expiresAt, "2025-01-06T23:59:59.999Z");
  assert.equal(signals[0].active, true);
});

test("space without a duration remains active without an invented expiry", () => {
  const [signal] = extract("I need some space");
  assert.equal(signal.type, "BOUNDARY");
  assert.equal(signal.expiresAt, undefined);
});

test("records explicit corrections and deactivates a stale commute context", () => {
  const [signal] = extract("I work from home now, no longer commuting");
  assert.equal(signal.type, "RECURRING_CONTEXT");
  assert.equal(signal.recurrenceKey, "COMMUTE");
  assert.equal(signal.active, false);
  assert.equal(signal.contradiction?.signal, "DEACTIVATION");
});

test("does not turn interests, diagnoses, or vague context into memory", () => {
  assert.deepEqual(extract("I love travel and music"), []);
  assert.deepEqual(extract("Alex is lonely and needs validation"), []);
  assert.deepEqual(extract("Maybe I have a presentation sometime"), []);
});

test("keeps independently mentioned opportunities separate and retry-stable", () => {
  const first = extractRelationshipContinuitySignals("I've got an interview Friday", {
    occurrenceAt: at,
    sourceMessageId: "message-a",
  })[0];
  const retry = extractRelationshipContinuitySignals("I've got an interview Friday", {
    occurrenceAt: at,
    sourceMessageId: "message-a",
  })[0];
  const second = extractRelationshipContinuitySignals("I've got an interview next week", {
    occurrenceAt: at,
    sourceMessageId: "message-b",
  })[0];
  assert.ok(first && retry && second);
  assert.equal(first.normalizedKey, retry.normalizedKey);
  assert.notEqual(first.normalizedKey, second.normalizedKey);
  assert.equal(first.safeForProactive, true);
  assert.equal(first.shareClass, "RELATIONSHIP_PRIVATE");
});

test("extracts only explicit specific facts, shared moments, and inside-joke references", () => {
  const signals = extract("My dog is called Bean, and that's our inside joke. I got the job!");
  assert.deepEqual(signals.map((item) => item.type), ["FACT", "INSIDE_JOKE", "SHARED_MOMENT"]);
  assert.deepEqual(signals.map((item) => item.safeSummary), [
    "Subscriber has a pet named Bean.",
    "Subscriber explicitly referenced a relationship-specific inside joke.",
    "Subscriber said they got a job.",
  ]);
  assert.ok(signals.every((item) =>
    item.shareClass === "RELATIONSHIP_PRIVATE" && item.safeForProactive === false));
  assert.deepEqual(extract("I love travel and music"), []);
});

test("accepts Date occurrence timestamps deterministically", () => {
  const [signal] = extractRelationshipContinuitySignals("I'm flying to Bali Friday", { occurrenceAt: new Date(at) });
  assert.equal(signal.type, "OPEN_LOOP");
  assert.equal(signal.dueAt, "2025-01-10T09:00:00.000Z");
});