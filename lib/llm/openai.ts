import OpenAI from "openai";
import {
  parseLlmGenerationWithMediaIntent,
  type LlmGenerationInput,
  type LlmProvider,
} from "./provider";

export const mediaIntentResponseFormat = {
  type: "json_schema",
  name: "conversation_reply_with_media_intent",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      reply: { type: "string" },
      mediaIntent: {
        anyOf: [
          {
            type: "object",
            additionalProperties: false,
            properties: {
              theme: { type: "string" },
              mediaType: { type: "string", enum: ["PHOTO", "VIDEO"] },
            },
            required: ["theme", "mediaType"],
          },
          { type: "null" },
        ],
      },
    },
    required: ["reply", "mediaIntent"],
  },
} as const;

export class OpenAIProvider implements LlmProvider {
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async generateResponse({ instructions, history, message }: LlmGenerationInput) {
    return this.createResponseText({ instructions, history, message });
  }

  async generateResponseWithMediaIntent(input: LlmGenerationInput) {
    const text = await this.createResponseText(input, mediaIntentResponseFormat);
    return parseLlmGenerationWithMediaIntent(text);
  }

  private async createResponseText(
    { instructions, history, message }: LlmGenerationInput,
    format?: typeof mediaIntentResponseFormat,
  ): Promise<string> {
    const response = await this.client.responses.create({
      model: this.model,
      instructions,
      input: [
        ...history.map((item) => ({
          role: item.role,
          content: item.content,
        })),
        { role: "user" as const, content: message },
      ],
      ...(format ? { text: { format } } : {}),
    });

    const text = response.output_text?.trim();
    if (!text) throw new Error("The LLM returned no response text.");
    return text;
  }
}