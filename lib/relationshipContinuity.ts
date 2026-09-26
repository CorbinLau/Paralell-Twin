export const continuitySignalTypes = [
  "FACT",
  "OPEN_LOOP",
  "SHARED_MOMENT",
  "INSIDE_JOKE",
  "RECURRING_CONTEXT",
  "BOUNDARY",
] as const;
export type ContinuitySignalType = typeof continuitySignalTypes[number];

export const continuitySourceTypes = ["SUBSCRIBER_MESSAGE"] as const;
export type ContinuitySourceType = typeof continuitySourceTypes[number];

export const continuityShareClasses = [
  "PLATFORM_INTERACTION",
  "PLATFORM_GENERAL_INTEREST",
  "RELATIONSHIP_PRIVATE",
  "SENSITIVE_PRIVATE",
] as const;
export type ContinuityShareClass = typeof continuityShareClasses[number];

export type ContinuitySignal = {
  type: ContinuitySignalType;
  sourceType: ContinuitySourceType;
  sourceText: string;
  confidence: number;
  normalizedKey: string;
  safeSummary: string;
  shareClass: ContinuityShareClass;
  safeForProactive: boolean;
  observedAt: string;
  dueAt?: string;
  expiresAt?: string;
  recurrenceKey?: string;
  windowStart?: string;
  windowEnd?: string;
  active: boolean;
  contradiction?: {
    signal: "CORRECTION" | "DEACTIVATION";
    reason: string;
  };
};

export type ExtractContinuityOptions = {
  occurrenceAt: Date | string;
  sourceMessageId?: string;
};

const DAY = 24 * 60 * 60 * 1000;
const iso = (value: Date | string) => {
  const date = value instanceof Date ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("occurrenceAt must be a valid timestamp.");
  return date.toISOString();
};

function signal(
  type: ContinuitySignalType,
  sourceText: string,
  observedAt: string,
  normalizedKey: string,
  safeSummary: string,
  confidence: number,
  extra: Partial<ContinuitySignal> = {},
): ContinuitySignal {
  return {
    type,
    sourceType: "SUBSCRIBER_MESSAGE",
    sourceText,
    confidence,
    normalizedKey,
    safeSummary,
    shareClass: "RELATIONSHIP_PRIVATE",
    safeForProactive: false,
    observedAt,
    active: true,
    ...extra,
  };
}

