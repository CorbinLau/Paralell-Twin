import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import {
  isCalibrationStyleTag,
  buildCreatorLinguisticFingerprint,
  calibrationStyleTags,
  classifyLinguisticContext,
  inferInteractionMoves,
  isGlobalCalibrationSignal,
  isTwinPreviewFeedback,
  type CalibrationStyleTag,
  type CreatorCalibrationSignals,
  type CreatorEvidenceProvenance,
  type CreatorLinguisticSample,
  type InteractionMoveEvidence,
  type LinguisticContext,
} from "./creatorFingerprint";
import {
  buildCalibrationSummary,
  calibrationComparisons,
  calibrationProbes,
  calibrationStepKeysFor,
  calibrationStepNumber,
  calibrationStepNumberFor,
  calibrationStepKeys,
  calibrationTotalSteps,
  createCalibrationTwinReply,
  getAdaptiveComparisonPlan,
  getCalibrationStep,
  inferCalibrationStyleTags,
  nextAdaptiveCalibrationStepKey,
  nextCalibrationStepKey,
  type AdaptiveCalibrationComparison,
  type CalibrationComparison,
  type CreatorCalibrationProvenance,
} from "./creatorCalibration";

type DbClient = {
  query: <T = unknown>(text: string, values?: unknown[]) => Promise<{ rows: T[]; rowCount?: number | null }>;
  release: () => void;
};
type DbQuery = Pick<DbClient, "query">;

type SessionRow = {
  id: string;
  creator_id: string;
  current_step: string;
  status: "in_progress" | "complete";
  created_at: Date;
  updated_at: Date;
  calibration_version: number;
  adaptive_plan: AdaptiveCalibrationComparison[] | null;
};

type EvidenceRow = {
  id: string;
  step_key: string;
  event_key: string;
  provenance: CreatorCalibrationProvenance;
  sample_text: string | null;
  evidence_polarity: "positive" | "negative" | "none";
  candidate_key: string | null;
  decision: string | null;
  context_category: LinguisticContext | null;
  response_context: CreatorLinguisticSample["responseContext"] | null;
  style_tags: string[];
  interaction_moves: InteractionMoveEvidence | null;
  adaptive_metadata: Record<string, unknown> | null;
  created_at: Date;
};

export type CreatorCalibrationEvent = {
  stepKey: string;
  eventKey: string;
  provenance: CreatorCalibrationProvenance;
  sampleText: string | null;
  evidencePolarity: "positive" | "negative" | "none";
  candidateKey: string | null;
  decision: string | null;
  styleTags: CalibrationStyleTag[];
  adaptiveMetadata?: Record<string, unknown> | null;
};

export type CreatorCalibrationState = {
  session: null | {
    id: string;
    status: "in_progress" | "complete";
    currentStep: string;
    stepNumber: number;
    totalSteps: number;
  };
  step: ReturnType<typeof getCalibrationStep> | {
    key: string;
    kind: "comparison";
    message: string;
    candidateA: string;
    candidateB: string;
  } | null;
  events: CreatorCalibrationEvent[];
  summary: ReturnType<typeof buildCalibrationSummary> | null;
};

type NewEvidence = {
  stepKey: string;
  eventKey: string;
  provenance: CreatorCalibrationProvenance;
  sampleText: string | null;
  evidencePolarity: "positive" | "negative" | "none";
  candidateKey?: string | null;
  decision?: string | null;
  contextCategory?: LinguisticContext | null;
  responseContext?: CreatorLinguisticSample["responseContext"];
  styleTags?: readonly CalibrationStyleTag[];
  interactionMoves?: InteractionMoveEvidence;
  adaptiveMetadata?: Record<string, unknown> | null;
};

export class CreatorCalibrationError extends Error {
  constructor(
    public readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
  }
}

function normalizedText(value: unknown, label: string): string {
  if (typeof value !== "string") throw new CreatorCalibrationError(400, `${label} is required.`);
  const text = value.trim();
  if (!text || text.length > 2000) {
    throw new CreatorCalibrationError(400, `${label} must be between 1 and 2000 characters.`);
  }
  return text;
}

