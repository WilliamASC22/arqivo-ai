
import type {
  ChatInput,
  ModelDefinition,
} from "../types/inference";

import {
  normalizeResponse,
  type AiBinding,
} from "../providers/cloudflare";

import { getModel } from "../models/registry";
import { validateChatInput } from "./inference";
import { routeModel } from "./router";
import { ApiError, badRequest } from "../utils/errors";

export type GenerationMode =
  | "stream"
  | "text"
  | "structured";

export interface ConversationMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AdvancedInput extends ChatInput {
  mode: GenerationMode;
  history: ConversationMessage[];
  allowFallback: boolean;
}

export const MAX_CONTEXT_CHARACTERS = 8000;
export const MAX_HISTORY_MESSAGES = 12;

const SYSTEM_PROMPT =
  "You are Arqivo AI, a helpful and accurate assistant. " +
  "Use the conversation history when relevant. " +
  "Acknowledge uncertainty and do not invent facts or sources.";

export const SUMMARY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: {
      type: "string",
    },
    keyPoints: {
      type: "array",
      items: {
        type: "string",
      },
    },
  },
  required: ["summary", "keyPoints"],
};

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

export function validateAdvancedInput(
  body: unknown
): AdvancedInput {
  const base = validateChatInput(body);
  const input = asRecord(body);

  const mode = input.mode ?? "stream";

  if (
    mode !== "stream" &&
    mode !== "text" &&
    mode !== "structured"
  ) {
    throw badRequest("Unsupported generation mode.");
  }

  if (
    mode === "structured" &&
    base.model !== "auto" &&
    base.model !== "llama"
  ) {
    throw badRequest(
      "Structured generation requires Llama or Auto."
    );
  }

  const allowFallback =
    input.allowFallback ?? false;

  if (typeof allowFallback !== "boolean") {
    throw badRequest(
      "allowFallback must be a boolean."
    );
  }

  const rawHistory = input.history ?? [];

  if (
    !Array.isArray(rawHistory) ||
    rawHistory.length > MAX_HISTORY_MESSAGES ||
    rawHistory.length % 2 !== 0
  ) {
    throw badRequest(
      "History must contain at most 12 messages in complete conversation turns."
    );
  }

  const history: ConversationMessage[] =
    rawHistory.map((value, index) => {
      const item = asRecord(value);

      const expectedRole =
        index % 2 === 0 ? "user" : "assistant";

      if (item.role !== expectedRole) {
        throw badRequest(
          "History must alternate between user and assistant messages."
        );
      }

      if (
        typeof item.content !== "string" ||
        !item.content.trim() ||
        item.content.length > 12000
      ) {
        throw badRequest(
          "Invalid conversation message."
        );
      }

      return {
        role: expectedRole,
        content: item.content.trim(),
      };
    });

  return {
    ...base,
    mode,
    history,
    allowFallback,
  };
}

export function trimHistory(
  history: ConversationMessage[],
  prompt: string
): ConversationMessage[] {
  let remaining =
    MAX_CONTEXT_CHARACTERS - prompt.length;

  const selected: ConversationMessage[] = [];

  // Keep the newest complete conversation turns.
  for (let i = history.length - 2; i >= 0; i -= 2) {
    const user = history[i];
    const assistant = history[i + 1];

    const size =
      user.content.length +
      assistant.content.length;

    if (size > remaining) {
      break;
    }

    selected.unshift(user, assistant);
    remaining -= size;
  }

  return selected;
}

export function getProviderErrorCode(
  error: unknown
): number | null {
  const record = asRecord(error);

  const code = record.code;

  if (
    typeof code === "number" &&
    Number.isInteger(code)
  ) {
    return code;
  }

  if (
    typeof code === "string" &&
    /^\d{4}$/.test(code)
  ) {
    return Number(code);
  }

  const message =
    typeof record.message === "string"
      ? record.message
      : typeof error === "string"
        ? error
        : "";

  const match = message.match(
    /^(?:[A-Za-z][A-Za-z0-9_]*:\s*)?(\d{4}):/
  );

  return match ? Number(match[1]) : null;
}

export function mapProviderError(
  error: unknown
): ApiError {

  if (error instanceof ApiError) {
    return error;
  }
  const code = getProviderErrorCode(error);

  if (code === 3036) {
    return new ApiError(
      429,
      "DAILY_QUOTA_EXHAUSTED",
      "The daily free AI allocation has been exhausted."
    );
  }

  if (code === 3040) {
    return new ApiError(
      503,
      "MODEL_BUSY",
      "The selected model is temporarily busy."
    );
  }

  if (code === 5035) {
    return new ApiError(
      403,
      "MODEL_REQUIRES_PAID_PLAN",
      "This model is unavailable on the current free plan."
    );
  }

  if (code === 5028 || code === 3042) {
    return new ApiError(
      503,
      "MODEL_UNAVAILABLE",
      "The selected model is no longer available."
    );
  }

  if (code === 3007 || code === 3008) {
    return new ApiError(
      504,
      "INFERENCE_TIMEOUT",
      "The inference request timed out or was aborted."
    );
  }

  return new ApiError(
    503,
    "PROVIDER_ERROR",
    "The AI provider could not complete the request."
  );
}

