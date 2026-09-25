import type { ActiveCreatorCanon } from "./creatorCanon";
import type { CreatorPersona } from "./creatorPersonas";
import type { ConversationTurnResult } from "./conversationTurn";
import { runConversationTurn, type ConversationTurnInput } from "./conversationTurn";
import type { LlmHistoryMessage, LlmProvider } from "./llm/provider";
import { buildTwinLabIdentityTurnInputs, type TwinLabIdentityProfile } from "./twinLabIdentityFixtures";
import type { TwinLabScenario } from "./twinLabScenarios";

export const MAX_SEQUENTIAL_MESSAGES = 20;
export const MAX_SEQUENTIAL_MESSAGE_LENGTH = 2000;
export const MAX_SEQUENTIAL_HISTORY = MAX_SEQUENTIAL_MESSAGES * 2;

export type SequentialVariant = {
  profile: TwinLabIdentityProfile;
  turns: ConversationTurnResult[];
  history: LlmHistoryMessage[];
};

export type SequentialRun = {
  messages: string[];
  variants: SequentialVariant[];
};

export type SequentialProviderFactory = (
  profile: TwinLabIdentityProfile,
  turn: number,
) => LlmProvider | null | undefined;

export type SequentialTurnResult = {
  message: string;
  variants: SequentialVariant[];
};

export function validateSequentialMessages(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SEQUENTIAL_MESSAGES) return null;
  const messages = value.map((message) => typeof message === "string" ? message.trim() : "");
  if (messages.some((message) => !message || message.length > MAX_SEQUENTIAL_MESSAGE_LENGTH)) return null;
  return messages;
}

export function validateSequentialHistory(value: unknown): value is LlmHistoryMessage[] {
  return Array.isArray(value) &&
    value.length <= MAX_SEQUENTIAL_HISTORY &&
    value.every((item) =>
      item !== null &&
      typeof item === "object" &&
      ((item as { role?: unknown }).role === "user" || (item as { role?: unknown }).role === "assistant")
    ) &&
    value.every((item) => typeof (item as { content?: unknown }).content === "string");
}

export async function runTwinLabSequential({
  messages,
  persona,
  creatorCanon,
  scenario,
  providerFactory,
}: {
  messages: string[];
  persona: CreatorPersona;
  creatorCanon: ActiveCreatorCanon;
  scenario: TwinLabScenario;
  providerFactory?: SequentialProviderFactory;
}): Promise<SequentialRun> {
  const normalized = validateSequentialMessages(messages);
  if (!normalized) throw new Error("Sequential messages must be non-empty strings within the development limits.");

  const variants = buildTwinLabIdentityTurnInputs({
    message: normalized[0] ?? "",
    persona,
    creatorCanon,
    scenario,
  }).map(({ profile }) => ({
    profile,
    turns: [] as ConversationTurnResult[],
    history: [] as LlmHistoryMessage[],
  }));

  for (let turnIndex = 0; turnIndex < normalized.length; turnIndex += 1) {
    const message = normalized[turnIndex];
    await Promise.all(variants.map(async (variant) => {
      const base = buildTwinLabIdentityTurnInputs({
        message,
        persona,
        creatorCanon,
        scenario,
      }).find(({ profile }) => profile.id === variant.profile.id);
      if (!base) throw new Error("Sequential identity profile unavailable.");
      const input: ConversationTurnInput = {
        ...base.input,
        relationshipId: `twin-lab-identity-sequential-${variant.profile.id}`,
        history: variant.history.map((item) => ({ ...item })),
        provider: providerFactory?.(variant.profile, turnIndex),
      };
      const result = await runConversationTurn(input);
      variant.turns.push(result);
      variant.history.push({ role: "user", content: message });
      variant.history.push({ role: "assistant", content: result.response.text });
      if (!validateSequentialHistory(variant.history)) {
        throw new Error("Sequential identity history exceeded its development limit.");
      }
    }));
  }
  return { messages: normalized, variants };
}

export async function runTwinLabSequentialTurn({
  message,
  histories,
  persona,
  creatorCanon,
  scenario,
  providerFactory,
}: {
  message: string;
  histories: [LlmHistoryMessage[], LlmHistoryMessage[]];
  persona: CreatorPersona;
  creatorCanon: ActiveCreatorCanon;
  scenario: TwinLabScenario;
  providerFactory?: SequentialProviderFactory;
}): Promise<SequentialTurnResult> {
  const normalized = validateSequentialMessages([message]);
  if (!normalized) throw new Error("Sequential message must be a non-empty string within the development limits.");
  if (histories.length !== 2 || !histories.every(validateSequentialHistory)) {
    throw new Error("Sequential histories are invalid.");
  }
  const inputs = buildTwinLabIdentityTurnInputs({ message: normalized[0], persona, creatorCanon, scenario });
  const variants = await Promise.all(inputs.map(async ({ profile, input }, index) => {
    const history = histories[index].map((item) => ({ ...item }));
    const turn = await runConversationTurn({
      ...input,
      relationshipId: `twin-lab-identity-sequential-${profile.id}`,
      history,
      provider: providerFactory?.(profile, 0),
    });
    const updatedHistory = [...history, { role: "user" as const, content: normalized[0] },
      { role: "assistant" as const, content: turn.response.text }];
    if (!validateSequentialHistory(updatedHistory)) throw new Error("Sequential identity history is invalid.");
    return { profile, turns: [turn], history: updatedHistory };
  }));
  return { message: normalized[0], variants };
}