function event(
  stepKey: string,
  eventKey: string,
  provenance: CreatorCalibrationProvenance,
  sampleText: string | null,
  evidencePolarity: NewEvidence["evidencePolarity"],
  options: Omit<NewEvidence, "stepKey" | "eventKey" | "provenance" | "sampleText" | "evidencePolarity"> = {},
): NewEvidence {
  return { stepKey, eventKey, provenance, sampleText, evidencePolarity, ...options };
}

function adaptiveComparisonForStep(
  stepKey: string,
  adaptivePlan: readonly AdaptiveCalibrationComparison[] | null | undefined,
) {
  return adaptivePlan?.find((item) => item.key === stepKey)?.comparison;
}

function responseContextForStep(
  stepKey: string,
  adaptivePlan?: readonly AdaptiveCalibrationComparison[] | null,
): CreatorLinguisticSample["responseContext"] {
  const probe = calibrationProbes.find((item) => item.key === stepKey);
  if (probe) return probe.responseContext;
  const comparison = calibrationComparisons.find((item) => item.key === stepKey);
  if (comparison) return comparison.responseContext;
  const adaptive = adaptiveComparisonForStep(stepKey, adaptivePlan);
  if (adaptive) return adaptive.responseContext;
  if (stepKey === "meet_01") return "good_news";
  if (stepKey === "meet_02") return "criticism";
  if (stepKey === "meet_03") return "neutral";
  return "neutral";
}

function candidateEvents(
  stepKey: string,
  choiceValue: unknown,
  rewriteValue: unknown,
  comparison: CalibrationComparison | undefined,
  adaptive?: AdaptiveCalibrationComparison,
): NewEvidence[] {
  if (!comparison) throw new CreatorCalibrationError(400, "That calibration comparison is unavailable.");
  if (choiceValue !== "A" && choiceValue !== "B" && choiceValue !== "neither") {
    throw new CreatorCalibrationError(400, "Choose A, B, or Neither.");
  }
  const decision = choiceValue;
  const candidates = [
    ["A", comparison.candidateA],
    ["B", comparison.candidateB],
  ] as const;
  const records = candidates.map(([key, candidate]) => {
    const selected = decision === key;
    return event(
      stepKey,
      `${stepKey}:candidate:${key}`,
      selected ? "CREATOR_APPROVAL" : "CREATOR_REJECTION",
      candidate.text,
      selected ? "positive" : "negative",
      {
        candidateKey: key,
        decision,
        contextCategory: classifyLinguisticContext(candidate.text),
        responseContext: comparison.responseContext,
        styleTags: candidate.styleTags,
        interactionMoves: selected ? candidate.interactionMoves : undefined,
        adaptiveMetadata: adaptive ? {
          selectedDimension: adaptive.dimension,
          selectionReason: adaptive.reason,
          priorUncertainty: adaptive.priorUncertainty,
          priorConflict: adaptive.priorConflict,
          creatorChoice: decision,
          selectedCandidate: selected,
          correction: null,
        } : null,
      },
    );
  });
  if (decision === "neither") {
    const rewrite = normalizedText(rewriteValue, "Your rewrite");
    records.push(event(
      stepKey,
      `${stepKey}:rewrite`,
      "CREATOR_CORRECTION",
      rewrite,
      "positive",
      {
        decision,
        contextCategory: classifyLinguisticContext(rewrite),
        responseContext: comparison.responseContext,
        styleTags: inferCalibrationStyleTags(rewrite),
        interactionMoves: inferInteractionMoves(
          comparison.message,
          rewrite,
          comparison.interactionScenario,
        ),
        adaptiveMetadata: adaptive ? {
          selectedDimension: adaptive.dimension,
          selectionReason: adaptive.reason,
          priorUncertainty: adaptive.priorUncertainty,
          priorConflict: adaptive.priorConflict,
          creatorChoice: decision,
          selectedCandidate: null,
          correction: rewrite,
        } : null,
      },
    ));
  }
  return records;
}

