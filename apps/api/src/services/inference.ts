
import type {
  ChatInput,
  InferenceResult,
} from "../types/inference";

import type {
  InferenceProvider,
} from "../providers/base";

import { isModelKey } from "../models/registry";
import { routeModel } from "./router";
import { ApiError, badRequest } from "../utils/errors";

export const MAX_PROMPT_LENGTH = 4000;
export const MAX_OUTPUT_TOKENS = 1024;

export function validateChatInput(
  body: unknown
): ChatInput {
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    throw badRequest("Expected a JSON object.");
  }

  const input = body as Record<string, unknown>;

  if (
    typeof input.prompt !== "string" ||
    !input.prompt.trim() ||
    input.prompt.length > MAX_PROMPT_LENGTH
  ) {
    throw badRequest(
      "Enter a prompt between 1 and 4000 characters."
    );
  }

  const model = input.model ?? "auto";

  if (
    model !== "auto" &&
    !isModelKey(model)
  ) {
    throw badRequest(
      "The selected model is not supported."
    );
  }

  const temperature = input.temperature ?? 0.5;

  if (
    typeof temperature !== "number" ||
    !Number.isFinite(temperature) ||
    temperature < 0 ||
    temperature > 1
  ) {
    throw badRequest(
      "Temperature must be between 0 and 1."
    );
  }

  const maxTokens = input.maxTokens ?? 512;

  if (
    typeof maxTokens !== "number" ||
    !Number.isInteger(maxTokens) ||
    maxTokens < 64 ||
    maxTokens > MAX_OUTPUT_TOKENS
  ) {
    throw badRequest(
      "Maximum output tokens must be between 64 and 1024."
    );
  }

  return {
    prompt: input.prompt.trim(),
    model,
    temperature,
    maxTokens,
  };
}

export async function runInference(
  input: ChatInput,
  provider: InferenceProvider
): Promise<InferenceResult> {
  const decision = routeModel(input);
  const model = decision.model;

  if (model.provider !== provider.name) {
    throw new ApiError(
      503,
      "PROVIDER_UNAVAILABLE",
      "The selected inference provider is unavailable."
    );
  }

  const started = Date.now();

  const result = await provider.generate(
    model,
    input
  );

  return {
    success: true,
    response: result.text,
    model: model.id,
    modelKey: model.key,
    modelName: model.name,
    provider: provider.name,
    routingReason: decision.reason,
    latencyMs: Date.now() - started,
    usage: result.usage,
  };
}
