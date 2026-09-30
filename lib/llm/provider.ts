export type LlmHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type LlmGenerationInput = {
  instructions: string;
  history: LlmHistoryMessage[];
  message: string;
};

export type LlmGenerationWithMediaIntent = {
  reply: string;
  /**
   * Untrusted model output. The conversational routing layer validates it
   * before it can reach the content router.
   */
  mediaIntent: unknown;
};

export interface LlmProvider {
  generateResponse(input: LlmGenerationInput): Promise<string>;
  generateResponseWithMediaIntent?(
    input: LlmGenerationInput,
  ): Promise<LlmGenerationWithMediaIntent>;
}

/**
 * Parse only the whole JSON document returned under the Responses API's strict
 * JSON-schema format. Never try to recover JSON embedded in ordinary prose.
 */
export function parseLlmGenerationWithMediaIntent(
  outputText: string,
): LlmGenerationWithMediaIntent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(outputText);
  } catch {
    throw new Error("The LLM returned an invalid structured response.");
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The LLM returned an invalid structured response.");
  }

  const record = parsed as Record<string, unknown>;
  const keys = Object.keys(record);
  if (
    keys.length !== 2 ||
    !Object.prototype.hasOwnProperty.call(record, "reply") ||
    !Object.prototype.hasOwnProperty.call(record, "mediaIntent") ||
    typeof record.reply !== "string" ||
    !record.reply.trim()
  ) {
    throw new Error("The LLM returned an invalid structured response.");
  }

  return {
    reply: record.reply.trim(),
    mediaIntent: record.mediaIntent,
  };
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