function answerEvents(
  stepKey: string,
  body: Record<string, unknown>,
  twinReply?: string,
  adaptivePlan?: readonly AdaptiveCalibrationComparison[] | null,
): NewEvidence[] {
  const comparison = adaptiveComparisonForStep(stepKey, adaptivePlan);
  const adaptive = adaptivePlan?.find((item) => item.key === stepKey);
  const step = getCalibrationStep(stepKey, twinReply, comparison);
  if (!step) throw new CreatorCalibrationError(400, "That calibration step is unavailable.");

  if (step.kind === "probe") {
    const hasText = typeof body.text === "string" && body.text.trim().length > 0;
    if (!hasText && !step.allowLeaveOnRead) {
      throw new CreatorCalibrationError(400, "Write the reply you would naturally send.");
    }
    const text = hasText ? normalizedText(body.text, "Your reply") : null;
    return [event(
      stepKey,
      `${stepKey}:answer`,
      "CREATOR_ONBOARDING_SIMULATION",
      text,
      text ? "positive" : "none",
      {
        decision: text ? "responded" : "left_on_read",
        contextCategory: text ? classifyLinguisticContext(text) : null,
        responseContext: step.responseContext,
        styleTags: text ? inferCalibrationStyleTags(text) : [],
        interactionMoves: text
          ? inferInteractionMoves(step.message, text, step.interactionScenario)
          : undefined,
      },
    )];
  }

  if (step.kind === "comparison") {
    return candidateEvents(
      stepKey,
      body.choice,
      body.rewrite,
      comparison ?? calibrationComparisons.find((item) => item.key === stepKey),
      adaptive,
    );
  }

  if (step.kind === "very_me") {
    if (!Array.isArray(body.messages) || body.messages.length !== 3) {
      throw new CreatorCalibrationError(400, "Enter exactly three messages that sound like you.");
    }
    return body.messages.map((value, index) => {
      const text = normalizedText(value, `Message ${index + 1}`);
      return event(
        stepKey,
        `${stepKey}:${index + 1}`,
        "CREATOR_VERY_ME",
        text,
        "positive",
        {
          contextCategory: classifyLinguisticContext(text),
          responseContext: "neutral",
          styleTags: inferCalibrationStyleTags(text),
        },
      );
    });
  }

  if (step.kind === "never_me") {
    const text = normalizedText(body.text, "Your example");
    return [event(
      stepKey,
      `${stepKey}:example`,
      "CREATOR_NEVER_ME",
      text,
      "negative",
      {
        contextCategory: classifyLinguisticContext(text),
        responseContext: "neutral",
        styleTags: inferCalibrationStyleTags(text),
      },
    )];
  }

  if (!twinReply) throw new CreatorCalibrationError(409, "The Twin preview is still loading. Please try again.");
  if (body.choice !== "thats_me" && body.choice !== "not_me" && body.choice !== "id_say") {
    throw new CreatorCalibrationError(400, "Choose That's me, Not me, or I'd say.");
  }
  const responseContext = step.responseContext;
  const feedback = (choice: "thats_me" | "not_me" | "id_say") => event(
    stepKey,
    `${stepKey}:feedback`,
    choice === "thats_me" ? "CREATOR_APPROVAL" : "CREATOR_REJECTION",
    twinReply,
    choice === "thats_me" ? "none" : "negative",
    {
      decision: choice,
      contextCategory: classifyLinguisticContext(twinReply),
      responseContext,
      // This is still Twin-authored text. Keep the human feedback without
      // turning generated wording into Creator identity evidence.
      styleTags: [],
    },
  );
  if (body.choice === "thats_me") {
    return [feedback(body.choice)];
  }
  const rejected = feedback(body.choice);
  if (body.choice === "not_me") return [rejected];
  const rewrite = normalizedText(body.rewrite, "Your rewrite");
  return [
    rejected,
    event(
      stepKey,
      `${stepKey}:rewrite`,
      "CREATOR_CORRECTION",
      rewrite,
      "positive",
      {
        decision: body.choice,
        contextCategory: classifyLinguisticContext(rewrite),
        responseContext,
        styleTags: inferCalibrationStyleTags(rewrite),
        interactionMoves: inferInteractionMoves(step.message, rewrite, step.interactionScenario),
      },
    ),
  ];
}

