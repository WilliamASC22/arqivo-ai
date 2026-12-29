
import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import { handleRequest } from "../src/index";

import {
  readLimitedJson,
} from "../../web/lib/request-body.server";

const PUBLIC_SECRET = "test-public-secret";
const PRIVATE_SECRET = "test-private-secret";

const VISITOR_ID =
  "550e8400-e29b-41d4-a716-446655440000";

function createEnvironment(
  changes = 1
) {
  const run = vi.fn().mockResolvedValue({
    response: "Test AI response",
  });

  const databaseRun =
    vi.fn().mockResolvedValue({
      success: true,
      meta: {
        changes,
      },
    });

  const bind = vi.fn().mockReturnValue({
    run: databaseRun,
  });

  const prepare =
    vi.fn().mockReturnValue({
      bind,
    });

  const db = {
    prepare,
  } as unknown as D1Database;

  const env = {
    AI: { run },
    DB: db,

    API_SHARED_SECRET:
      PRIVATE_SECRET,

    PUBLIC_API_SECRET:
      PUBLIC_SECRET,

    PUBLIC_INFERENCE_ENABLED:
      "true",
  };

  return {
    env,
    run,
    databaseRun,
    bind,
    prepare,
  };
}

function makeRequest(
  body: unknown = {
    prompt: "Hello Arqivo",
  },

  secret = PUBLIC_SECRET,

  visitorId = VISITOR_ID,

  path = "/api/v1/public/chat"
) {
  return new Request(
    `https://example.com${path}`,
    {
      method: "POST",

      headers: {
        "Content-Type":
          "application/json",

        Authorization:
          `Bearer ${secret}`,

        "X-Arqivo-Visitor-Id":
          visitorId,
      },

      body: JSON.stringify(body),
    }
  );
}

describe("Public inference security", () => {
  it("blocks inference when the emergency switch is off", async () => {
    const {
      env,
      run,
      prepare,
    } = createEnvironment();

    env.PUBLIC_INFERENCE_ENABLED =
      "false";

    const response =
      await handleRequest(
        makeRequest(),
        env
      );

    expect(response.status).toBe(503);
    expect(run).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it("rejects incorrect credentials", async () => {
    const {
      env,
      run,
    } = createEnvironment();

    const response =
      await handleRequest(
        makeRequest(
          { prompt: "Hello" },
          "incorrect-secret"
        ),
        env
      );

    expect(response.status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects public credentials on private inference routes", async () => {
    const {
      env,
      run,
    } = createEnvironment();

    for (const path of [
      "/api/v1/chat",
      "/api/v1/advanced",
    ]) {
      const response =
        await handleRequest(
          makeRequest(
            { prompt: "Hello" },
            PUBLIC_SECRET,
            VISITOR_ID,
            path
          ),
          env
        );

      expect(response.status).toBe(401);
    }

    expect(run).not.toHaveBeenCalled();
  });

  it("rejects invalid visitor identifiers", async () => {
    const {
      env,
      run,
    } = createEnvironment();

    const response =
      await handleRequest(
        makeRequest(
          { prompt: "Hello" },
          PUBLIC_SECRET,
          "invalid-visitor"
        ),
        env
      );

    expect(response.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
  });

  it("rejects oversized prompts before reserving quota", async () => {
    const {
      env,
      run,
      prepare,
    } = createEnvironment();

    const response =
      await handleRequest(
        makeRequest({
          prompt: "a".repeat(2001),
        }),
        env
      );

    expect(response.status).toBe(400);
    expect(run).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });

  it("rejects requests when quota is exhausted", async () => {
    const {
      env,
      run,
    } = createEnvironment(0);

    const response =
      await handleRequest(
        makeRequest(),
        env
      );

    expect(response.status).toBe(429);
    expect(run).not.toHaveBeenCalled();
  });

  it("fails closed when the database is unavailable", async () => {
    const {
      env,
      run,
      databaseRun,
    } = createEnvironment();

    databaseRun.mockRejectedValue(
      new Error("Database unavailable")
    );

    const response =
      await handleRequest(
        makeRequest(),
        env
      );

    expect(response.status).toBe(503);
    expect(run).not.toHaveBeenCalled();
  });

  it("enforces server-controlled model parameters", async () => {
    const {
      env,
      run,
      databaseRun,
    } = createEnvironment();

    const response =
      await handleRequest(
        makeRequest({
          prompt: "Hello",
          model: "qwen",
          temperature: 10,
          maxTokens: 99999,
          allowFallback: true,
        }),
        env
      );

    expect(response.status).toBe(200);

    expect(run).toHaveBeenCalledWith(
      "@cf/meta/llama-3.3-70b-instruct-fp8-fast",

      expect.objectContaining({
        max_tokens: 512,
        temperature: 0.5,
        stream: false,
      })
    );

    expect(databaseRun)
      .toHaveBeenCalledTimes(1);

    expect(run)
      .toHaveBeenCalledTimes(1);

    expect(
      databaseRun.mock.invocationCallOrder[0]
    ).toBeLessThan(
      run.mock.invocationCallOrder[0]
    );
  });

  it("does not retry failed provider requests", async () => {
    const {
      env,
      run,
      databaseRun,
    } = createEnvironment();

    run.mockRejectedValue({
      code: 3040,
    });

    const response =
      await handleRequest(
        makeRequest(),
        env
      );

    expect(response.status).toBe(503);
    expect(databaseRun)
      .toHaveBeenCalledTimes(1);
    expect(run)
      .toHaveBeenCalledTimes(1);
  });
});

describe("Bounded JSON reader", () => {
  it("accepts valid bounded JSON", async () => {
    const request = makeRequest({
      prompt: "Hello",
    });

    expect(
      await readLimitedJson(request)
    ).toEqual({
      prompt: "Hello",
    });
  });

  it("rejects oversized request bodies", async () => {
    const request = makeRequest({
      prompt: "a".repeat(100),
    });

    await expect(
      readLimitedJson(request, 32)
    ).rejects.toMatchObject({
      status: 413,
    });
  });

  it("rejects malformed JSON", async () => {
    const request = new Request(
      "https://example.com",
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: "{invalid",
      }
    );

    await expect(
      readLimitedJson(request)
    ).rejects.toMatchObject({
      status: 400,
    });
  });
});
