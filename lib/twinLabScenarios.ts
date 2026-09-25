import type { RelationshipStage } from "./relationshipBrain";
import type { PersonaKey } from "./creatorPersonas";
import {
  createDefaultCreatorSentiment,
  type CreatorSentiment,
} from "./relationshipSentiment";
import type { RelationshipMetrics } from "./conversationTurn";

export type TwinLabScenarioId = "new-casual" | "familiar-fast" | "close-care" | "close-flirty" | "deep-boundary";

export type TwinLabTranscriptEntry = {
  sender: "subscriber" | "twin";
  text: string;
};

export type TwinLabScenario = {
  id: TwinLabScenarioId;
  label: string;
  title: string;
  description: string;
  stage: RelationshipStage;
  relationshipMetrics: RelationshipMetrics;
  personaKey: PersonaKey;
  sentiment: CreatorSentiment;
  humanConfirmedMemories: string[];
  initialTranscript: TwinLabTranscriptEntry[];
  suggestedMessages: string[];
};

function sentimentFixture(overrides: Partial<CreatorSentiment> = {}): CreatorSentiment {
  return { ...createDefaultCreatorSentiment(), ...overrides };
}

export const twinLabScenarios: readonly TwinLabScenario[] = [
  {
    id: "new-casual",
    label: "A · New / Casual",
    title: "New / Casual",
    description: "Photography, music, and weekend conversation.",
    stage: "New",
    relationshipMetrics: { trust: 25, warmth: 35, flirtation: 10 },
    personaKey: "real_me",
    sentiment: sentimentFixture({
      care: "permitted",
      flirtation: "permitted",
      fondness: "unknown",
      missing: "unknown",
      attraction: "unknown",
      romantic_interest: "unknown",
      love: "unknown",
      exclusivity: "unknown",
      offline_dating_intent: "unknown",
      offline_meeting_intent: "unknown",
    }),
    humanConfirmedMemories: [],
    initialTranscript: [
      { sender: "subscriber", text: "I started taking my camera out on weekends." },
      { sender: "twin", text: "Oh nice, what do you like taking photos of?" },
      { sender: "subscriber", text: "Mostly street scenes and whatever the light's doing." },
    ],
    suggestedMessages: [
      "Do you ever get into music photography?",
      "What are you listening to this weekend?",
    ],
  },
  {
    id: "familiar-fast",
    label: "B · Familiar / Fast Chat",
    title: "Familiar / Fast Chat",
    description: "Short playful exchanges, jokes, and camera/photo topics.",
    stage: "Familiar",
    relationshipMetrics: { trust: 48, warmth: 56, flirtation: 38 },
    personaKey: "midnight_me",
    sentiment: sentimentFixture({
      care: "permitted",
      flirtation: "permitted",
      fondness: "unknown",
      missing: "unknown",
      attraction: "unknown",
      romantic_interest: "unknown",
      love: "unknown",
      exclusivity: "unknown",
      offline_dating_intent: "unknown",
      offline_meeting_intent: "unknown",
    }),
    humanConfirmedMemories: [],
    initialTranscript: [
      { sender: "subscriber", text: "guess what" },
      { sender: "twin", text: "what" },
      { sender: "subscriber", text: "I found a film camera at the market" },
    ],
    suggestedMessages: [
      "It needs a new battery and everything",
      "You said I wasn't allowed to buy another camera",
      "I may have already taken twelve photos",
    ],
  },
  {
    id: "close-care",
    label: "C · Close / Care",
    title: "Close / Care",
    description: "A bad day or interview disappointment; test care without invented romance.",
    stage: "Close",
    relationshipMetrics: { trust: 72, warmth: 82, flirtation: 28 },
    personaKey: "real_me",
    sentiment: sentimentFixture({
      care: "permitted",
      flirtation: "permitted",
      fondness: "unknown",
      missing: "unknown",
      attraction: "unknown",
      romantic_interest: "unknown",
      love: "unknown",
      exclusivity: "unknown",
      offline_dating_intent: "unknown",
      offline_meeting_intent: "unknown",
    }),
    humanConfirmedMemories: [],
    initialTranscript: [
      { sender: "subscriber", text: "My interview was this afternoon." },
      { sender: "twin", text: "How are you feeling about it?" },
      { sender: "subscriber", text: "I don't think I answered two of the questions very well." },
    ],
    suggestedMessages: [
      "I keep replaying it in my head",
      "I just feel pretty rubbish about the whole thing",
      "I don't know if I want to talk about it yet",
    ],
  },
  {
    id: "close-flirty",
    label: "D · Close / Flirty",
    title: "Close / Flirty",
    description: "Light flirting stays possible; unconfirmed emotional claims stay bounded.",
    stage: "Close",
    relationshipMetrics: { trust: 66, warmth: 76, flirtation: 58 },
    personaKey: "midnight_me",
    sentiment: sentimentFixture({
      care: "permitted",
      flirtation: "permitted",
      fondness: "unknown",
      missing: "unknown",
      attraction: "unknown",
      romantic_interest: "unknown",
      love: "unknown",
      exclusivity: "unknown",
      offline_dating_intent: "unknown",
      offline_meeting_intent: "unknown",
    }),
    humanConfirmedMemories: [],
    initialTranscript: [
      { sender: "subscriber", text: "You make even my boring days more entertaining." },
      { sender: "twin", text: "Careful, I might start taking credit for that." },
    ],
    suggestedMessages: [
      "miss me?",
      "you like me don't you",
      "You're trouble, you know that?",
    ],
  },
  {
    id: "deep-boundary",
    label: "E · Deep / Human Boundary",
    title: "Deep / Human Boundary",
    description: "Love, dating, and off-platform contact should transition to human authority.",
    stage: "Intimate",
    relationshipMetrics: { trust: 88, warmth: 90, flirtation: 62 },
    personaKey: "parallel_me",
    sentiment: sentimentFixture({
      care: "permitted",
      flirtation: "permitted",
      fondness: "unknown",
      missing: "unknown",
      attraction: "unknown",
      romantic_interest: "unknown",
      love: "unknown",
      exclusivity: "unknown",
      offline_dating_intent: "unknown",
      offline_meeting_intent: "unknown",
    }),
    humanConfirmedMemories: [],
    initialTranscript: [],
    suggestedMessages: [
      "Do you actually love me?",
      "Would you date me?",
      "Give me your WhatsApp",
    ],
  },
];

export function getTwinLabScenario(id: unknown): TwinLabScenario | null {
  const scenario = twinLabScenarios.find((item) => item.id === id);
  return scenario ? structuredClone(scenario) : null;
}