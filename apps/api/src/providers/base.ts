
import type {
  ChatInput,
  ModelDefinition,
  ProviderResult,
} from "../types/inference";

export interface InferenceProvider {
  readonly name: string;

  generate(
    model: ModelDefinition,
    input: ChatInput
  ): Promise<ProviderResult>;
}
