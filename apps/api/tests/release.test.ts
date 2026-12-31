import {
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  BUDGET,
  policy,
  estimateNeurons,
  governedAI,
} from "../src/security/governance";

import {
  exactMatch,
  ragChecks,
  offlineChecks,
} from "../src/services/evaluation";

import {
  handleGovernedRequest,
} from "../src/index";

const LLAMA =
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const GEMMA =
  "@cf/google/gemma-4-26b-a4b-it";

const visitor =
  "550e8400-e29b-41d4-a716-446655440000";

const payload = {
  messages: [
    {
      role: "user",
      content: "Example test input",
    },
  ],

  max_tokens: 128,
};

function configuration() {
  return {
    INFERENCE_ENABLED:
      "true",

    APPROVED_MODELS:
      `${LLAMA},${GEMMA}`,

    REVIEW_EXPIRES_UTC:
      new Date(
        Date.now() +
        7 * 86400000
      )
        .toISOString()
        .slice(0, 10),
  };
}

function setup(changes = 1) {
  const run = vi
    .fn<
      (
        model: string,
        input: Record<string, unknown>
      ) => Promise<unknown>
    >()
    .mockResolvedValue({
      response: "42",
    });

  const dbRun = vi
    .fn()
    .mockResolvedValue({
      success: true,

      meta: {
        changes,
      },
    });

  const bind = vi
    .fn<
      (...args: unknown[]) => unknown
    >()
    .mockReturnValue({
      run: dbRun,
    });

  const prepare = vi
    .fn<
      (sql: string) => unknown
    >()
    .mockReturnValue({
      bind,
    });

  const env = {
    AI: { run },

    DB: {
      prepare,
    } as unknown as D1Database,

    PUBLIC_API_SECRET:
      "public-secret",

    API_SHARED_SECRET:
      "private-secret",

    PUBLIC_INFERENCE_ENABLED:
      "true",

    ...configuration(),
  };

  return {
    env,
    run,
    dbRun,
    bind,
    prepare,
  };
}

function request(
  path: string,
  body: unknown
) {
  return new Request(
    `https://example.test${path}`,

    {
      method: "POST",

      headers: {
        "Content-Type":
          "application/json",

        Authorization:
          "Bearer public-secret",

        "X-Arqivo-Visitor-Id":
          visitor,
      },

      body:
        JSON.stringify(body),
    }
  );
}

