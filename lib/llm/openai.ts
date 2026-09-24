import OpenAI from "openai";
import type { LlmGenerationInput, LlmProvider } from "./provider";

export class OpenAIProvider implements LlmProvider {
  private readonly client: OpenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new OpenAI({ apiKey });
  }

  async generateResponse({ instructions, history, message }: LlmGenerationInput) {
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
    });

    const text = response.output_text?.trim();
    if (!text) {
      throw new Error("The LLM returned no response text.");
    }

    return text;
  }
}