async function insertEvidence(client: DbClient, creatorId: string, sessionId: string, evidence: NewEvidence) {
  const id = randomUUID();
  await client.query(
    `INSERT INTO creator_calibration_evidence
      (id, session_id, creator_id, step_key, event_key, provenance, sample_text,
       evidence_polarity, candidate_key, decision, context_category, response_context,
       style_tags, interaction_moves, adaptive_metadata)
     VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb, $15::jsonb)
     ON CONFLICT (session_id, event_key) DO NOTHING`,
    [
      id, sessionId, creatorId, evidence.stepKey, evidence.eventKey, evidence.provenance,
      evidence.sampleText, evidence.evidencePolarity, evidence.candidateKey ?? null,
      evidence.decision ?? null, evidence.contextCategory ?? null,
      evidence.responseContext ?? null, [...(evidence.styleTags ?? [])],
      JSON.stringify(evidence.interactionMoves ?? {}),
      evidence.adaptiveMetadata ? JSON.stringify(evidence.adaptiveMetadata) : null,
    ],
  );
}

async function sessionFingerprint(client: DbQuery, creatorId: string, sessionId: string) {
  const result = await client.query<EvidenceRow>(
    `SELECT id::text, step_key, event_key, provenance, sample_text, evidence_polarity,
            candidate_key, decision, context_category, response_context, style_tags,
            interaction_moves, adaptive_metadata, created_at
       FROM creator_calibration_evidence
      WHERE creator_id = $1 AND session_id = $2::uuid
      ORDER BY created_at, id`,
    [creatorId, sessionId],
  );
  const signals: CreatorCalibrationSignals = { positive: {}, negative: {} };
  const samples: CreatorLinguisticSample[] = [];
  for (const row of result.rows) {
    if (row.provenance === "TWIN_GENERATED") continue;
    const twinPreviewFeedback = isTwinPreviewFeedback(row.step_key, row.event_key);
    if (!twinPreviewFeedback && row.evidence_polarity === "positive" && row.sample_text) {
      samples.push({
        id: row.id,
        text: row.sample_text,
        source: "creator_calibration",
        provenance: row.provenance as CreatorEvidenceProvenance,
        context: row.context_category ?? "casual",
        emotionalContext: "unspecified",
        responseContext: row.response_context ?? undefined,
        interactionMoves: row.interaction_moves ?? undefined,
        createdAt: row.created_at.toISOString(),
      });
    }
    const target = !twinPreviewFeedback && isGlobalCalibrationSignal(row.provenance, row.evidence_polarity)
      ? row.evidence_polarity === "positive" ? signals.positive : signals.negative
      : null;
    if (!target) continue;
    for (const tag of row.style_tags ?? []) {
      if (!isCalibrationStyleTag(tag)) continue;
      target[tag] = (target[tag] ?? 0) + 1;
    }
  }
  return buildCreatorLinguisticFingerprint(creatorId, samples, signals);
}

async function insertTwinPreview(
  client: DbClient,
  creatorId: string,
  sessionId: string,
  stepKey: string,
) {
  const fingerprint = await sessionFingerprint(client, creatorId, sessionId);
  const twinReply = createCalibrationTwinReply(stepKey, fingerprint);
  await insertEvidence(client, creatorId, sessionId, event(
    stepKey,
    `${stepKey}:twin`,
    "TWIN_GENERATED",
    twinReply,
    "none",
  ));
}

function serializeEvent(row: EvidenceRow): CreatorCalibrationEvent {
  return {
    stepKey: row.step_key,
    eventKey: row.event_key,
    provenance: row.provenance,
    sampleText: row.sample_text,
    evidencePolarity: row.evidence_polarity,
    candidateKey: row.candidate_key,
    decision: row.decision,
    styleTags: (row.style_tags ?? []).filter(isCalibrationStyleTag),
  };
}

