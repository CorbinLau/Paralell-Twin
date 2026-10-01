export type DiscoverVisualTestFixture = {
  displayName: string;
  shortLine: string;
  presenceLine: string;
  testOnly: true;
  fixtureNumber: number;
  visualTone: string;
};

const visualTones = [
  "#947d88",
  "#718893",
  "#917d9c",
  "#718c79",
  "#a18064",
  "#6e778b",
  "#9a7d71",
  "#708787",
] as const;

export const DISCOVER_VISUAL_TEST_FIXTURES: DiscoverVisualTestFixture[] = visualTones.map(
  (visualTone, index) => ({
    displayName: `Visual Test ${String(index + 1).padStart(2, "0")}`,
    shortLine: "TEST ONLY — abstract identity art for layout review.",
    presenceLine: "Development visual fixture · no account or profile.",
    testOnly: true,
    fixtureNumber: index + 1,
    visualTone,
  }),
);