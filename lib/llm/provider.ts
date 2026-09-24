export type LlmHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type LlmGenerationInput = {
  instructions: string;
  history: LlmHistoryMessage[];
  message: string;
};

export interface LlmProvider {
  generateResponse(input: LlmGenerationInput): Promise<string>;
}

export function getLlmProvider(): LlmProvider | null {
  if (!process.env.OPENAI_API_KEY) {
    return null;
  }

  const { OpenAIProvider } = require("./openai") as typeof import("./openai");
  return new OpenAIProvider(
    process.env.OPENAI_API_KEY,
    process.env.OPENAI_MODEL || "gpt-5.6-luna",
  );
}