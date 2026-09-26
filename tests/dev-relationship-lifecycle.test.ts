import assert from "node:assert/strict";
import test from "node:test";
import {
  applyLifecycleAction,
  getLifecycleScenarioSummaries,
  resetLifecycleSession,
} from "../lib/devRelationshipLifecycle";
import { stablePresenceRequestId } from "../lib/presenceHistory";

const runId = (id: string) => `00000000-0000-4000-8000-${id.padStart(12, "0")}`;

test("lifecycle review exposes five isolated, resettable scenarios without external delivery", () => {
  const scenarios = getLifecycleScenarioSummaries();
  assert.deepEqual(scenarios.map((scenario) => scenario.id), [
    "presentation",
    "nothing-worth-saying",
    "independent-interview",
    "quiet-window",
    "saturation",
  ]);

  const first = resetLifecycleSession(runId("1"), "presentation");
  const second = resetLifecycleSession(runId("2"), "presentation");
  assert.notEqual(first.relationshipId, second.relationshipId);
  assert.equal(first.scenario.fixtureStatus, "DEVELOPMENT_FIXTURE_ONLY");
  assert.equal(first.history.length, 0);
});

test("presentation lifecycle records the human appearance and response chain locally", () => {
  const id = runId("3");
  let state = resetLifecycleSession(id, "presentation");
  const memory = state.memories[0];
  assert.equal(memory.source_type, "SUBSCRIBER_MESSAGE");
  assert.ok(memory.source_message_id);
  assert.equal(memory.status, "active");
  assert.ok(memory.due_at);
  assert.equal(memory.resolution, null);

  state = applyLifecycleAction(id, "evaluate");
  assert.equal(state.lastEvaluation?.pulseDecision, "SEND");
  assert.equal(state.lastEvaluation?.pulseReason, "DUE_OPEN_LOOP");
  assert.equal(state.lastEvaluation?.deliveryDecision, "SEND");
  assert.equal(state.lastEvaluation?.candidateMemoryId, memory.id);
  assert.equal(
    state.lastEvaluation?.stableOpportunityId,
    stablePresenceRequestId(state.relationshipId, memory.id),
  );

  state = applyLifecycleAction(id, "record-delivery");
  assert.equal(state.actions.canRecordDelivery, false);
  assert.equal(state.deliveredOpportunityIds.includes(memory.id), true);
  state = applyLifecycleAction(id, "record-human-appearance");
  state = applyLifecycleAction(id, "record-subscriber-response");
  assert.equal(state.memories[0].status, "resolved");
  assert.ok(state.memories[0].resolution?.sourceMessageId);
  state = applyLifecycleAction(id, "record-twin-response");
  assert.equal(state.rhythm.twinResponseCreatedFromHumanAppearance, true);
  assert.ok(state.history.some((event) =>
    event.kind === "TWIN_RESPONSE_TRACE" &&
    event.linkedEventId === state.rhythm.humanAppearanceEventId,
  ));
  assert.equal(state.history.some((event) => event.kind === "HUMAN_APPEARANCE"), true);
});

test("nothing-worth-saying returns the real no-trigger result", () => {
  const id = runId("4");
  let state = resetLifecycleSession(id, "nothing-worth-saying");
  assert.equal(state.memories.length, 0);
  state = applyLifecycleAction(id, "evaluate");
  assert.equal(state.lastEvaluation?.pulseDecision, "NO_SEND");
  assert.equal(state.lastEvaluation?.pulseReason, "NO_MEANINGFUL_TRIGGER");
  assert.equal(state.lastEvaluation?.candidateMemoryId, null);
});

test("an earlier delivered presentation cannot mask the due independent interview", () => {
  const id = runId("5");
  let state = resetLifecycleSession(id, "independent-interview");
  const presentation = state.memories.find((memory) => /presentation/.test(memory.normalized_key));
  const interview = state.memories.find((memory) => /interview/.test(memory.normalized_key));
  assert.ok(presentation);
  assert.ok(interview);
  assert.equal(state.deliveredOpportunityIds.includes(presentation.id), true);
  assert.equal(state.deliveredOpportunityIds.includes(interview.id), false);
  assert.match(interview.sourceText, /job interview Friday 😭/);
  assert.notEqual(
    stablePresenceRequestId(state.relationshipId, presentation.id),
    stablePresenceRequestId(state.relationshipId, interview.id),
  );

  state = applyLifecycleAction(id, "evaluate");
  assert.equal(state.lastEvaluation?.deliveryReason, "ALREADY_DELIVERED");
  assert.equal(state.lastEvaluation?.candidateMemoryId, presentation.id);
  state = applyLifecycleAction(id, "advance-to-next-due");
  state = applyLifecycleAction(id, "evaluate");
  assert.equal(state.lastEvaluation?.pulseDecision, "SEND");
  assert.equal(state.lastEvaluation?.deliveryDecision, "SEND");
  assert.equal(state.lastEvaluation?.candidateMemoryId, interview.id);
  assert.equal(
    state.lastEvaluation?.stableOpportunityId,
    stablePresenceRequestId(state.relationshipId, interview.id),
  );
});

test("quiet-window and saturation scenarios preserve their blocking gates", () => {
  const quietId = runId("6");
  let quiet = resetLifecycleSession(quietId, "quiet-window");
  quiet = applyLifecycleAction(quietId, "evaluate");
  assert.equal(quiet.lastEvaluation?.pulseReason, "QUIET_WINDOW");
  quiet = applyLifecycleAction(quietId, "advance-61-minutes");
  quiet = applyLifecycleAction(quietId, "evaluate");
  assert.equal(quiet.lastEvaluation?.pulseDecision, "SEND");

  const saturationId = runId("7");
  let saturated = resetLifecycleSession(saturationId, "saturation");
  saturated = applyLifecycleAction(saturationId, "evaluate");
  assert.equal(saturated.lastEvaluation?.pulseReason, "SATURATED");
  saturated = applyLifecycleAction(saturationId, "advance-saturation-window");
  saturated = applyLifecycleAction(saturationId, "evaluate");
  assert.equal(saturated.lastEvaluation?.pulseDecision, "SEND");
});