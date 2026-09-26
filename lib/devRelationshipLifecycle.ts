import {
  extractRelationshipContinuitySignals,
} from "./relationshipContinuity";
import {
  openLoopResolutionSummary,
  selectDueOpenLoop,
} from "./presenceEvaluation";
import {
  evaluatePresencePulse,
  type QuietWindow,
} from "./presencePulse";
import {
  stablePresenceRequestId,
} from "./presenceHistory";
import type { ContinuityMemoryRow } from "./relationshipContinuityStore";

export type LifecycleScenarioId =
  | "presentation"
  | "nothing-worth-saying"
  | "independent-interview"
  | "quiet-window"
  | "saturation";

export type LifecycleAction =
  | "evaluate"
  | "record-delivery"
  | "advance-31-minutes"
  | "advance-61-minutes"
  | "advance-saturation-window"
  | "advance-to-next-due"
  | "record-human-appearance"
  | "record-subscriber-response"
  | "record-twin-response";

type LifecycleMemory = ContinuityMemoryRow & {
  sourceText: string;
  status: "active" | "resolved";
  resolution: { sourceMessageId: string; summary: string } | null;
};

type LifecycleEventKind =
  | "PRESENCE_EVALUATION"
  | "TWIN_PRESENCE_DELIVERED"
  | "HUMAN_APPEARANCE"
  | "SUBSCRIBER_RESPONSE"
  | "TWIN_RESPONSE_TRACE";

type LifecycleEvent = {
  id: string;
  kind: LifecycleEventKind;
  occurredAt: string;
  source: "system" | "twin" | "human" | "subscriber";
  sourceMessageId?: string;
  content?: string;
  decision?: "SEND" | "NO_SEND";
  reason?: string;
  delivered?: boolean;
  relatedMemoryId?: string;
  candidateMemoryId?: string;
  opportunityId?: string;
  linkedEventId?: string;
};

type LifecycleEvaluation = {
  evaluatedAt: string;
  pulseDecision: "SEND" | "NO_SEND";
  pulseReason: string;
  deliveryDecision: "SEND" | "NO_SEND";
  deliveryReason: string;
  candidateMemoryId: string | null;
  stableOpportunityId: string | null;
  evaluationEventId: string;
};

export type RelationshipLifecycleState = {
  runId: string;
  relationshipId: string;
  scenario: {
    id: LifecycleScenarioId;
    title: string;
    summary: string;
    fixtureStatus: "DEVELOPMENT_FIXTURE_ONLY";
  };
  now: string;
  timezoneName: "UTC";
  quietWindows: QuietWindow[];
  latestSubscriberActivityAt: string | null;
  latestCreatorActivityAt: string | null;
  memories: LifecycleMemory[];
  deliveredOpportunityIds: string[];
  history: LifecycleEvent[];
  lastEvaluation: LifecycleEvaluation | null;
  rhythm: {
    priorPresenceEventId: string | null;
    humanAppearanceEventId: string | null;
    subscriberResponseEventId: string | null;
    twinResponseEventId: string | null;
    twinResponseCreatedFromHumanAppearance: boolean;
  };
  actions: {
    canEvaluate: boolean;
    canRecordDelivery: boolean;
    canAdvanceToNextDue: boolean;
    canRecordHumanAppearance: boolean;
    canRecordSubscriberResponse: boolean;
    canRecordTwinResponse: boolean;
  };
};

type ScenarioDefinition = {
  id: LifecycleScenarioId;
  title: string;
  summary: string;
};

const scenarioDefinitions: ScenarioDefinition[] = [
  {
    id: "presentation",
    title: "Presentation lifecycle",
    summary: "Evaluate a due presentation, record a local Twin Presence delivery, then review the HUMAN_APPEARANCE → Subscriber response → Twin response sequence.",
  },
  {
    id: "nothing-worth-saying",
    title: "Nothing worth saying",
    summary: "No eligible opportunity exists. Pulse should return NO_SEND without inventing a reason to reach out.",
  },
  {
    id: "independent-interview",
    title: "Independent Job Interview opportunity",
    summary: "An earlier delivered presentation stays active, but must not mask the separately extracted “job interview Friday 😭” loop when it becomes due.",
  },
  {
    id: "quiet-window",
    title: "Quiet Window",
    summary: "A due presentation is present, but the configured quiet window must block it until the window ends.",
  },
  {
    id: "saturation",
    title: "Saturation / leave space",
    summary: "A due presentation is present alongside three recent local deliveries; the saturation gate must win until the rolling window clears.",
  },
];

