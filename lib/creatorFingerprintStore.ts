import { randomUUID } from "node:crypto";
import { getDb } from "./db";
import {
  buildCreatorLinguisticFingerprint,
  classifyLinguisticContext,
  classifyResponseContext,
  creatorReplySamplesFromMessages,
  isCalibrationStyleTag,
  isGlobalCalibrationSignal,
  isTwinPreviewFeedback,
  isValidCreatorStylePreference,
  type CalibrationStyleTag,
  type CreatorCalibrationSignals,
  type CreatorEvidenceProvenance,
  type CreatorLinguisticSample,
  type CreatorStylePreference,
  type CreatorStylePreferenceKey,
  type InteractionMoveEvidence,
  type LinguisticContext,
} from "./creatorFingerprint";
import type { RelationshipStage } from "./relationshipBrain";

export type CreatorLinguisticProfile = {
  fingerprint: ReturnType<typeof buildCreatorLinguisticFingerprint>;
  preferences: CreatorStylePreference[];
};

export type CreatorProvidedSampleInput = {
  text: string;
  context?: LinguisticContext;
  emotionalContext?: "positive" | "neutral" | "negative" | "unspecified";
  relationshipStage?: RelationshipStage;
};

type ProvidedSampleRow = {
  id: string;
  sample_text: string;
  context_category: LinguisticContext;
  emotional_context: CreatorLinguisticSample["emotionalContext"];
  relationship_stage: RelationshipStage | null;
  created_at: Date;
};

type HumanReplyRow = {
  id: string;
  pending_reply_id: string;
  content: string;
  original_question: string | null;
  relationship_stage: RelationshipStage;
  created_at: Date;
};

type CalibrationEvidenceRow = {
  id: string;
  step_key: string;
  event_key: string;
  provenance: CreatorEvidenceProvenance;
  sample_text: string | null;
  evidence_polarity: "positive" | "negative" | "none";
  context_category: LinguisticContext | null;
  response_context: CreatorLinguisticSample["responseContext"] | null;
  style_tags: string[];
  interaction_moves: InteractionMoveEvidence | null;
  created_at: Date;
};

type PreferenceRow = {
  id: string;
  preference_key: CreatorStylePreferenceKey;
  preference_value: string;
};

export async function addCreatorProvidedSample(
  creatorId: string,
  input: CreatorProvidedSampleInput,
) {
  const text = input.text.trim();
  const id = randomUUID();
  await getDb().query(
    `INSERT INTO creator_expression_samples
      (id, creator_id, sample_text, source_kind, context_category, emotional_context, relationship_stage)
     VALUES ($1::uuid, $2, $3, 'creator_provided', $4, $5, $6)`,
    [
      id,
      creatorId,
      text,
      input.context ?? classifyLinguisticContext(text),
      input.emotionalContext ?? "unspecified",
      input.relationshipStage ?? null,
    ],
  );
  return id;
}

const multiValuePreferenceKeys = new Set<CreatorStylePreferenceKey>([
  "preferred_word",
  "avoided_word",
  "preferred_emoji",
  "avoided_emoji",
]);

