import assert from "node:assert/strict";
import test from "node:test";
import { getConversationTimestampDisplay } from "../lib/conversationPresentation";

test("conversation timestamps identify messages from today and retain local time", () => {
  const referenceDate = new Date(2026, 8, 27, 12, 0);
  const messageDate = new Date(2026, 8, 27, 19, 42);
  const display = getConversationTimestampDisplay(messageDate.toISOString(), referenceDate);

  assert.equal(display?.dayLabel, "Today");
  assert.equal(display?.dayKey, "2026-09-27");
  assert.equal(
    display?.timeLabel,
    new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(messageDate),
  );
});

test("conversation timestamps identify yesterday and older calendar dates", () => {
  const referenceDate = new Date(2026, 8, 27, 12, 0);
  const yesterday = getConversationTimestampDisplay(
    new Date(2026, 8, 26, 21, 5).toISOString(),
    referenceDate,
  );
  const olderDate = new Date(2026, 8, 20, 8, 10);
  const older = getConversationTimestampDisplay(olderDate.toISOString(), referenceDate);

  assert.equal(yesterday?.dayLabel, "Yesterday");
  assert.equal(yesterday?.dayKey, "2026-09-26");
  assert.equal(
    older?.dayLabel,
    new Intl.DateTimeFormat(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric",
    }).format(olderDate),
  );
});

test("invalid conversation timestamps are omitted", () => {
  assert.equal(getConversationTimestampDisplay("not-a-date", new Date(2026, 8, 27)), null);
});