const sessions = new Map<string, RelationshipLifecycleState>();
const MAX_SESSIONS = 64;
const BASE_NOW = "2025-01-06T10:00:00.000Z";
const QUIET_PERIOD_MINUTES = 30;

export function getLifecycleScenarioSummaries() {
  return scenarioDefinitions;
}

function cloneState(state: RelationshipLifecycleState) {
  return structuredClone(state);
}

function makeMemory(
  runId: string,
  relationshipId: string,
  scenarioId: LifecycleScenarioId,
  sourceKey: string,
  sourceText: string,
  occurrenceAt: string,
): LifecycleMemory {
  const sourceMessageId = `${runId}:source:${sourceKey}`;
  const signal = extractRelationshipContinuitySignals(sourceText, {
    occurrenceAt: new Date(occurrenceAt),
    sourceMessageId,
  }).find((item) => item.type === "OPEN_LOOP");
  if (!signal || !signal.dueAt) {
    throw new Error(`The ${sourceKey} fixture did not produce a due Open Loop.`);
  }
  return {
    id: `${runId}:${scenarioId}:${sourceKey}`,
    relationship_id: relationshipId,
    source_message_id: sourceMessageId,
    source_type: signal.sourceType,
    created_at: signal.observedAt,
    memory_type: "OPEN_LOOP",
    normalized_key: signal.normalizedKey,
    content: signal.safeSummary,
    confidence: signal.confidence,
    due_at: signal.dueAt,
    expires_at: null,
    evidence_count: 1,
    last_referenced_at: signal.observedAt,
    safe_for_proactive: signal.safeForProactive,
    metadata: { fixtureStatus: "DEVELOPMENT_FIXTURE_ONLY" },
    sourceText,
    status: "active",
    resolution: null,
  };
}

function pushEvent(
  state: RelationshipLifecycleState,
  event: Omit<LifecycleEvent, "id">,
) {
  const created = { ...event, id: `${state.runId}:event:${state.history.length + 1}` };
  state.history.push(created);
  return created;
}

function recordSeededDelivery(
  state: RelationshipLifecycleState,
  memory: LifecycleMemory,
  occurredAt: string,
) {
  const opportunityId = stablePresenceRequestId(state.relationshipId, memory.id);
  const evaluation = pushEvent(state, {
    kind: "PRESENCE_EVALUATION",
    occurredAt,
    source: "system",
    decision: "SEND",
    reason: "DUE_OPEN_LOOP",
    delivered: true,
    relatedMemoryId: memory.id,
    candidateMemoryId: memory.id,
    opportunityId,
  });
  const delivery = pushEvent(state, {
    kind: "TWIN_PRESENCE_DELIVERED",
    occurredAt,
    source: "twin",
    relatedMemoryId: memory.id,
    opportunityId,
    linkedEventId: evaluation.id,
  });
  state.deliveredOpportunityIds.push(memory.id);
  state.rhythm.priorPresenceEventId = delivery.id;
}

