export type PresenceDecision = "SEND" | "NO_SEND";
export type PresenceIntensity = "QUIET" | "NORMAL" | "CLOSE";

export type PresenceReasonCode =
  | "ACTIVE_BOUNDARY"
  | "PENDING_HUMAN_REPLY"
  | "CREATOR_UNAVAILABLE"
  | "PRESENCE_DISABLED"
  | "ACTIVE_CONVERSATION"
  | "RECENT_SUBSCRIBER_ACTIVITY"
  | "RECENT_CREATOR_ACTIVITY"
  | "INVALID_ACTIVITY_TIMESTAMP"
  | "QUIET_WINDOW"
  | "INVALID_TIMEZONE"
  | "SATURATED"
  | "NO_MEANINGFUL_TRIGGER"
  | "DUE_OPEN_LOOP"
  | "RECURRING_CONTEXT";

export type ConversationActivityState = "ACTIVE" | "RECENT" | "IDLE" | "NONE";
export type ActivityTimestamp = Date | string;

export type OpenLoopTrigger = {
  resolved?: boolean;
  dueAt?: string;
  confidence?: number;
};

export type RecurringContextTrigger = {
  kind: string;
  confidence: number;
  evidenceCount: number;
  windowStart: string;
  windowEnd: string;
  timezoneName?: string;
  active?: boolean;
};

export type QuietWindow = { start: string; end: string };

export type PresencePulseInput = {
  now?: Date | string;
  subscriberBoundaryActive?: boolean;
  pendingHumanReply?: boolean;
  creatorAvailable?: boolean;
  presenceEnabled?: boolean;
  intensity?: PresenceIntensity;
  timezoneName?: string;
  currentConversationState?: ConversationActivityState;
  recentSubscriberActivityAt?: ActivityTimestamp;
  recentCreatorActivityAt?: ActivityTimestamp;
  activityQuietPeriodMinutes?: number;
  quietWindows?: QuietWindow[];
  openLoops?: OpenLoopTrigger[];
  recurringContexts?: RecurringContextTrigger[];
  recentPushes?: number;
  recentReplies?: number;
  recentMediaCount?: number;
  mediaSaturated?: boolean;
};

export type PresencePulseResult = {
  decision: PresenceDecision;
  reason: PresenceReasonCode;
  trigger?: "OPEN_LOOP" | "RECURRING_CONTEXT";
};

const OPEN_LOOP_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const toMinutes = (value: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes < 1440 ? minutes : null;
};

function minutesInTimezone(now: Date, timezoneName: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezoneName,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const hour = Number(parts.find((part) => part.type === "hour")?.value);
    const minute = Number(parts.find((part) => part.type === "minute")?.value);
    return Number.isInteger(hour) && Number.isInteger(minute) ? hour * 60 + minute : null;
  } catch {
    return null;
  }
}

function isInWindow(current: number, start: string, end: string, fullDayWhenEqual: boolean) {
  const from = toMinutes(start);
  const to = toMinutes(end);
  if (from === null || to === null) return false;
  if (from === to) return fullDayWhenEqual;
  return from < to ? current >= from && current < to : current >= from || current < to;
}

function inQuietWindow(now: Date, windows: QuietWindow[], timezoneName: string): boolean | null {
  if (windows.length === 0) return false;
  const current = minutesInTimezone(now, timezoneName);
  if (current === null) return null;
  return windows.some(({ start, end }) => {
    const from = toMinutes(start);
    const to = toMinutes(end);
    // A malformed persisted window must fail closed rather than silently reopen delivery.
    if (from === null || to === null) return true;
    return isInWindow(current, start, end, true);
  });
}

function timestampStatus(value: ActivityTimestamp, now: Date, quietPeriodMinutes: number): "recent" | "old" | "invalid" {
  const timestamp = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(timestamp) || timestamp > now.getTime()) return "invalid";
  return now.getTime() - timestamp <= quietPeriodMinutes * 60_000 ? "recent" : "old";
}

