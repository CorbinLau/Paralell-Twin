export type DiscoverVisualTestFixture = {
  displayName: string;
  shortLine: string;
  presenceLine: string;
  testOnly: true;
  fixtureNumber: number;
  visualTone: string;
  visualAspectRatio: string;
  visualPattern: number;
  identityMark: string;
};

const visualSamples = [
  {
    displayName: "Rowan Ellis",
    shortLine: "Collects little rituals from slow mornings and city walks.",
    presenceLine: "Around in small pockets today",
    visualTone: "#947d88",
    visualAspectRatio: "4 / 5",
    visualPattern: 0,
    identityMark: "RE",
  },
  {
    displayName: "Noor Santos",
    shortLine: "Good food, long reads, and a growing list of places to see.",
    presenceLine: "Usually replies after studio hours",
    visualTone: "#718893",
    visualAspectRatio: "1 / 1",
    visualPattern: 1,
    identityMark: "NS",
  },
  {
    displayName: "Milo Park",
    shortLine: "A maker sharing the process, not a polished version of every day.",
    presenceLine: "Sharing when the mood feels right",
    visualTone: "#917d9c",
    visualAspectRatio: "3 / 4",
    visualPattern: 2,
    identityMark: "MP",
  },
  {
    displayName: "Wren Ellis",
    shortLine: "Keeps a small garden and a list of quiet coast paths.",
    presenceLine: "Taking a quiet day",
    visualTone: "#718c79",
    visualAspectRatio: "5 / 4",
    visualPattern: 3,
    identityMark: "WE",
  },
  {
    displayName: "Zoe Laurent",
    shortLine: "Finds stories in old buildings, cafés, and train windows.",
    presenceLine: "Most active between trips",
    visualTone: "#a18064",
    visualAspectRatio: "2 / 3",
    visualPattern: 1,
    identityMark: "ZL",
  },
  {
    displayName: "Samir Cole",
    shortLine: "Making room for music, movement, and unhurried weekends.",
    presenceLine: "Back later this week",
    visualTone: "#6e778b",
    visualAspectRatio: "6 / 5",
    visualPattern: 2,
    identityMark: "SC",
  },
  {
    displayName: "Tess Nguyen",
    shortLine: "A curious cook documenting weeknight experiments and recipes.",
    presenceLine: "A few notes at a time",
    visualTone: "#9a7d71",
    visualAspectRatio: "9 / 10",
    visualPattern: 3,
    identityMark: "TN",
  },
  {
    displayName: "Jules Rowan",
    shortLine: "Gentle structure for creative work and more off-screen time.",
    presenceLine: "Here in short pockets",
    visualTone: "#708787",
    visualAspectRatio: "3 / 5",
    visualPattern: 0,
    identityMark: "JR",
  },
] as const;

export const DISCOVER_VISUAL_TEST_FIXTURES: DiscoverVisualTestFixture[] = visualSamples.map(
  (sample, index) => ({
    ...sample,
    testOnly: true,
    fixtureNumber: index + 1,
  }),
);