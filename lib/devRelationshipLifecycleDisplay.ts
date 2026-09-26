export function getTwinResponseTraceSummary(recorded: boolean) {
  return {
    label: "Twin response trace",
    value: recorded
      ? "Recorded · no message generated or sent"
      : "Not recorded · no message generated or sent",
  };
}