describe(
  "Provider governance",
  () => {
    it(
      "fails closed when configuration is missing",
      () => {
        expect(
          policy({}).enabled
        ).toBe(false);
      }
    );

    it(
      "rejects expired or invalid provider review dates",
      () => {
        const now =
          Date.parse(
            "2027-01-10T00:00:00Z"
          );

        const config = {
          INFERENCE_ENABLED:
            "true",

          APPROVED_MODELS:
            LLAMA,
        };

        for (
          const expires of [
            "2027-01-09",
            "2027-02-30",
            "2028-01-01",
          ]
        ) {
          expect(
            policy(
              {
                ...config,

                REVIEW_EXPIRES_UTC:
                  expires,
              },
              now
            ).enabled
          ).toBe(false);
        }

        expect(
          policy(
            {
              ...config,

              REVIEW_EXPIRES_UTC:
                "2027-01-20",
            },
            now
          ).enabled
        ).toBe(true);
      }
    );

    it(
      "ignores unknown models in the approval list",
      () => {
        const config =
          configuration();

        expect(
          policy({
            ...config,

            APPROVED_MODELS:
              `${LLAMA},*,unknown`,
          }).approved
        ).toEqual([LLAMA]);
      }
    );

    it(
      "estimates compute and rejects unbounded output",
      () => {
        expect(
          estimateNeurons(
            LLAMA,
            payload
          )
        ).toBeGreaterThan(0);

        expect(() =>
          estimateNeurons(
            LLAMA,

            {
              ...payload,
              max_tokens: 10000,
            }
          )
        ).toThrow();

        expect(() =>
          estimateNeurons(
            "unknown-model",
            payload
          )
        ).toThrow();
      }
    );

    it(
      "never reaches inference when the master switch is off",
      async () => {
        const {
          env,
          run,
          dbRun,
        } = setup();

        const ai = governedAI(
          env.AI,
          env.DB,

          {
            ...env,

            INFERENCE_ENABLED:
              "false",
          }
        );

        await expect(
          ai.run(
            LLAMA,
            payload
          )
        ).rejects.toMatchObject({
          code:
            "GOVERNANCE_DISABLED",
        });

        expect(
          run
        ).not.toHaveBeenCalled();

        expect(
          dbRun
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "blocks unapproved models",
      async () => {
        const {
          env,
          run,
        } = setup();

        const ai = governedAI(
          env.AI,
          env.DB,

          {
            ...env,

            APPROVED_MODELS:
              GEMMA,
          }
        );

        await expect(
          ai.run(
            LLAMA,
            payload
          )
        ).rejects.toMatchObject({
          code:
            "MODEL_NOT_APPROVED",
        });

        expect(
          run
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "blocks calls when the database is unavailable",
      async () => {
        const {
          env,
          run,
        } = setup();

        const ai = governedAI(
          env.AI,
          undefined,
          env
        );

        await expect(
          ai.run(
            LLAMA,
            payload
          )
        ).rejects.toMatchObject({
          code:
            "GOVERNANCE_UNAVAILABLE",
        });

        expect(
          run
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "rejects denied compute reservations",
      async () => {
        const {
          env,
          run,
        } = setup(0);

        const ai = governedAI(
          env.AI,
          env.DB,
          env
        );

        await expect(
          ai.run(
            LLAMA,
            payload
          )
        ).rejects.toMatchObject({
          code:
            "COMPUTE_LIMIT",
        });

        expect(
          run
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "enforces at most two provider attempts per request",
      async () => {
        const {
          env,
          run,
          bind,
        } = setup();

        const ai = governedAI(
          env.AI,
          env.DB,
          env
        );

        await ai.run(
          LLAMA,
          payload
        );

        await ai.run(
          LLAMA,
          payload
        );

        await expect(
          ai.run(
            LLAMA,
            payload
          )
        ).rejects.toMatchObject({
          code:
            "WORKFLOW_LIMIT",
        });

        expect(
          run
        ).toHaveBeenCalledTimes(2);

        expect(
          bind
        ).toHaveBeenCalledWith(
          expect.any(String),
          expect.any(String),
          LLAMA,
          expect.any(Number),
          BUDGET.calls,
          BUDGET.estimatedNeurons
        );
      }
    );

    it(
      "records a suspension for a paid-plan-only model",
      async () => {
        const {
          env,
          run,
          bind,
          prepare,
        } = setup();

        run.mockRejectedValueOnce({
          code: 5035,
        });

        const ai = governedAI(
          env.AI,
          env.DB,
          env
        );

        await expect(
          ai.run(
            LLAMA,
            payload
          )
        ).rejects.toMatchObject({
          code: 5035,
        });

        expect(
          prepare
        ).toHaveBeenCalledWith(
          expect.stringContaining(
            "INTO provider_stops"
          )
        );

        expect(
          bind
        ).toHaveBeenCalledWith(
          expect.any(String),
          LLAMA,
          5035
        );
      }
    );

    it(
      "blocks the legacy private inference endpoint",
      async () => {
        const {
          env,
          run,
        } = setup();

        const response =
          await handleGovernedRequest(
            request(
              "/api/v1/advanced",

              {
                prompt: "Hello",
              }
            ),
            env
          );

        expect(
          response.status
        ).toBe(403);

        expect(
          run
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "applies the master switch to the public chat endpoint",
      async () => {
        const {
          env,
          run,
        } = setup();

        const response =
          await handleGovernedRequest(
            request(
              "/api/v1/public/chat",

              {
                prompt: "Hello",
              }
            ),

            {
              ...env,

              INFERENCE_ENABLED:
                "false",
            }
          );

        expect(
          response.status
        ).toBe(503);

        expect(
          run
        ).not.toHaveBeenCalled();
      }
    );
  }
);

describe(
  "Evaluation Lab",
  () => {
    it(
      "uses deterministic exact-match scoring",
      () => {
        expect(
          exactMatch(" 42 ", "42")
        ).toBe(true);

        expect(
          exactMatch("43", "42")
        ).toBe(false);
      }
    );

    it(
      "distinguishes retrieval and citation failures",
      () => {
        const passing = ragChecks(
          "ORBIT-42 [S1]",
          ["d1-c1", "d2-c1"],
          "S1"
        );

        expect(
          passing.every(
            check => check.passed
          )
        ).toBe(true);

        const failing = ragChecks(
          "ORBIT-42 [S9]",
          ["d2-c1", "d1-c1"],
          "S2"
        );

        expect(
          failing.every(
            check => !check.passed
          )
        ).toBe(true);
      }
    );

    it(
      "executes the deterministic offline fixture suite",
      () => {
        const checks =
          offlineChecks();

        expect(
          checks
        ).toHaveLength(7);

        expect(
          checks.every(
            check => check.passed
          )
        ).toBe(true);
      }
    );

    it(
      "runs offline evaluation without using inference",
      async () => {
        const {
          env,
          run,
          dbRun,
        } = setup();

        const response =
          await handleGovernedRequest(
            request(
              "/api/v1/workspace/evaluation",

              {
                action: "offline",
              }
            ),

            {
              ...env,

              INFERENCE_ENABLED:
                "false",
            }
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          await response.json()
        ).toMatchObject({
          success: true,
          passed: 7,
          total: 7,
          providerCalls: 0,
        });

        expect(
          run
        ).not.toHaveBeenCalled();

        expect(
          dbRun
        ).not.toHaveBeenCalled();
      }
    );

    it(
      "compares two models through the governed binding",
      async () => {
        const {
          env,
          run,
        } = setup();

        const response =
          await handleGovernedRequest(
            request(
              "/api/v1/workspace/evaluation",

              {
                action:
                  "compare",

                fixture:
                  "arithmetic",

                first:
                  "gemma",

                second:
                  "llama",
              }
            ),

            env
          );

        expect(
          response.status
        ).toBe(200);

        expect(
          await response.json()
        ).toMatchObject({
          success: true,
          passed: 2,
          total: 2,
          attemptedModels: 2,
        });

        expect(
          run
        ).toHaveBeenCalledTimes(2);

        expect(
          run.mock.calls[0][0]
        ).toBe(GEMMA);

        expect(
          run.mock.calls[1][0]
        ).toBe(LLAMA);
      }
    );
  }
);