function newSession(runId: string, scenarioId: LifecycleScenarioId): RelationshipLifecycleState {
  const definition = scenarioDefinitions.find((item) => item.id === scenarioId);
  if (!definition) throw new Error("Unknown lifecycle scenario.");
  const relationshipId = `${runId}:relationship:${scenarioId}`;
  const state: RelationshipLifecycleState = {
    runId,
    relationshipId,
    scenario: { ...definition, fixtureStatus: "DEVELOPMENT_FIXTURE_ONLY" },
    now: BASE_NOW,
    timezoneName: "UTC",
    quietWindows: scenarioId === "quiet-window"
      ? [{ start: "08:00", end: "11:00" }]
      : [],
    latestSubscriberActivityAt: null,
    latestCreatorActivityAt: null,
    memories: [],
    deliveredOpportunityIds: [],
    history: [],
    lastEvaluation: null,
    rhythm: {
      priorPresenceEventId: null,
      humanAppearanceEventId: null,
      subscriberResponseEventId: null,
      twinResponseEventId: null,
      twinResponseCreatedFromHumanAppearance: false,
    },
    actions: {
      canEvaluate: true,
      canRecordDelivery: false,
      canAdvanceToNextDue: false,
      canRecordHumanAppearance: false,
      canRecordSubscriberResponse: false,
      canRecordTwinResponse: false,
    },
  };

  if (scenarioId !== "nothing-worth-saying") {
    const presentation = makeMemory(
      runId,
      relationshipId,
      scenarioId,
      "presentation",
      "I've got a huge presentation tomorrow",
      "2025-01-05T08:00:00.000Z",
    );
    state.memories.push(presentation);
  }

  if (scenarioId === "independent-interview") {
    const interview = makeMemory(
      runId,
      relationshipId,
      scenarioId,
      "interview",
      "job interview Friday 😭",
      BASE_NOW,
    );
    state.memories.push(interview);
    recordSeededDelivery(state, presentationMemory(state)!, "2025-01-06T09:30:00.000Z");
  }

  if (scenarioId === "saturation") {
    for (let index = 1; index <= 3; index += 1) {
      const opportunityId = `${runId}:recent-fixture-opportunity:${index}`;
      const stableId = stablePresenceRequestId(relationshipId, opportunityId);
      const occurredAt = new Date(new Date(BASE_NOW).getTime() - index * 60 * 60_000).toISOString();
      const evaluation = pushEvent(state, {
        kind: "PRESENCE_EVALUATION",
        occurredAt,
        source: "system",
        decision: "SEND",
        reason: "DUE_OPEN_LOOP",
        delivered: true,
        opportunityId: stableId,
      });
      pushEvent(state, {
        kind: "TWIN_PRESENCE_DELIVERED",
        occurredAt,
        source: "twin",
        opportunityId: stableId,
        linkedEventId: evaluation.id,
      });
      state.deliveredOpportunityIds.push(opportunityId);
    }
  }

  refreshActions(state);
  return state;
}

function presentationMemory(state: RelationshipLifecycleState) {
  return state.memories.find((memory) => memory.source_message_id?.endsWith(":source:presentation"));
}

function latestEvent(state: RelationshipLifecycleState, kind: LifecycleEventKind) {
  return [...state.history].reverse().find((event) => event.kind === kind);
}

function refreshActions(state: RelationshipLifecycleState) {
  const delivered = state.history.filter((event) => event.kind === "TWIN_PRESENCE_DELIVERED");
  const latestDelivery = delivered.at(-1);
  const hasAppearanceForDelivery = latestDelivery
    ? state.history.some((event) => event.kind === "HUMAN_APPEARANCE" && event.linkedEventId === latestDelivery.id)
    : false;
  const appearance = latestEvent(state, "HUMAN_APPEARANCE");
  const subscriberResponseAfterAppearance = appearance
    ? state.history.some((event) =>
        event.kind === "SUBSCRIBER_RESPONSE" &&
        event.linkedEventId === appearance.id &&
        new Date(event.occurredAt).getTime() >= new Date(appearance.occurredAt).getTime(),
      )
    : false;
  const hasFutureDue = state.memories.some((memory) =>
    memory.status === "active" && memory.due_at &&
    new Date(memory.due_at).getTime() > new Date(state.now).getTime() &&
    !state.deliveredOpportunityIds.includes(memory.id),
  );
  state.actions = {
    canEvaluate: true,
    canRecordDelivery: state.lastEvaluation?.deliveryDecision === "SEND" &&
      Boolean(state.lastEvaluation.candidateMemoryId) &&
      !state.deliveredOpportunityIds.includes(state.lastEvaluation.candidateMemoryId!),
    canAdvanceToNextDue: state.scenario.id === "independent-interview" && hasFutureDue,
    canRecordHumanAppearance: Boolean(latestDelivery && !hasAppearanceForDelivery),
    canRecordSubscriberResponse: Boolean(appearance && !subscriberResponseAfterAppearance),
    canRecordTwinResponse: Boolean(appearance && subscriberResponseAfterAppearance &&
      !state.rhythm.twinResponseCreatedFromHumanAppearance),
  };
}

export function resetLifecycleSession(runId: string, scenarioId: LifecycleScenarioId) {
  if (sessions.size >= MAX_SESSIONS) {
    const oldestRunId = sessions.keys().next().value as string | undefined;
    if (oldestRunId) sessions.delete(oldestRunId);
  }
  const state = newSession(runId, scenarioId);
  sessions.set(runId, state);
  return cloneState(state);
}

export function getLifecycleSession(runId: string) {
  const state = sessions.get(runId);
  return state ? cloneState(state) : null;
}

function requireSession(runId: string) {
  const state = sessions.get(runId);
  if (!state) throw new Error("Lifecycle session not found. Reset the scenario and try again.");
  return state;
}

