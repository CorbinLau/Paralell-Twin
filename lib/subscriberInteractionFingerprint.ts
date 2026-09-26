/**
 * A platform-level, aggregate-only description of how a Subscriber tends to
 * interact.  This deliberately has no subscriber id, relationship id, raw
 * text, topic, sentiment, or inferred motivation.
 */

export const textLengthBuckets = ["short", "medium", "long"] as const;
export type TextLengthBucket = typeof textLengthBuckets[number];

export const activeHourBuckets = Array.from({ length: 24 }, (_, hour) => hour) as number[];
export type ActiveHourBucket = number;

export const responseTargets = ["question", "statement"] as const;
export type ResponseTarget = typeof responseTargets[number];

export const responseModalities = ["text", "voice", "photo", "video"] as const;
export type ResponseModality = typeof responseModalities[number];

export type FingerprintConfidence = "unknown" | "low" | "moderate" | "high";

export type AggregateField<T extends string | number> = {
  values: Partial<Record<T, number>>;
  evidenceCount: number;
  confidence: FingerprintConfidence;
  /** Provenance labels only; callers must not put message text here. */
  provenance: string[];
};

export type SubscriberInteractionFingerprint = {
  textLength: AggregateField<TextLengthBucket>;
  activeHour: AggregateField<ActiveHourBucket>;
  responseTarget: AggregateField<ResponseTarget>;
  modality: AggregateField<ResponseModality>;
};

export type ActiveHourObservation = {
  bucket: ActiveHourBucket;
  /** A timezone and explicit window are required before an hour is recorded. */
  timezone: string;
  window: string;
};

export type SubscriberInteractionObservation = {
  textLength?: TextLengthBucket;
  activeHour?: ActiveHourObservation;
  responseTarget?: ResponseTarget;
  modality?: ResponseModality;
  /** A short, non-content source label such as "observed_aggregate". */
  provenance: string;
};

const MAX_COUNT = 10_000;
const MAX_PROVENANCE = 32;
const SAFE_LABEL = /^[a-zA-Z0-9_.:-]{1,80}$/;

function confidence(evidenceCount: number): FingerprintConfidence {
  if (evidenceCount === 0) return "unknown";
  if (evidenceCount === 1) return "low";
  if (evidenceCount < 5) return "moderate";
  return "high";
}

function emptyField<T extends string | number>(): AggregateField<T> {
  return { values: {}, evidenceCount: 0, confidence: "unknown", provenance: [] };
}

export function createSubscriberInteractionFingerprint(): SubscriberInteractionFingerprint {
  return {
    textLength: emptyField<TextLengthBucket>(),
    activeHour: emptyField<ActiveHourBucket>(),
    responseTarget: emptyField<ResponseTarget>(),
    modality: emptyField<ResponseModality>(),
  };
}

function validProvenance(value: string): boolean {
  return SAFE_LABEL.test(value) && !value.includes(" ");
}

function addValue<T extends string | number>(
  field: AggregateField<T>,
  value: T,
  provenance: string,
): AggregateField<T> {
  const evidenceCount = Math.min(MAX_COUNT, field.evidenceCount + 1);
  const current = Math.min(MAX_COUNT, field.values[value] ?? 0);
  const provenanceList = field.provenance.includes(provenance)
    ? field.provenance
    : [...field.provenance, provenance].slice(-MAX_PROVENANCE);
  return {
    values: { ...field.values, [value]: Math.min(MAX_COUNT, current + 1) },
    evidenceCount,
    confidence: confidence(evidenceCount),
    provenance: provenanceList,
  };
}

function validHour(observation: ActiveHourObservation): boolean {
  return Number.isInteger(observation.bucket) &&
    observation.bucket >= 0 &&
    observation.bucket <= 23 &&
    validProvenance(observation.timezone) &&
    validProvenance(observation.window);
}

/**
 * Applies one typed observation. Invalid or incomplete observations are
 * ignored rather than converted into a guess. No input is retained.
 */
export function updateSubscriberInteractionFingerprint(
  fingerprint: SubscriberInteractionFingerprint,
  observation: SubscriberInteractionObservation,
): SubscriberInteractionFingerprint {
  if (!validProvenance(observation.provenance)) return fingerprint;
  let next = { ...fingerprint };
  if (observation.textLength && textLengthBuckets.includes(observation.textLength)) {
    next = { ...next, textLength: addValue(next.textLength, observation.textLength, observation.provenance) };
  }
  if (observation.activeHour && validHour(observation.activeHour)) {
    next = { ...next, activeHour: addValue(next.activeHour, observation.activeHour.bucket, observation.provenance) };
  }
  if (observation.responseTarget && responseTargets.includes(observation.responseTarget)) {
    next = { ...next, responseTarget: addValue(next.responseTarget, observation.responseTarget, observation.provenance) };
  }
  if (observation.modality && responseModalities.includes(observation.modality)) {
    next = { ...next, modality: addValue(next.modality, observation.modality, observation.provenance) };
  }
  return next;
}

function mergeField<T extends string | number>(
  left: AggregateField<T>,
  right: AggregateField<T>,
): AggregateField<T> {
  const values = { ...left.values } as Partial<Record<T, number>>;
  for (const [key, value] of Object.entries(right.values) as [string, number][]) {
    const typedKey = key as T;
    values[typedKey] = Math.min(MAX_COUNT, (values[typedKey] ?? 0) + Math.max(0, Math.floor(value)));
  }
  const evidenceCount = Math.min(MAX_COUNT, left.evidenceCount + Math.max(0, Math.floor(right.evidenceCount)));
  return {
    values,
    evidenceCount,
    confidence: confidence(evidenceCount),
    provenance: [...new Set([...left.provenance, ...right.provenance]
      .filter(validProvenance))].slice(-MAX_PROVENANCE),
  };
}

/** Merges aggregate snapshots without exposing or reconstructing raw content. */
export function mergeSubscriberInteractionFingerprints(
  left: SubscriberInteractionFingerprint,
  right: SubscriberInteractionFingerprint,
): SubscriberInteractionFingerprint {
  return {
    textLength: mergeField(left.textLength, right.textLength),
    activeHour: mergeField(left.activeHour, right.activeHour),
    responseTarget: mergeField(left.responseTarget, right.responseTarget),
    modality: mergeField(left.modality, right.modality),
  };
}
