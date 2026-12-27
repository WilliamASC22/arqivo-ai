
import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  validateChatInput,
  runInference,
} from "../src/services/inference";

import { routeModel } from "../src/services/router";

import {
  normalizeResponse,
  CloudflareProvider,
} from "../src/providers/cloudflare";

import { handleRequest } from "../src/index";
import { listModels } from "../src/models/registry";

describe("Model registry", () => {
  it("contains three approved models", () => {
    expect(listModels()).toHaveLength(3);
  });
});

describe("Request validation", () => {
  it("accepts a valid prompt", () => {
    const result = validateChatInput({
      prompt: "Hello Arqivo",
    });

    expect(result.model).toBe("auto");
    expect(result.maxTokens).toBe(512);
  });

  it("rejects empty prompts", () => {
    expect(() =>
      validateChatInput({ prompt: " " })
    ).toThrow();
  });

  it("rejects oversized prompts", () => {
    expect(() =>
      validateChatInput({
        prompt: "a".repeat(4001),
      })
    ).toThrow();
  });

  it("rejects unknown models", () => {
    expect(() =>
      validateChatInput({
        prompt: "Hello",
        model: "unknown-model",
      })
    ).toThrow();
  });

  it("rejects invalid temperature", () => {
    expect(() =>
      validateChatInput({
        prompt: "Hello",
        temperature: 10,
      })
    ).toThrow();
  });

  it("rejects excessive output tokens", () => {
    expect(() =>
      validateChatInput({
        prompt: "Hello",
        maxTokens: 5000,
      })
    ).toThrow();
  });
});

describe("Automatic model routing", () => {
  it("routes general questions to Gemma", () => {
    const input = validateChatInput({
      prompt: "Explain photosynthesis.",
    });

    expect(routeModel(input).model.key)
      .toBe("gemma");
  });

  it("routes programming tasks to Qwen", () => {
    const input = validateChatInput({
      prompt: "Debug this Python function.",
    });

    expect(routeModel(input).model.key)
      .toBe("qwen");
  });

  it("routes analytical tasks to Llama", () => {
    const input = validateChatInput({
      prompt: "Analyze the tradeoffs of cloud computing.",
    });

    expect(routeModel(input).model.key)
      .toBe("llama");
  });

  it("respects manual model selection", () => {
    const input = validateChatInput({
      prompt: "Debug this Python function.",
      model: "gemma",
    });

    expect(routeModel(input).model.key)
      .toBe("gemma");
  });
});

describe("Provider response normalization", () => {
  it("handles traditional Workers AI responses", () => {
    const result = normalizeResponse({
      response: "Hello from Llama",
    });

    expect(result.text).toBe("Hello from Llama");
    expect(result.usage.totalTokens).toBeNull();
  });

  it("handles OpenAI-compatible responses", () => {
    const result = normalizeResponse({
      choices: [
        {
          message: {
            content: "Hello from Gemma",
          },
        },
      ],
      usage: {
        prompt_tokens: 10,
        completion_tokens: 20,
        total_tokens: 30,
      },
    });

    expect(result.text).toBe("Hello from Gemma");
    expect(result.usage.totalTokens).toBe(30);
  });

  it("rejects empty model responses", () => {
    expect(() =>
      normalizeResponse({ response: "" })
    ).toThrow();
  });

  it("does not invent missing token counts", () => {
    const result = normalizeResponse({
      response: "Hello",
    });

    expect(result.usage.promptTokens).toBeNull();
    expect(result.usage.completionTokens).toBeNull();
    expect(result.usage.totalTokens).toBeNull();
  });
});

describe("Inference service", () => {
  it("returns a normalized inference result", async () => {
    const run = vi.fn().mockResolvedValue({
      response: "Test answer",
      usage: {
        prompt_tokens: 5,
        completion_tokens: 10,
        total_tokens: 15,
      },
    });

    const provider =
      new CloudflareProvider({ run });

    const input = validateChatInput({
      prompt: "Hello",
      model: "llama",
    });

    const result = await runInference(
      input,
      provider
    );

    expect(result.success).toBe(true);
    expect(result.response).toBe("Test answer");
    expect(result.modelKey).toBe("llama");
    expect(result.usage.totalTokens).toBe(15);
    expect(run).toHaveBeenCalledTimes(1);

    expect(run).toHaveBeenCalledWith(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
      expect.objectContaining({
        max_tokens: 512,
      })
    );
  });

  it("uses the compatible token parameter for Gemma", async () => {
    const run = vi.fn().mockResolvedValue({
      choices: [
        { message: { content: "Test answer" } },
      ],
    });

    const provider =
      new CloudflareProvider({ run });

    await runInference(
      validateChatInput({
        prompt: "Hello",
        model: "gemma",
      }),
      provider
    );

    expect(run).toHaveBeenCalledWith(
      "@cf/google/gemma-4-26b-a4b-it",
      expect.objectContaining({
        max_completion_tokens: 512,
      })
    );
  });
});

describe("API security", () => {
  it("rejects unauthenticated inference", async () => {
    const run = vi.fn();

    const request = new Request(
      "https://example.com/api/v1/chat",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: "Hello",
        }),
      }
    );

    const response = await handleRequest(
      request,
      {
        AI: { run },
        API_SHARED_SECRET: "test-secret",
      }
    );

    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("returns public model metadata without inference", async () => {
    const run = vi.fn();

    const response = await handleRequest(
      new Request(
        "https://example.com/api/v1/models"
      ),
      {
        AI: { run },
      }
    );

    expect(response.status).toBe(200);
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects authenticated requests with invalid input", async () => {
    const run = vi.fn();

    const response = await handleRequest(
      new Request(
        "https://example.com/api/v1/chat",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer test-secret",
          },
          body: JSON.stringify({
            prompt: "",
          }),
        }
      ),
      {
        AI: { run },
        API_SHARED_SECRET: "test-secret",
      }
    );

    expect(response.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });
});