function recentDeliveredCount(state: RelationshipLifecycleState) {
  const now = new Date(state.now).getTime();
  const dayAgo = now - 24 * 60 * 60_000;
  return state.history.filter((event) =>
    event.kind === "TWIN_PRESENCE_DELIVERED" &&
    new Date(event.occurredAt).getTime() <= now &&
    new Date(event.occurredAt).getTime() >= dayAgo,
  ).length;
}

function evaluate(state: RelationshipLifecycleState) {
  const now = new Date(state.now);
  const activeLoops = state.memories.filter((memory) => memory.status === "active");
  const deliveredIds = new Set(state.deliveredOpportunityIds);
  const candidate = selectDueOpenLoop(activeLoops, now, deliveredIds);
  const pulse = evaluatePresencePulse({
    now: state.now,
    subscriberBoundaryActive: false,
    pendingHumanReply: false,
    creatorAvailable: true,
    presenceEnabled: true,
    intensity: "NORMAL",
    timezoneName: state.timezoneName,
    quietWindows: state.quietWindows,
    currentConversationState: "IDLE",
    recentSubscriberActivityAt: state.latestSubscriberActivityAt ?? undefined,
    recentCreatorActivityAt: state.latestCreatorActivityAt ?? undefined,
    activityQuietPeriodMinutes: QUIET_PERIOD_MINUTES,
    openLoops: candidate && candidate.due_at
      ? [{ dueAt: candidate.due_at, confidence: candidate.confidence }]
      : [],
    recentPushes: recentDeliveredCount(state),
    recentReplies: 0,
    recentMediaCount: 0,
  });

  let deliveryDecision = pulse.decision;
  let deliveryReason: string = pulse.reason;
  if (pulse.decision === "SEND" && candidate && deliveredIds.has(candidate.id)) {
    deliveryDecision = "NO_SEND";
    deliveryReason = "ALREADY_DELIVERED";
  }
  const selectedOpportunityId = candidate
    ? stablePresenceRequestId(state.relationshipId, candidate.id)
    : null;
  const event = pushEvent(state, {
    kind: "PRESENCE_EVALUATION",
    occurredAt: state.now,
    source: "system",
    decision: deliveryDecision,
    reason: deliveryReason,
    delivered: false,
    candidateMemoryId: candidate?.id,
    ...(pulse.trigger === "OPEN_LOOP" && candidate ? { relatedMemoryId: candidate.id } : {}),
    ...(pulse.trigger === "OPEN_LOOP" && selectedOpportunityId
      ? { opportunityId: selectedOpportunityId }
      : {}),
  });
  state.lastEvaluation = {
    evaluatedAt: state.now,
    pulseDecision: pulse.decision,
    pulseReason: pulse.reason,
    deliveryDecision,
    deliveryReason,
    candidateMemoryId: candidate?.id ?? null,
    stableOpportunityId: selectedOpportunityId,
    evaluationEventId: event.id,
  };
}

function recordDelivery(state: RelationshipLifecycleState) {
  const evaluation = state.lastEvaluation;
  if (!evaluation || evaluation.deliveryDecision !== "SEND" || !evaluation.candidateMemoryId) {
    throw new Error("Only a SEND decision with a current Open Loop can be recorded as a local delivery.");
  }
  if (state.deliveredOpportunityIds.includes(evaluation.candidateMemoryId)) {
    throw new Error("This opportunity already has a local delivery.");
  }
  const memory = state.memories.find((item) => item.id === evaluation.candidateMemoryId);
  if (!memory) throw new Error("The selected Open Loop is no longer available.");
  state.deliveredOpportunityIds.push(memory.id);
  const evaluationEvent = state.history.find((event) => event.id === evaluation.evaluationEventId);
  if (evaluationEvent) evaluationEvent.delivered = true;
  const delivery = pushEvent(state, {
    kind: "TWIN_PRESENCE_DELIVERED",
    occurredAt: state.now,
    source: "twin",
    relatedMemoryId: memory.id,
    opportunityId: evaluation.stableOpportunityId ?? undefined,
    linkedEventId: evaluation.evaluationEventId,
  });
  state.rhythm.priorPresenceEventId = delivery.id;
  state.latestCreatorActivityAt = state.now;
}

function advanceMinutes(state: RelationshipLifecycleState, minutes: number) {
  state.now = new Date(new Date(state.now).getTime() + minutes * 60_000).toISOString();
}

