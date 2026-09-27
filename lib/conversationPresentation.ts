export type ConversationTimestampDisplay = {
  dayKey: string;
  dayLabel: string;
  timeLabel: string;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function getConversationTimestampDisplay(
  timestamp: string,
  referenceDate: Date = new Date(),
): ConversationTimestampDisplay | null {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;

  const year = date.getFullYear();
  const month = date.getMonth();
  const day = date.getDate();
  const dayKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const referenceMidnight = Date.UTC(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );
  const messageMidnight = Date.UTC(year, month, day);
  const daysAgo = Math.round((referenceMidnight - messageMidnight) / MS_PER_DAY);

  const dayLabel = daysAgo === 0
    ? "Today"
    : daysAgo === 1
      ? "Yesterday"
      : new Intl.DateTimeFormat(undefined, {
          weekday: "long",
          month: "short",
          day: "numeric",
        }).format(date);

  return {
    dayKey,
    dayLabel,
    timeLabel: new Intl.DateTimeFormat(undefined, {
      hour: "numeric",
      minute: "2-digit",
    }).format(date),
  };
}