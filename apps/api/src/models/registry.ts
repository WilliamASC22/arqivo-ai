
import type {
  ModelDefinition,
  ModelKey,
} from "../types/inference";

export const MODELS = {
  gemma: {
    key: "gemma",
    id: "@cf/google/gemma-4-26b-a4b-it",
    name: "Gemma 4 26B",
    developer: "Google",
    provider: "cloudflare",
    description:
      "Efficient general-purpose assistance and summarization.",
    tasks: ["general", "analysis"],
    responseFormat: "openai",
  },

  llama: {
    key: "llama",
    id: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    name: "Llama 3.3 70B",
    developer: "Meta",
    provider: "cloudflare",
    description:
      "Advanced general-purpose analysis and detailed writing.",
    tasks: ["general", "analysis"],
    responseFormat: "legacy",
  },

  qwen: {
    key: "qwen",
    id: "@cf/qwen/qwen2.5-coder-32b-instruct",
    name: "Qwen 2.5 Coder 32B",
    developer: "Qwen",
    provider: "cloudflare",
    description:
      "Specialized programming, debugging and code generation.",
    tasks: ["coding", "general"],
    responseFormat: "legacy",
  },
} as const satisfies Record<ModelKey, ModelDefinition>;

export function isModelKey(
  value: unknown
): value is ModelKey {
  return (
    typeof value === "string" &&
    Object.hasOwn(MODELS, value)
  );
}

export function getModel(
  key: ModelKey
): ModelDefinition {
  return MODELS[key];
}

export function listModels() {
  return Object.values(MODELS);
}