function advanceToNextDue(state: RelationshipLifecycleState) {
  const now = new Date(state.now).getTime();
  const next = state.memories
    .filter((memory) => memory.status === "active" && memory.due_at &&
      new Date(memory.due_at).getTime() > now &&
      !state.deliveredOpportunityIds.includes(memory.id))
    .sort((left, right) => new Date(left.due_at!).getTime() - new Date(right.due_at!).getTime())[0];
  if (!next?.due_at) throw new Error("No independent future opportunity is available to advance to.");
  state.now = new Date(new Date(next.due_at).getTime() + 60_000).toISOString();
}

function recordHumanAppearance(state: RelationshipLifecycleState) {
  const delivery = latestEvent(state, "TWIN_PRESENCE_DELIVERED");
  if (!delivery) throw new Error("Record a local Twin Presence delivery before adding HUMAN_APPEARANCE.");
  const event = pushEvent(state, {
    kind: "HUMAN_APPEARANCE",
    occurredAt: state.now,
    source: "human",
    sourceMessageId: `${state.runId}:source:human-appearance-${state.history.length + 1}`,
    content: "Human-authored Creator appearance in the relationship.",
    relatedMemoryId: delivery.relatedMemoryId,
    linkedEventId: delivery.id,
  });
  state.rhythm.humanAppearanceEventId = event.id;
  state.latestCreatorActivityAt = state.now;
}

function recordSubscriberResponse(state: RelationshipLifecycleState) {
  const appearance = latestEvent(state, "HUMAN_APPEARANCE");
  if (!appearance) throw new Error("A HUMAN_APPEARANCE event is required before a Subscriber response.");
  const memory = state.memories.find((item) => item.id === appearance.relatedMemoryId);
  const message = memory && /interview/i.test(memory.normalized_key)
    ? "The interview went really well."
    : "I think I nailed it.";
  const sourceMessageId = `${state.runId}:source:subscriber-response-${state.history.length + 1}`;
  const event = pushEvent(state, {
    kind: "SUBSCRIBER_RESPONSE",
    occurredAt: state.now,
    source: "subscriber",
    sourceMessageId,
    content: message,
    relatedMemoryId: memory?.id,
    linkedEventId: appearance.id,
  });
  state.rhythm.subscriberResponseEventId = event.id;
  state.latestSubscriberActivityAt = state.now;
  if (memory?.status === "active") {
    const summary = openLoopResolutionSummary(memory.normalized_key, message);
    if (summary) {
      memory.status = "resolved";
      memory.resolution = { sourceMessageId, summary };
    }
  }
}

function recordTwinResponse(state: RelationshipLifecycleState) {
  const appearance = latestEvent(state, "HUMAN_APPEARANCE");
  const response = latestEvent(state, "SUBSCRIBER_RESPONSE");
  if (!appearance || !response || response.linkedEventId !== appearance.id) {
    throw new Error("A Subscriber response after HUMAN_APPEARANCE is required first.");
  }
  const event = pushEvent(state, {
    kind: "TWIN_RESPONSE_TRACE",
    occurredAt: state.now,
    source: "twin",
    content: "Local relationship-rhythm trace only; no response was generated or sent.",
    relatedMemoryId: response.relatedMemoryId,
    linkedEventId: appearance.id,
  });
  state.rhythm.twinResponseEventId = event.id;
  state.rhythm.twinResponseCreatedFromHumanAppearance = true;
  state.latestCreatorActivityAt = state.now;
}

export function applyLifecycleAction(runId: string, action: LifecycleAction) {
  const state = requireSession(runId);
  switch (action) {
    case "evaluate":
      evaluate(state);
      break;
    case "record-delivery":
      recordDelivery(state);
      break;
    case "advance-31-minutes":
      advanceMinutes(state, 31);
      break;
    case "advance-61-minutes":
      advanceMinutes(state, 61);
      break;
    case "advance-saturation-window":
      advanceMinutes(state, 25 * 60 + 1);
      break;
    case "advance-to-next-due":
      advanceToNextDue(state);
      break;
    case "record-human-appearance":
      recordHumanAppearance(state);
      break;
    case "record-subscriber-response":
      recordSubscriberResponse(state);
      break;
    case "record-twin-response":
      recordTwinResponse(state);
      break;
    default: {
      const exhaustive: never = action;
      throw new Error(`Unsupported lifecycle action: ${exhaustive}`);
    }
  }
  refreshActions(state);
  return cloneState(state);
}
