
import { getModel } from "../models/registry";

import type {
  ChatInput,
  RoutingDecision,
  TaskType,
} from "../types/inference";

export function classifyTask(
  prompt: string
): TaskType {
  const text = prompt.toLowerCase();

  const codingPattern =
    /\b(code|coding|programming|debug|debugging|typescript|javascript|python|java|sql|react|algorithm|refactor|function|compiler|repository|api)\b/;

  const analysisPattern =
    /\b(analyze|analyse|compare|evaluate|critique|reasoning|tradeoffs|trade-offs|architecture|strategy|investigate)\b/;

  if (codingPattern.test(text)) {
    return "coding";
  }

  if (analysisPattern.test(text)) {
    return "analysis";
  }

  return "general";
}

export function routeModel(
  input: ChatInput
): RoutingDecision {
  // Respect an explicit user model selection.
  if (input.model !== "auto") {
    return {
      model: getModel(input.model),
      reason: "Model explicitly selected by the user.",
    };
  }

  const task = classifyTask(input.prompt);

  if (task === "coding") {
    return {
      model: getModel("qwen"),
      reason:
        "Automatic routing detected a programming-related task.",
    };
  }

  if (task === "analysis") {
    return {
      model: getModel("llama"),
      reason:
        "Automatic routing detected an analytical task.",
    };
  }

  return {
    model: getModel("gemma"),
    reason:
      "Automatic routing selected the efficient general-purpose model.",
  };
}