function presentStep(
  currentStep: string,
  events: EvidenceRow[],
  adaptivePlan?: readonly AdaptiveCalibrationComparison[] | null,
) {
  if (currentStep === "complete") return null;
  const twinReply = events.find((item) =>
    item.step_key === currentStep && item.provenance === "TWIN_GENERATED",
  )?.sample_text ?? undefined;
  const step = getCalibrationStep(
    currentStep,
    twinReply,
    adaptiveComparisonForStep(currentStep, adaptivePlan),
  );
  if (step?.kind === "probe") return { ...step, allowLeaveOnRead: step.allowLeaveOnRead === true };
  if (step?.kind === "comparison") {
    return {
      key: step.key,
      kind: step.kind,
      message: step.message,
      candidateA: step.candidateA.text,
      candidateB: step.candidateB.text,
    };
  }
  return step;
}

export async function getCreatorCalibrationState(creatorId: string): Promise<CreatorCalibrationState> {
  const db = getDb();
  const sessionResult = await db.query<SessionRow>(
    `SELECT id::text, creator_id, current_step, status, created_at, updated_at,
            calibration_version, adaptive_plan
       FROM creator_calibration_sessions
      WHERE creator_id = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [creatorId],
  );
  const session = sessionResult.rows[0];
  if (!session) return { session: null, step: null, events: [], summary: null };

  const evidenceResult = await db.query<EvidenceRow>(
    `SELECT id::text, step_key, event_key, provenance, sample_text, evidence_polarity,
            candidate_key, decision, context_category, response_context, style_tags,
            interaction_moves, adaptive_metadata, created_at
       FROM creator_calibration_evidence
      WHERE creator_id = $1 AND session_id = $2::uuid
      ORDER BY created_at, id`,
    [creatorId, session.id],
  );
  const events = evidenceResult.rows;
  let summary: CreatorCalibrationState["summary"] = null;
  if (session.status === "complete") {
    const fingerprint = await sessionFingerprint(db, creatorId, session.id);
    summary = buildCalibrationSummary(fingerprint);
  }
  return {
    session: {
      id: session.id,
      status: session.status,
      currentStep: session.current_step,
       stepNumber: session.calibration_version >= 2
         ? calibrationStepNumberFor(session.current_step, true)
         : calibrationStepNumber(session.current_step),
      totalSteps: calibrationTotalSteps,
    },
    step: presentStep(session.current_step, events, session.adaptive_plan),
    events: events.map(serializeEvent),
    summary,
  };
}

export async function startCreatorCalibration(creatorId: string): Promise<CreatorCalibrationState> {
  const client = await getDb().connect() as DbClient;
  let committed = false;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [`creator-calibration:${creatorId}`]);
    const active = await client.query<SessionRow>(
      `SELECT id::text, creator_id, current_step, status, created_at, updated_at,
              calibration_version, adaptive_plan
         FROM creator_calibration_sessions
        WHERE creator_id = $1 AND status = 'in_progress'
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [creatorId],
    );
    if (active.rows[0]) {
      await client.query("COMMIT");
      committed = true;
      return getCreatorCalibrationState(creatorId);
    }
    const latest = await client.query<SessionRow>(
      `SELECT id::text, creator_id, current_step, status, created_at, updated_at,
              calibration_version, adaptive_plan
         FROM creator_calibration_sessions
        WHERE creator_id = $1
        ORDER BY created_at DESC LIMIT 1`,
      [creatorId],
    );
    if (latest.rows[0]?.status === "complete") {
      await client.query("COMMIT");
      committed = true;
      return getCreatorCalibrationState(creatorId);
    }
    await client.query(
      `INSERT INTO creator_calibration_sessions
        (id, creator_id, current_step, status, calibration_version)
       VALUES ($1::uuid, $2, 'probe_01', 'in_progress', 2)`,
      [randomUUID(), creatorId],
    );
    await client.query("COMMIT");
    committed = true;
    return getCreatorCalibrationState(creatorId);
  } catch (error) {
    if (!committed) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export async function submitCreatorCalibrationAnswer(
  creatorId: string,
  body: Record<string, unknown>,
): Promise<CreatorCalibrationState> {
  const validStepKeys = new Set([...calibrationStepKeys, ...calibrationStepKeysFor(true)]);
  if (typeof body.stepKey !== "string" || body.stepKey === "complete" || !validStepKeys.has(body.stepKey)) {
    throw new CreatorCalibrationError(400, "That calibration step is unavailable.");
  }
  const stepKey = body.stepKey;
  const client = await getDb().connect() as DbClient;
  let committed = false;
  try {
    await client.query("BEGIN");
    const sessionResult = await client.query<SessionRow>(
      `SELECT id::text, creator_id, current_step, status, created_at, updated_at,
              calibration_version, adaptive_plan
         FROM creator_calibration_sessions
        WHERE creator_id = $1
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [creatorId],
    );
    const session = sessionResult.rows[0];
    if (!session) throw new CreatorCalibrationError(404, "Start your calibration before saving a reply.");

    if (session.current_step !== stepKey) {
      const alreadyAnswered = await client.query(
        `SELECT 1 FROM creator_calibration_evidence
          WHERE creator_id = $1 AND session_id = $2::uuid AND step_key = $3
          LIMIT 1`,
        [creatorId, session.id, stepKey],
      );
      if (alreadyAnswered.rows.length > 0) {
        await client.query("COMMIT");
        committed = true;
        return getCreatorCalibrationState(creatorId);
      }
      throw new CreatorCalibrationError(409, "This step has changed. Refresh to continue from your saved place.");
    }

    const currentEvents = await client.query<EvidenceRow>(
      `SELECT id::text, step_key, event_key, provenance, sample_text, evidence_polarity,
              candidate_key, decision, context_category, response_context, style_tags,
              interaction_moves, adaptive_metadata, created_at
         FROM creator_calibration_evidence
        WHERE creator_id = $1 AND session_id = $2::uuid AND step_key = $3
        ORDER BY created_at, id`,
      [creatorId, session.id, stepKey],
    );
    const twinReply = currentEvents.rows.find((item) => item.provenance === "TWIN_GENERATED")?.sample_text ?? undefined;
    const adaptivePlan = session.calibration_version >= 2 ? session.adaptive_plan : null;
    const evidence = answerEvents(stepKey, body, twinReply, adaptivePlan);
    for (const item of evidence) await insertEvidence(client, creatorId, session.id, item);

    let nextAdaptivePlan = adaptivePlan;
    if (session.calibration_version >= 2 && stepKey === "probe_12") {
      const moveEvidence = await client.query<{ interaction_moves: InteractionMoveEvidence | null }>(
        `SELECT interaction_moves
           FROM creator_calibration_evidence
          WHERE creator_id = $1 AND session_id = $2::uuid
            AND evidence_polarity = 'positive'
            AND provenance <> 'TWIN_GENERATED'
          ORDER BY created_at, id`,
        [creatorId, session.id],
      );
      nextAdaptivePlan = getAdaptiveComparisonPlan(
        moveEvidence.rows.map((row) => ({ interactionMoves: row.interaction_moves ?? undefined })),
      );
    }
    const nextStep = session.calibration_version >= 2
      ? nextAdaptiveCalibrationStepKey(stepKey)
      : nextCalibrationStepKey(stepKey);
    if (session.calibration_version >= 2 && stepKey === "probe_12") {
      // The adaptive plan is persisted before the first selected comparison is shown.
      if (!nextAdaptivePlan?.length) throw new Error("Adaptive calibration plan could not be selected.");
    }
    const nextStatus = nextStep === "complete" ? "complete" : "in_progress";
    await client.query(
      `UPDATE creator_calibration_sessions
          SET current_step = $1, status = $2, adaptive_plan = $3::jsonb,
              updated_at = now(),
              completed_at = CASE WHEN $2 = 'complete' THEN now() ELSE NULL END
        WHERE id = $4::uuid AND creator_id = $5`,
      [nextStep, nextStatus, nextAdaptivePlan ? JSON.stringify(nextAdaptivePlan) : null, session.id, creatorId],
    );
    if (nextStep.startsWith("meet_")) {
      await insertTwinPreview(client, creatorId, session.id, nextStep);
    }
    await client.query("COMMIT");
    committed = true;
    return getCreatorCalibrationState(creatorId);
  } catch (error) {
    if (!committed) await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}