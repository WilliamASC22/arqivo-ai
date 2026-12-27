
export type ModelKey =
  | "gemma"
  | "llama"
  | "qwen";

export type ModelSelection = ModelKey | "auto";

export type TaskType =
  | "general"
  | "analysis"
  | "coding";

export interface ModelDefinition {
  key: ModelKey;
  id: string;
  name: string;
  developer: string;
  provider: "cloudflare";
  description: string;
  tasks: readonly TaskType[];
  responseFormat: "legacy" | "openai";
}

export interface ChatInput {
  prompt: string;
  model: ModelSelection;
  temperature: number;
  maxTokens: number;
}

export interface TokenUsage {
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
}

export interface ProviderResult {
  text: string;
  usage: TokenUsage;
}

export interface RoutingDecision {
  model: ModelDefinition;
  reason: string;
}

export interface InferenceResult {
  success: true;
  response: string;
  model: string;
  modelKey: ModelKey;
  modelName: string;
  provider: string;
  routingReason: string;
  latencyMs: number;
  usage: TokenUsage;
}