function createPayload(
  input: AdvancedInput,
  model: ModelDefinition,
  history: ConversationMessage[]
): Record<string, unknown> {
  const system =
    input.mode === "structured"
      ? SYSTEM_PROMPT +
        " Produce a concise JSON summary containing summary and keyPoints."
      : SYSTEM_PROMPT;

  const payload: Record<string, unknown> = {
    messages: [
      {
        role: "system",
        content: system,
      },
      ...history,
      {
        role: "user",
        content: input.prompt,
      },
    ],

    temperature: input.temperature,
    stream: input.mode === "stream",
  };

  if (model.responseFormat === "openai") {
    payload.max_completion_tokens = input.maxTokens;
  } else {
    payload.max_tokens = input.maxTokens;
  }

  if (input.mode === "structured") {
    payload.response_format = {
      type: "json_schema",
      json_schema: SUMMARY_SCHEMA,
    };
  }

  return payload;
}

export function validateSummary(
  raw: unknown
): {
  summary: string;
  keyPoints: string[];
} {
  let value = raw;

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      throw new ApiError(
        502,
        "INVALID_STRUCTURED_OUTPUT",
        "The model returned invalid JSON."
      );
    }
  }

  const record = asRecord(value);

  if (
    typeof record.summary !== "string" ||
    !record.summary.trim() ||
    !Array.isArray(record.keyPoints) ||
    !record.keyPoints.every(
      (item: unknown) =>
        typeof item === "string" &&
        item.trim().length > 0
    ) ||
    Object.keys(record).some(
      (key) =>
        key !== "summary" &&
        key !== "keyPoints"
    )
  ) {
    throw new ApiError(
      502,
      "INVALID_STRUCTURED_OUTPUT",
      "The model response did not match the expected schema."
    );
  }

  return {
    summary: record.summary,
    keyPoints: record.keyPoints as string[],
  };
}

export async function runAdvancedInference(
  input: AdvancedInput,
  ai: AiBinding,
  requestId: string
): Promise<Response> {
  const history = trimHistory(
    input.history,
    input.prompt
  );

  const decision =
    input.mode === "structured"
      ? {
          model: getModel("llama"),
          reason: "Selected Llama for native JSON mode.",
        }
      : routeModel(input);

  let model = decision.model;
  let routingReason = decision.reason;
  let fallbackUsed = false;

  const started = Date.now();

  let raw: unknown;

  try {
    raw = await ai.run(
      model.id,
      createPayload(input, model, history)
    );

  } catch (error) {
    const eligible =
      input.allowFallback &&
      input.model === "auto" &&
      input.mode !== "structured" &&
      getProviderErrorCode(error) === 3040;

    if (!eligible) {
      throw mapProviderError(error);
    }

    const original = model.name;

    model = getModel(
      model.key === "gemma" ? "llama" : "gemma"
    );

    fallbackUsed = true;

    routingReason =
      `${original} was busy. Selected ${model.name} as a fallback.`;

    try {
      raw = await ai.run(
        model.id,
        createPayload(input, model, history)
      );
    } catch (fallbackError) {
      throw mapProviderError(fallbackError);
    }
  }

  const headers = new Headers({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Arqivo-Request-Id": requestId,
    "X-Arqivo-Model": model.name,
    "X-Arqivo-Model-Id": model.id,
    "X-Arqivo-Routing": routingReason,
    "X-Arqivo-Fallback": String(fallbackUsed),
    "X-Arqivo-Context-Messages":
      String(history.length),
  });

  console.log(JSON.stringify({
    event: "advanced_inference_started",
    requestId,
    model: model.key,
    mode: input.mode,
    fallbackUsed,
    contextMessages: history.length,
  }));

  if (input.mode === "stream") {
    if (!(raw instanceof ReadableStream)) {
      throw new ApiError(
        502,
        "INVALID_STREAM",
        "The provider did not return a readable stream."
      );
    }

    headers.set(
      "Content-Type",
      "text/event-stream; charset=utf-8"
    );

    return new Response(raw, {
      status: 200,
      headers,
    });
  }

  if (input.mode === "structured") {
    const record = asRecord(raw);

    const candidate =
      record.response ??
      normalizeResponse(raw).text;

    const structured = validateSummary(candidate);

    return Response.json(
      {
        success: true,
        structured,
        model: model.name,
        latencyMs: Date.now() - started,
        requestId,
      },
      { headers }
    );
  }

  const result = normalizeResponse(raw);

  return Response.json(
    {
      success: true,
      response: result.text,
      usage: result.usage,
      model: model.name,
      latencyMs: Date.now() - started,
      requestId,
    },
    { headers }
  );
}