export async function saveCreatorStylePreference(
  creatorId: string,
  key: unknown,
  value: unknown,
) {
  if (typeof value !== "string" || !isValidCreatorStylePreference(key, value)) {
    throw new Error("Invalid Creator style preference.");
  }
  const normalizedValue = value.trim();
  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    if (multiValuePreferenceKeys.has(key)) {
      await client.query(
        `DELETE FROM creator_expression_preferences
          WHERE creator_id = $1 AND preference_key = $2
            AND lower(preference_value) = lower($3)`,
        [creatorId, key, normalizedValue],
      );
    } else {
      await client.query(
        `DELETE FROM creator_expression_preferences
          WHERE creator_id = $1 AND preference_key = $2`,
        [creatorId, key],
      );
    }
    const id = randomUUID();
    await client.query(
      `INSERT INTO creator_expression_preferences
        (id, creator_id, preference_key, preference_value)
       VALUES ($1::uuid, $2, $3, $4)`,
      [id, creatorId, key, normalizedValue],
    );
    await client.query("COMMIT");
    return id;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function removeCreatorStylePreference(creatorId: string, id: string) {
  const result = await getDb().query(
    `DELETE FROM creator_expression_preferences
      WHERE creator_id = $1 AND id = $2::uuid
      RETURNING id`,
    [creatorId, id],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function getCreatorLinguisticProfile(creatorId: string): Promise<CreatorLinguisticProfile> {
  const db = getDb();
  const [providedResult, repliesResult, calibrationResult, preferencesResult] = await Promise.all([
    db.query<ProvidedSampleRow>(
      `SELECT id::text, sample_text, context_category, emotional_context, relationship_stage, created_at
         FROM creator_expression_samples
        WHERE creator_id = $1
        ORDER BY created_at DESC
        LIMIT 500`,
      [creatorId],
    ),
    db.query<HumanReplyRow>(
     `SELECT cm.id::text, cm.pending_reply_id::text, cm.content,
               phr.original_question,
              r.stage AS relationship_stage, cm.created_at
         FROM conversation_messages cm
         JOIN relationships r ON r.id = cm.relationship_id
          LEFT JOIN pending_human_replies phr ON phr.id = cm.pending_reply_id
        WHERE r.creator_id = $1
          AND cm.role = 'creator'
          AND cm.source = 'human'
          AND cm.pending_reply_id IS NOT NULL
        ORDER BY cm.message_order DESC
        LIMIT 500`,
      [creatorId],
    ),
    db.query<CalibrationEvidenceRow>(
       `SELECT id::text, step_key, event_key, provenance, sample_text, evidence_polarity,
               context_category, response_context, style_tags, interaction_moves, created_at
         FROM creator_calibration_evidence
        WHERE creator_id = $1
          AND provenance <> 'TWIN_GENERATED'
          AND evidence_polarity IN ('positive', 'negative')
        ORDER BY created_at DESC
        LIMIT 1000`,
      [creatorId],
    ),
    db.query<PreferenceRow>(
      `SELECT id::text, preference_key, preference_value
         FROM creator_expression_preferences
        WHERE creator_id = $1
        ORDER BY confirmed_at DESC, id`,
      [creatorId],
    ),
  ]);

  const providedSamples: CreatorLinguisticSample[] = providedResult.rows.map((row) => ({
    id: row.id,
    text: row.sample_text,
    source: "creator_provided",
    context: row.context_category,
    emotionalContext: row.emotional_context,
    relationshipStage: row.relationship_stage ?? undefined,
    createdAt: row.created_at.toISOString(),
  }));
  const observedReplySamples = creatorReplySamplesFromMessages(repliesResult.rows.map((row) => ({
    id: row.id,
    text: row.content,
    role: "creator" as const,
    source: "human" as const,
    pendingReplyId: row.pending_reply_id,
    responseContext: classifyResponseContext(row.original_question),
    originalQuestion: row.original_question,
    relationshipStage: row.relationship_stage,
    createdAt: row.created_at.toISOString(),
  })));
  const calibrationSignals: CreatorCalibrationSignals = { positive: {}, negative: {} };
  const calibrationSamples: CreatorLinguisticSample[] = [];
  for (const row of calibrationResult.rows) {
    if (row.provenance === "TWIN_GENERATED") continue;
    const twinPreviewFeedback = isTwinPreviewFeedback(row.step_key, row.event_key);
    const target = !twinPreviewFeedback &&
      isGlobalCalibrationSignal(row.provenance, row.evidence_polarity)
      ? row.evidence_polarity === "positive" ? calibrationSignals.positive : calibrationSignals.negative
      : null;
    if (!target) continue;
    for (const tag of row.style_tags ?? []) {
      if (!isCalibrationStyleTag(tag)) continue;
      const styleTag = tag as CalibrationStyleTag;
      target[styleTag] = (target[styleTag] ?? 0) + 1;
    }
    if (!twinPreviewFeedback && row.evidence_polarity === "positive" && row.sample_text) {
      calibrationSamples.push({
        id: row.id,
        text: row.sample_text,
        source: "creator_calibration",
        provenance: row.provenance,
        context: row.context_category ?? classifyLinguisticContext(row.sample_text),
        emotionalContext: "unspecified",
        responseContext: row.response_context ?? undefined,
        interactionMoves: row.interaction_moves ?? undefined,
        createdAt: row.created_at.toISOString(),
      });
    }
  }
  const preferences = preferenceResultRows(preferencesResult.rows);
  const samples = [...providedSamples, ...observedReplySamples, ...calibrationSamples]
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));

  return {
    fingerprint: buildCreatorLinguisticFingerprint(creatorId, samples, calibrationSignals),
    preferences,
  };
}

function preferenceResultRows(rows: PreferenceRow[]): CreatorStylePreference[] {
  return rows.map((row) => ({
    id: row.id,
    key: row.preference_key,
    value: row.preference_value,
  }));
}