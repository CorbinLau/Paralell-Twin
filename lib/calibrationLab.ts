import type { ConversationTurnInput } from "./conversationTurn";
import type { CreatorLinguisticFingerprint } from "./creatorFingerprint";

export const calibrationLabPrompts = [
  "bro you won't believe what just happened",
  "I think I fucked up",
  "why are you being so nice today 😂",
  "you sound jealous",
  "nah I'm not telling you anymore",
  "I can't sleep",
  "okay that was actually kinda cute",
  "anyway forget it",
] as const;

export const calibrationLabSemanticConstraints = [
  "Creator Canon, Persona, relationship state, Subscriber context, sentiment authority, and safety gates are shared between both replies.",
  "Calibration is expression-only; it cannot establish facts, feelings, permissions, relationship memory, or offline intent.",
  "The comparison is for inspection, not scoring.",
] as const;

export type CalibrationLabSharedInput = Omit<
  ConversationTurnInput,
  "creatorLinguisticFingerprint" | "creatorStylePreferences"
>;

export function createCalibrationLabTurnPair(
  shared: CalibrationLabSharedInput,
  fingerprint: CreatorLinguisticFingerprint | null,
) {
  const baseline: ConversationTurnInput = {
    ...shared,
    creatorLinguisticFingerprint: null,
    creatorStylePreferences: [],
  };
  const calibrated: ConversationTurnInput = {
    ...shared,
    creatorLinguisticFingerprint: fingerprint,
    creatorStylePreferences: [],
  };
  return [
    { variant: "baseline" as const, input: baseline },
    { variant: "calibrated" as const, input: calibrated },
  ];
}