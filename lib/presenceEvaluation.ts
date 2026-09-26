import type { ContinuityMemoryRow } from "./relationshipContinuityStore";

const OPEN_LOOP_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function selectDueOpenLoop(
  memories: ContinuityMemoryRow[],
  now: Date,
): ContinuityMemoryRow | null {
  const cutoff = now.getTime() - OPEN_LOOP_STALE_AFTER_MS;
  return memories
    .filter((memory) => {
      if (memory.memory_type !== "OPEN_LOOP" || !memory.due_at || memory.confidence < 0.5) return false;
      const dueAt = new Date(memory.due_at).getTime();
      const expiresAt = memory.expires_at ? new Date(memory.expires_at).getTime() : null;
      return Number.isFinite(dueAt) && dueAt <= now.getTime() && dueAt >= cutoff &&
        (expiresAt === null || expiresAt > now.getTime());
    })
    .sort((left, right) =>
      new Date(left.due_at!).getTime() - new Date(right.due_at!).getTime() ||
      left.normalized_key.localeCompare(right.normalized_key) ||
      left.id.localeCompare(right.id),
    )[0] ?? null;
}

export function getRecurringContextTriggers(
  memories: ContinuityMemoryRow[],
  timezoneName: string,
) {
  return memories
    .filter((memory) => memory.memory_type === "RECURRING_CONTEXT" && memory.confidence >= 0.6 &&
      memory.evidence_count >= 2 &&
      typeof memory.metadata?.windowStart === "string" &&
      typeof memory.metadata?.windowEnd === "string")
    .map((memory) => ({
      kind: typeof memory.metadata?.recurrenceKey === "string" ? memory.metadata.recurrenceKey : "RECURRING_CONTEXT",
      confidence: memory.confidence,
      evidenceCount: memory.evidence_count,
      windowStart: String(memory.metadata.windowStart),
      windowEnd: String(memory.metadata.windowEnd),
      timezoneName,
      active: true,
      memoryId: memory.id,
    }));
}

export function fallbackPresenceText(normalizedKey: string, sourceText: string): string {
  if (/presentation/i.test(normalizedKey) || /\bpresentation\b/i.test(sourceText)) return "How did the presentation go?";
  if (/interview/i.test(normalizedKey) || /\binterview\b/i.test(sourceText)) return "How did the interview go?";
  if (/dog-health/i.test(normalizedKey) || /\b(?:dog|puppy)\b/i.test(sourceText)) return "How's your dog doing now?";
  if (/trip/i.test(normalizedKey) || /\btrip\b|\bflying\b/i.test(sourceText)) return "How did the trip go?";
  if (/commute/i.test(normalizedKey) || /\btrain\b|\bbus\b/i.test(sourceText)) return "How's the commute been?";
  return "Did that get a chance to happen?";
}

export function openLoopResolutionSummary(normalizedKey: string, message: string): string | null {
  const text = message.toLowerCase();
  const positiveOrNegativeOutcome =
    /\b(?:it|that|the presentation|my presentation|the interview|my interview)\s+(?:actually\s+)?(?:went|was)\s+(?:really\s+)?(?:well|great|good|bad|poorly|awful|okay|fine|better|worse)\b/i.test(text);
  if (/presentation/.test(normalizedKey) && positiveOrNegativeOutcome) return "Subscriber shared the presentation outcome.";
  if (/interview/.test(normalizedKey) &&
      (positiveOrNegativeOutcome || /\b(?:got|received|heard back about)\s+(?:the\s+)?(?:job|offer|interview)\b/i.test(text))) {
    return "Subscriber shared the interview outcome.";
  }
  if (/dog-health/.test(normalizedKey) &&
      /\b(?:dog|puppy|she|he|they)\b.{0,40}\b(?:better|great|fine|okay|well|recovering)\b/i.test(text)) {
    return "Subscriber shared an update about their dog.";
  }
  if (/trip/.test(normalizedKey) &&
      (positiveOrNegativeOutcome || /\b(?:i|we)\s+(?:got back|returned|landed)\b/i.test(text))) {
    return "Subscriber shared a trip update.";
  }
  if (/new-job-first-day/.test(normalizedKey) &&
      /\b(?:first day|new job)\b.{0,35}\b(?:went|was|felt)\s+(?:really\s+)?(?:well|great|good|bad|okay|fine)\b/i.test(text)) {
    return "Subscriber shared an update about their first day.";
  }
  return null;
}