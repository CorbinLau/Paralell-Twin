import type { ContinuityMemoryRow } from "./relationshipContinuityStore";

const OPEN_LOOP_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

export function isDueOpenLoopEligible(memory: ContinuityMemoryRow, now: Date): boolean {
  if (memory.memory_type !== "OPEN_LOOP" || !memory.due_at || memory.confidence < 0.5 ||
    memory.safe_for_proactive === false) return false;
  const dueAt = new Date(memory.due_at).getTime();
  const expiresAt = memory.expires_at ? new Date(memory.expires_at).getTime() : null;
  return Number.isFinite(dueAt) && dueAt <= now.getTime() &&
    dueAt >= now.getTime() - OPEN_LOOP_STALE_AFTER_MS &&
    (expiresAt === null || expiresAt > now.getTime());
}

export function selectDueOpenLoop(
  memories: ContinuityMemoryRow[],
  now: Date,
  deliveredOpportunityIds: ReadonlySet<string> = new Set(),
): ContinuityMemoryRow | null {
  const candidates = memories
    .filter((memory) => isDueOpenLoopEligible(memory, now))
    .sort((left, right) =>
      new Date(left.due_at!).getTime() - new Date(right.due_at!).getTime() ||
      left.normalized_key.localeCompare(right.normalized_key) ||
      left.id.localeCompare(right.id),
    );
  // Delivered opportunities stop competing when another actionable candidate
  // exists. Keep one delivered candidate as a fallback so the final idempotency
  // guard still returns ALREADY_DELIVERED when there is nothing else to evaluate.
  return candidates.find((memory) => !deliveredOpportunityIds.has(memory.id)) ??
    candidates[0] ?? null;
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
  const outcome = text.match(
    /\b(?:it|that|the presentation|my presentation|the interview|my interview)\s+(?:actually\s+)?(went|was)\s+(really\s+)?(well|great|good|bad|poorly|awful|okay|fine|better|worse)\b/i,
  );
  if (/presentation/.test(normalizedKey) && outcome) {
    return `Subscriber said the presentation ${outcome[1]} ${outcome[2] ?? ""}${outcome[3]}.`;
  }
  if (/presentation/.test(normalizedKey) && /\bi\s+think\s+i\s+nailed\s+it\b/i.test(text)) {
    return "Subscriber said they think they nailed the presentation.";
  }
  if (/interview/.test(normalizedKey) &&
      (outcome || /\b(?:got|received)\s+(?:the\s+)?(?:job|offer)\b|\bheard back about (?:the )?interview\b/i.test(text))) {
    if (/\b(?:got|received)\s+(?:the\s+)?job\b/i.test(text)) return "Subscriber said they got the job after the interview.";
    if (/\b(?:got|received)\s+(?:the\s+)?offer\b/i.test(text)) return "Subscriber said they received an offer after the interview.";
    return "Subscriber shared how the interview went.";
  }
  if (/dog-health/.test(normalizedKey) &&
      /\b(?:dog|puppy|she|he|they)\b.{0,40}\b(?:better|great|fine|okay|well|recovering)\b/i.test(text)) {
    return "Subscriber said their dog is doing better.";
  }
  if (/trip/.test(normalizedKey) &&
      (outcome || /\b(?:i|we)\s+(?:got back|returned|landed)\b/i.test(text))) {
    return /\b(?:i|we)\s+(?:got back|returned|landed)\b/i.test(text)
      ? "Subscriber said they got back from the trip."
      : "Subscriber shared how the trip went.";
  }
  if (/new-job-first-day/.test(normalizedKey) &&
      /\b(?:first day|new job)\b.{0,35}\b(?:went|was|felt)\s+(?:really\s+)?(?:well|great|good|bad|okay|fine)\b/i.test(text)) {
    return "Subscriber shared how their first day went.";
  }
  return null;
}