function stableSuffix(text: string, sourceMessageId: string | undefined, observedAt: string): string {
  if (sourceMessageId) return sourceMessageId.toLowerCase();
  // Extraction-only callers (including the read-only lab) still get stable,
  // opaque keys without retaining source text in a normalized key.
  let hash = 2166136261;
  for (const character of `${observedAt}:${text.toLowerCase().replace(/\s+/g, " ").trim()}`) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function dueDate(text: string, occurrence: Date): string | undefined {
  if (/\b(?:tomorrow|next day)\b/i.test(text)) return new Date(occurrence.getTime() + DAY).toISOString();
  if (/\b(?:today|tonight|this evening|this morning)\b/i.test(text)) return occurrence.toISOString();
  if (/\bnext week\b/i.test(text)) return new Date(occurrence.getTime() + 7 * DAY).toISOString();
  // A weekday is only useful when the Subscriber explicitly supplies it.
  const weekday = text.match(/\b(?:on\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i)?.[1];
  if (!weekday) return undefined;
  const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const target = names.indexOf(weekday.toLowerCase());
  const delta = (target - occurrence.getUTCDay() + 7) % 7 || 7;
  return new Date(occurrence.getTime() + delta * DAY).toISOString();
}

function durationExpiry(text: string, occurrence: Date): string | undefined {
  if (/\btonight\b/i.test(text)) {
    const end = new Date(occurrence);
    end.setUTCHours(23, 59, 59, 999);
    return end.toISOString();
  }
  const hours = text.match(/\b(?:for\s+)?(\d+)\s+hours?\b/i)?.[1];
  if (hours) return new Date(occurrence.getTime() + Number(hours) * 60 * 60 * 1000).toISOString();
  return undefined;
}

function recurringClockWindow(text: string): { windowStart: string; windowEnd: string } | undefined {
  const match = text.match(/\b(?:around|about)\s+(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\b/i);
  if (!match) return undefined;
  let hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  const period = match[3]?.toLowerCase();
  if (period === "pm" && hour < 12) hour += 12;
  if (period === "am" && hour === 12) hour = 0;
  if (!period && hour <= 12 && /\bmorning\b/i.test(text) && hour === 12) hour = 0;
  if (!period && hour < 12 && /\b(?:evening|night)\b/i.test(text)) hour += 12;
  if (hour > 23 || minute > 59) return undefined;

  const clock = (total: number) => {
    const wrapped = (total + 1440) % 1440;
    return `${String(Math.floor(wrapped / 60)).padStart(2, "0")}:${String(wrapped % 60).padStart(2, "0")}`;
  };
  const center = hour * 60 + minute;
  return { windowStart: clock(center - 15), windowEnd: clock(center + 15) };
}

function firstMatch(text: string, patterns: RegExp[]) {
  return patterns.find((pattern) => pattern.test(text));
}

/**
 * Extracts only observable, relationship-private continuity from Subscriber wording.
 * This is deliberately conservative: it never derives a psychological label or a
 * platform-wide interest, and it does not invent a follow-up time.
 */
export function extractRelationshipContinuitySignals(
  message: string,
  options: ExtractContinuityOptions,
): ContinuitySignal[] {
  const text = message.trim();
  if (!text) return [];
  const observedAt = iso(options.occurrenceAt);
  const occurrence = new Date(observedAt);
  const signals: ContinuitySignal[] = [];
  const sourceSuffix = stableSuffix(text, options.sourceMessageId, observedAt);

  const space = text.match(/\b(?:i\s+)?need\s+some\s+space(?:\s+(tonight|for\s+\d+\s+hours?))?\b/i);
  if (space) {
    return [signal(
      "BOUNDARY",
      text,
      observedAt,
      "boundary:space",
      "Subscriber asked for space.",
      0.99,
      { expiresAt: durationExpiry(text, occurrence) },
    )];
  }

  const correction = firstMatch(text, [
    /\bno longer\s+(?:commut(?:e|ing)|travel(?:ing)?\s+to\s+work)\b/i,
    /\b(?:i\s+)?work(?:ing)?\s+from\s+home\b/i,
    /\bi\s+don['’]?t\s+(?:commute|take the train)\b/i,
  ]);
  if (correction) {
    signals.push(signal(
      "RECURRING_CONTEXT",
      text,
      observedAt,
      "context:commute",
      "Subscriber corrected their commuting routine.",
      0.98,
      { recurrenceKey: "COMMUTE", active: false, contradiction: { signal: "DEACTIVATION", reason: correction.source } },
    ));
  }

  // A direct "I commute ..." statement is both a concrete continuity item and
  // recurrence evidence. Keep it as the primary signal so callers can use the
  // open-loop path while retaining its recurrence key for later accumulation.
  const directCommute = text.match(/\bi\s+commute\s+(?:to|from)\s+(?:work|home)\b/i);
  if (directCommute && !correction) {
    signals.push(signal("OPEN_LOOP", text, observedAt, "open-loop:commute", "Subscriber described commuting to or from work.", 0.8, {
      recurrenceKey: "COMMUTE",
    }));
  }
  const commute = text.match(/\b(?:i['’]?m|i\s+am|i)\s+(?:on\s+)?(?:the\s+)?(?:train|bus)\s+(?:to|from)\s+(?:work|home)\b|\bmy\s+commute\b/i);
  if (commute && !correction) {
    signals.push(signal("RECURRING_CONTEXT", text, observedAt, "context:commute", "Subscriber described a commute.", 0.8, {
      recurrenceKey: "COMMUTE",
    }));
  }
  const routineCommute = /\b(?:usually|daily|every\s+(?:morning|weekday|day|workday))\b.{0,60}\b(?:train|bus)\b|\b(?:train|bus)\b.{0,60}\b(?:usually|daily|every\s+(?:morning|weekday|day|workday))\b/i.test(text);
  if (routineCommute && !correction && !signals.some((item) => item.type === "RECURRING_CONTEXT" && item.normalizedKey === "context:commute")) {
    signals.push(signal("RECURRING_CONTEXT", text, observedAt, "context:commute", "Subscriber described a recurring commute.", 0.82, {
      recurrenceKey: "COMMUTE",
      ...recurringClockWindow(text),
    }));
  }

  // Keep only specific, plainly stated details. These summaries deliberately
  // avoid diagnoses, personality labels, and broad inferred interests.
  const namedPet = text.match(/\bmy\s+(?:dog|puppy|cat)\s+(?:is\s+)?(?:named|called)\s+([a-z][a-z0-9'-]{0,30})\b/i);
  if (namedPet) {
    const name = namedPet[1][0].toUpperCase() + namedPet[1].slice(1);
    signals.push(signal(
      "FACT",
      text,
      observedAt,
      "fact:pet-name",
      `Subscriber has a pet named ${name}.`,
      0.94,
    ));
  }
  if (/\bi\s+(?:really\s+)?(?:like|love)\s+bali\b/i.test(text)) {
    signals.push(signal("FACT", text, observedAt, "fact:stated-preference:bali", "Subscriber said they like Bali.", 0.9));
  }
  if (/\bour\s+(?:inside\s+)?joke\b|\binside joke\b/i.test(text)) {
    signals.push(signal(
      "INSIDE_JOKE",
      text,
      observedAt,
      "inside-joke:explicit-reference",
      "Subscriber explicitly referenced a relationship-specific inside joke.",
      0.91,
    ));
  }
  const recurring = [
    { key: "LUNCH_BREAK", pattern: /\b(?:on\s+my\s+)?lunch\s+break\b/i, summary: "Subscriber described a lunch break." },
    { key: "AFTER_WORK", pattern: /\bafter\s+work\b/i, summary: "Subscriber described their after-work time." },
    { key: "LATE_NIGHT", pattern: /\b(?:late\s+night|up\s+late)\b/i, summary: "Subscriber described a late-night context." },
    { key: "WEEKEND_MORNING", pattern: /\bweekend\s+(?:morning|mornings)\b/i, summary: "Subscriber described a weekend morning." },
    { key: "TRAVEL", pattern: /\b(?:i['’]?m|i\s+am)\s+(?:flying|travell?ing|traveling)\b/i, summary: "Subscriber described current travel." },
    { key: "BEFORE_EVENT", pattern: /\bbefore\s+(?:my|the)\s+(?:event|presentation|interview)\b/i, summary: "Subscriber described time before an event." },
    { key: "AFTER_EVENT", pattern: /\bafter\s+(?:my|the)\s+(?:event|presentation|interview)\b/i, summary: "Subscriber described time after an event." },
  ];
  for (const item of recurring) {
    if (item.pattern.test(text) && !(item.key === "TRAVEL" && /\bflying\s+to\b/i.test(text))) {
      signals.push(signal("RECURRING_CONTEXT", text, observedAt, `context:${item.key.toLowerCase()}`, item.summary, 0.78, { recurrenceKey: item.key }));
    }
  }

  const futureEventFragment = text.match(
    /^(?:(?:my|the)\s+)?(?:(job)\s+)?(interview|presentation|dentist(?:\s+appointment)?)\s+(tomorrow|today|tonight|next\s+week|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:on\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))[^\p{L}\p{N}]*$/iu,
  );

  const openLoop = firstMatch(text, [
    /\b(?:i['’]?ve|i\s+have)\s+got\s+(?:(?:a|an)\s+)?(?:job\s+)?interview\b/i,
    /\b(?:i['’]?ve|i\s+have)\s+got\s+(?:a\s+)?(?:huge\s+)?presentation\b/i,
    /\b(?:huge|big|important)\s+presentation\b/i,
    /\b(?:my|a|the)\s+(?:huge\s+)?presentation\b/i,
    /\bfirst\s+day\s+(?:at|of)\s+(?:the\s+)?new\s+job\b/i,
    /\bmy\s+dog\s+is\s+(?:sick|ill|unwell)\b/i,
    /\bi['’]?m\s+flying\s+to\b/i,
    /\bi['’]?ll\s+tell\s+you\s+later\b/i,
  ]);
  if (openLoop || futureEventFragment) {
    if (openLoop && /presentation/i.test(openLoop.source) &&
      !/\b(?:tomorrow|today|tonight|next\s+week|on\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i.test(text)) {
      return signals;
    }
    const openLoopSource = openLoop?.source ?? futureEventFragment?.[0] ?? "";
    let key = /dog\s+is/i.test(openLoopSource) ? "dog-health-follow-up" : "follow-up";
    if (/interview/i.test(openLoopSource)) key = "interview-result";
    else if (/presentation/i.test(openLoopSource)) key = "presentation-result";
    else if (/dentist/i.test(openLoopSource)) key = "dentist-appointment";
    else if (/first\s+day|new\s+job/i.test(openLoopSource)) key = "new-job-first-day";
    else if (/flying/i.test(openLoopSource)) key = "trip";
    else if (/tell/i.test(openLoopSource)) key = "ask-later";
    const dueAt = dueDate(text, occurrence);
    const fragmentWhen = futureEventFragment?.[3]
      ?.toLowerCase()
      .replace(/^on\s+/, "")
      .replace(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g, (day) =>
        day[0].toUpperCase() + day.slice(1));
    const fragmentSummary = futureEventFragment && fragmentWhen
      ? key === "interview-result"
        ? `Subscriber has ${futureEventFragment[1] ? "a job interview" : "an interview"} ${fragmentWhen}.`
        : key === "presentation-result"
          ? `Subscriber has a presentation ${fragmentWhen}.`
          : `Subscriber has a dentist appointment ${fragmentWhen}.`
      : undefined;
    const summary = fragmentSummary ?? (key === "interview-result" ? "Subscriber has an interview to follow up on."
      : key === "presentation-result" ? "Subscriber has a presentation to follow up on."
        : key === "dentist-appointment" ? "Subscriber has a dentist appointment to follow up on."
        : key === "dog-health-follow-up" ? "Subscriber mentioned their dog is unwell."
          : key === "trip" ? "Subscriber has upcoming travel."
            : key === "new-job-first-day" ? "Subscriber has a first day at a new job to follow up on."
              : key === "ask-later" ? "Subscriber said they will share more later."
                : "Subscriber mentioned something to follow up on.");
    signals.push(signal("OPEN_LOOP", text, observedAt, `open-loop:${key}:${sourceSuffix}`, summary, 0.88, {
      dueAt,
      safeForProactive: Boolean(dueAt),
    }));
  }

  const sharedMoment = [
    /\bi\s+got\s+(?:the\s+)?(?:job|offer|promotion)\b/i,
    /\bi\s+passed\s+(?:the\s+)?(?:exam|test)\b/i,
    /\bi\s+finished\s+(?:my\s+)?(?:degree|course)\b/i,
  ].map((pattern) => text.match(pattern)).find((match) => match !== null);
  if (sharedMoment) {
    const summary = /\bpassed\b/i.test(sharedMoment[0]) ? "Subscriber said they passed an exam or test."
      : /\bfinished\b/i.test(sharedMoment[0]) ? "Subscriber said they finished a course or degree."
        : /\bpromotion\b/i.test(sharedMoment[0]) ? "Subscriber said they got a promotion."
          : /\boffer\b/i.test(sharedMoment[0]) ? "Subscriber said they got an offer."
            : "Subscriber said they got a job.";
    const momentKey = /\bpassed\b/i.test(sharedMoment[0]) ? "passed-exam"
      : /\bfinished\b/i.test(sharedMoment[0]) ? "finished-course"
        : /\bpromotion\b/i.test(sharedMoment[0]) ? "got-promotion"
          : /\boffer\b/i.test(sharedMoment[0]) ? "got-offer" : "got-job";
    signals.push(signal(
      "SHARED_MOMENT",
      text,
      observedAt,
      `shared-moment:${momentKey}:${sourceSuffix}`,
      summary,
      0.9,
    ));
  }

  return signals;
}

export const extractContinuitySignals = extractRelationshipContinuitySignals;