function isDue(loop: OpenLoopTrigger, now: Date) {
  if (loop.resolved || (loop.confidence ?? 1) < 0.5 || !loop.dueAt) return false;
  const due = new Date(loop.dueAt);
  if (Number.isNaN(due.getTime()) || due.getTime() > now.getTime()) return false;
  // Staleness only affects proactive eligibility; the relationship memory is retained.
  return now.getTime() - due.getTime() <= OPEN_LOOP_STALE_AFTER_MS;
}

function isRecurringNow(context: RecurringContextTrigger, now: Date) {
  if (context.active === false || context.confidence < 0.6 || context.evidenceCount < 2 ||
      !context.timezoneName) return false;
  const current = minutesInTimezone(now, context.timezoneName);
  if (current === null) return false;
  return isInWindow(current, context.windowStart, context.windowEnd, false);
}

export function evaluatePresencePulse(input: PresencePulseInput): PresencePulseResult {
  const now = new Date(input.now ?? Date.now());
  if (input.subscriberBoundaryActive) return { decision: "NO_SEND", reason: "ACTIVE_BOUNDARY" };
  if (input.pendingHumanReply) return { decision: "NO_SEND", reason: "PENDING_HUMAN_REPLY" };
  if (input.creatorAvailable === false) return { decision: "NO_SEND", reason: "CREATOR_UNAVAILABLE" };
  if (input.presenceEnabled === false) return { decision: "NO_SEND", reason: "PRESENCE_DISABLED" };
  if (!Number.isFinite(now.getTime())) return { decision: "NO_SEND", reason: "INVALID_ACTIVITY_TIMESTAMP" };
  if (input.currentConversationState === "ACTIVE") return { decision: "NO_SEND", reason: "ACTIVE_CONVERSATION" };
  const quietPeriodMinutes = Number.isInteger(input.activityQuietPeriodMinutes)
    ? Math.max(0, Math.min(1440, input.activityQuietPeriodMinutes!))
    : 30;
  if (input.currentConversationState === "RECENT") {
    return { decision: "NO_SEND", reason: "RECENT_SUBSCRIBER_ACTIVITY" };
  }
  if (input.recentSubscriberActivityAt) {
    const status = timestampStatus(input.recentSubscriberActivityAt, now, quietPeriodMinutes);
    if (status === "invalid") return { decision: "NO_SEND", reason: "INVALID_ACTIVITY_TIMESTAMP" };
    if (status === "recent") return { decision: "NO_SEND", reason: "RECENT_SUBSCRIBER_ACTIVITY" };
  }
  if (input.recentCreatorActivityAt) {
    const status = timestampStatus(input.recentCreatorActivityAt, now, quietPeriodMinutes);
    if (status === "invalid") return { decision: "NO_SEND", reason: "INVALID_ACTIVITY_TIMESTAMP" };
    if (status === "recent") return { decision: "NO_SEND", reason: "RECENT_CREATOR_ACTIVITY" };
  }
  const quietWindowResult = inQuietWindow(
    now,
    input.quietWindows ?? [],
    input.timezoneName ?? "UTC",
  );
  if (quietWindowResult === null) return { decision: "NO_SEND", reason: "INVALID_TIMEZONE" };
  if (quietWindowResult) return { decision: "NO_SEND", reason: "QUIET_WINDOW" };

  const intensity = input.intensity ?? "NORMAL";
  const pushLimit = intensity === "QUIET" ? 1 : intensity === "CLOSE" ? 4 : 3;
  if (input.mediaSaturated || (input.recentPushes ?? 0) >= pushLimit ||
      ((input.recentMediaCount ?? 0) >= 3 && (input.recentReplies ?? 0) === 0)) {
    return { decision: "NO_SEND", reason: "SATURATED" };
  }

  if ((input.openLoops ?? []).some((loop) => isDue(loop, now))) {
    return { decision: "SEND", reason: "DUE_OPEN_LOOP", trigger: "OPEN_LOOP" };
  }
  if ((input.recurringContexts ?? []).some((context) => isRecurringNow(context, now))) {
    return { decision: "SEND", reason: "RECURRING_CONTEXT", trigger: "RECURRING_CONTEXT" };
  }
  return { decision: "NO_SEND", reason: "NO_MEANINGFUL_TRIGGER" };
}

export const presencePulse = evaluatePresencePulse;