
import type { InferenceProvider } from "./base";

import type {
  ChatInput,
  ModelDefinition,
  ProviderResult,
} from "../types/inference";

import { ApiError } from "../utils/errors";

export interface AiBinding {
  run(
    model: string,
    input: Record<string, unknown>
  ): Promise<unknown>;
}

function asRecord(
  value: unknown
): Record<string, unknown> {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>;
  }

  return {};
}

function readTokenCount(
  value: unknown
): number | null {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  )
    ? value
    : null;
}

export function normalizeResponse(
  raw: unknown
): ProviderResult {
  const result = asRecord(raw);

  let text = "";

  // Traditional Workers AI response format.
  if (typeof result.response === "string") {
    text = result.response;
  }

  // OpenAI-compatible response format.
  if (!text.trim() && Array.isArray(result.choices)) {
    const choice = asRecord(result.choices[0]);
    const message = asRecord(choice.message);

    if (typeof message.content === "string") {
      text = message.content;
    }
  }

  if (!text.trim()) {
    throw new ApiError(
      502,
      "INVALID_MODEL_RESPONSE",
      "The model did not return usable text."
    );
  }

  const usage = asRecord(result.usage);

  const promptTokens = readTokenCount(
    usage.prompt_tokens
  );

  const completionTokens = readTokenCount(
    usage.completion_tokens
  );

  const reportedTotal = readTokenCount(
    usage.total_tokens
  );

  const totalTokens =
    reportedTotal ??
    (
      promptTokens !== null &&
      completionTokens !== null
        ? promptTokens + completionTokens
        : null
    );

  return {
    text: text.trim(),
    usage: {
      promptTokens,
      completionTokens,
      totalTokens,
    },
  };
}

export class CloudflareProvider
  implements InferenceProvider
{
  readonly name = "cloudflare";

  constructor(
    private readonly ai: AiBinding
  ) {}

  async generate(
    model: ModelDefinition,
    input: ChatInput
  ): Promise<ProviderResult> {
    const messages = [
      {
        role: "system",
        content:
          "You are Arqivo AI, a helpful and accurate AI assistant. " +
          "Explain information clearly, acknowledge uncertainty, " +
          "and never invent sources or facts.",
      },
      {
        role: "user",
        content: input.prompt,
      },
    ];

    const payload: Record<string, unknown> = {
      messages,
      temperature: input.temperature,
      stream: false,
    };

    if (model.responseFormat === "openai") {
      payload.max_completion_tokens = input.maxTokens;
    } else {
      payload.max_tokens = input.maxTokens;
    }

    const raw = await this.ai.run(
      model.id,
      payload
    );

    return normalizeResponse(raw);
  }
}
