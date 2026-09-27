export type ConversationTimestampDisplay = {
  dayKey: string;
  dayLabel: string;
  timeLabel: string;
};

export type ConversationTimestampFormat = {
  locale?: string;
  timeZone?: string;
};

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function getCalendarDateParts(date: Date, format: ConversationTimestampFormat) {
  if (!format.timeZone) {
    return {
      year: date.getFullYear(),
      month: date.getMonth(),
      day: date.getDate(),
    };
  }

  const parts = new Intl.DateTimeFormat(format.locale, {
    timeZone: format.timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    year: Number(values.year),
    month: Number(values.month) - 1,
    day: Number(values.day),
  };
}

export function getConversationTimestampDisplay(
  timestamp: string,
  referenceDate: Date = new Date(),
  format: ConversationTimestampFormat = {},
): ConversationTimestampDisplay | null {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;

  const { year, month, day } = getCalendarDateParts(date, format);
  const referenceParts = getCalendarDateParts(referenceDate, format);
  const dayKey = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const referenceMidnight = Date.UTC(
    referenceParts.year,
    referenceParts.month,
    referenceParts.day,
  );
  const messageMidnight = Date.UTC(year, month, day);
  const daysAgo = Math.round((referenceMidnight - messageMidnight) / MS_PER_DAY);

  const dateFormatOptions: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "short",
    day: "numeric",
  };
  const timeFormatOptions: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
  };
  if (format.timeZone) {
    dateFormatOptions.timeZone = format.timeZone;
    timeFormatOptions.timeZone = format.timeZone;
  }

  const dayLabel = daysAgo === 0
    ? "Today"
    : daysAgo === 1
      ? "Yesterday"
      : new Intl.DateTimeFormat(format.locale, dateFormatOptions).format(date);

  return {
    dayKey,
    dayLabel,
    timeLabel: new Intl.DateTimeFormat(format.locale, timeFormatOptions).format(date),
  };
}