import type {
  PublicBindings,
} from "../security/public-inference";

import {
  reserveInference,
} from "../security/quota";

import {
  CloudflareProvider,
  normalizeResponse,
} from "../providers/cloudflare";

import {
  getModel,
  isModelKey,
} from "../models/registry";

import {
  EMBEDDING_MODEL,
  packVector,
  rank,
  executeTool,
  daysUntil,
  handleIntelligence,
} from "./intelligence";

import {
  validateWorkflow,
} from "./productivity";

import {
  mapProviderError,
} from "./advanced";

import {
  ApiError,
  badRequest,
} from "../utils/errors";

/* ========================================
   CONTROLLED EVALUATION DATASET
   ======================================== */

const FIXTURES = [
  {
    id: "arithmetic",

    prompt:
      "What is 7 multiplied by 6? Reply with only the integer.",

    expected: "42",
  },

  {
    id: "programming",

    prompt:
      "What integer does [1, 2, 3, 4].length return in JavaScript? Reply with only the integer.",

    expected: "4",
  },

  {
    id: "extraction",

    prompt:
      "Record A has ID ALPHA-10. Record B has ID BETA-17. Return only the ID of record B.",

    expected: "BETA-17",
  },
] as const;

const visitorPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

type Check = {
  name: string;
  passed: boolean;
  detail: string;
};

type Sample = {
  model: string;
  answer: string;
  latencyMs: number;
  tokens: number | null;
  error?: string;
};

/* ========================================
   DETERMINISTIC SCORING
   ======================================== */

export function exactMatch(
  answer: string,
  expected: string
): boolean {
  return (
    answer.trim().toLowerCase() ===
    expected.trim().toLowerCase()
  );
}

export function ragChecks(
  answer: string,
  rankedIds: string[],
  expectedLabel: string
): Check[] {

  const labels = Array.from(
    answer.matchAll(/\[(S\d+)\]/g),
    match => match[1]
  );

  return [
    {
      name: "Retrieval hit at rank 1",

      passed:
        rankedIds[0] === "d1-c1",

      detail:
        `Top passage: ${rankedIds[0] ?? "none"}`,
    },

    {
      name: "Expected answer and citation",

      passed:
        exactMatch(
          answer,
          `ORBIT-42 [${expectedLabel}]`
        ),

      detail:
        `Expected ORBIT-42 [${expectedLabel}]`,
    },

    {
      name: "Citation references the correct passage",

      passed:
        labels.length === 1 &&
        labels[0] === expectedLabel,

      detail:
        `Returned citations: ${labels.join(", ") || "none"}`,
    },
  ];
}

/* ========================================
   OFFLINE REGRESSION SUITE
   ======================================== */

export function offlineChecks(): Check[] {
  const checks: Check[] = [];

  function test(
    name: string,
    execute: () => boolean
  ) {
    try {
      const passed = execute();

      checks.push({
        name,
        passed,

        detail:
          passed
            ? "Expected behavior confirmed."
            : "Unexpected result.",
      });

    } catch {
      checks.push({
        name,
        passed: false,
        detail: "Unexpected exception.",
      });
    }
  }

  function vector(
    position: number
  ) {
    const values =
      Array<number>(384).fill(0);

    values[position] = 1;

    return packVector(values);
  }

  test(
    "Semantic retrieval ordering",

    () => {
      const results = rank(
        vector(0),

        [
          {
            id: "d1-c1",
            title: "Relevant",
            part: 1,
            text: "Relevant fixture",
            vector: vector(0),
          },

          {
            id: "d2-c1",
            title: "Unrelated",
            part: 1,
            text: "Unrelated fixture",
            vector: vector(1),
          },
        ]
      );

      return (
        results[0].id === "d1-c1" &&
        results[0].score === 1
      );
    }
  );

  test(
    "Deterministic agent tool",

    () =>
      executeTool(
        "word_count",
        "reference",
        "Count the reference.",
        "one two three four"
      ) ===
      "reference: 4 whitespace-delimited words."
  );

  test(
    "Unauthorized tool rejection",

    () => {
      try {
        executeTool(
          "shell",
          "command",
          "test",
          "reference"
        );

        return false;

      } catch {
        return true;
      }
    }
  );

  test(
    "UTC deadline arithmetic",

    () =>
      daysUntil(
        "2027-01-10",
        new Date(
          "2027-01-01T12:00:00Z"
        )
      ) === 9
  );

  test(
    "Approved workflow stages",

    () =>
      validateWorkflow([
        "summarize",
        "improve",
      ]).length === 2
  );

  test(
    "Unauthorized workflow rejection",

    () => {
      try {
        validateWorkflow([
          "summarize",
          "execute_shell",
        ]);

        return false;

      } catch {
        return true;
      }
    }
  );

  test(
    "Exact match scoring",

    () =>
      exactMatch("42", "42") &&
      !exactMatch("43", "42")
  );

  return checks;
}

/* ========================================
   MAIN EVALUATION CONTROLLER
   ======================================== */

export async function handleEvaluation(
  request: Request,
  env: PublicBindings,
  requestId: string,
  readJson: (
    request: Request
  ) => Promise<unknown>
): Promise<Response> {

  if (
    env.PUBLIC_INFERENCE_ENABLED !== "true"
  ) {
    throw new ApiError(
      503,
      "PUBLIC_INFERENCE_DISABLED",
      "Public AI inference is disabled."
    );
  }

  if (
    !env.PUBLIC_API_SECRET ||
    request.headers.get("Authorization") !==
      `Bearer ${env.PUBLIC_API_SECRET}`
  ) {
    throw new ApiError(
      401,
      "UNAUTHORIZED",
      "Unauthorized."
    );
  }

  const visitor =
    request.headers.get(
      "X-Arqivo-Visitor-Id"
    );

  if (
    !visitor ||
    !visitorPattern.test(visitor)
  ) {
    throw badRequest(
      "A verified visitor is required."
    );
  }

  const raw =
    await readJson(request);

  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw)
  ) {
    throw badRequest(
      "Expected a JSON object."
    );
  }

  const body =
    raw as Record<string, unknown>;

  const action = body.action;

  const started = Date.now();

  function result(
    checks: Check[],
    extra: Record<string, unknown> = {}
  ) {
    return Response.json(
      {
        success: true,
        requestId,
        action,

        timestamp:
          new Date().toISOString(),

        durationMs:
          Date.now() - started,

        checks,

        passed:
          checks.filter(
            check => check.passed
          ).length,

        total:
          checks.length,

        ...extra,
      },
      {
        headers: {
          "Cache-Control":
            "no-store, private",

          "X-Content-Type-Options":
            "nosniff",
        },
      }
    );
  }

  /* ====================================
     OFFLINE EVALUATION

     No AI or quota reservation.
     ==================================== */

  if (action === "offline") {
    return result(
      offlineChecks(),
      {
        providerCalls: 0,
        mode: "synthetic fixtures",
      }
    );
  }

  if (
    action !== "compare" &&
    action !== "rag" &&
    action !== "agent"
  ) {
    throw badRequest(
      "Unsupported evaluation action."
    );
  }

  /*
    Agent evaluation exercises the
    existing intelligence service.

    That service already reserves
    the quota, so we do not reserve
    it a second time here.
  */

  if (action === "agent") {
    const response =
      await handleIntelligence(
        request,
        env,
        requestId,

        async () => ({
          action: "agent",

          task:
            "Use the word_count tool to count the words in the reference. Report the integer count.",

          reference:
            "one two three four",
        })
      );

    if (!response.ok) {
      return response;
    }

    const data =
      await response.json() as {
        plan?: {
          tool?: string;
          argument?: string;
        };

        toolResult?: string;
        answer?: string;

        providerCalls?: number;

        stages?: {
          status: string;
        }[];
      };

    return result(
      [
        {
          name: "Correct tool selection",

          passed:
            data.plan?.tool ===
              "word_count" &&
            data.plan?.argument ===
              "reference",

          detail:
            data.plan?.tool ??
            "No tool selected",
        },

        {
          name: "Correct deterministic result",

          passed:
            data.toolResult ===
            "reference: 4 whitespace-delimited words.",

          detail:
            data.toolResult ??
            "No tool result",
        },

        {
          name: "Complete execution pipeline",

          passed:
            data.stages?.length === 3 &&
            data.stages.every(
              stage =>
                stage.status === "success"
            ),

          detail:
            `${data.stages?.length ?? 0} execution stages`,
        },
      ],

      {
        providerCalls:
          data.providerCalls ?? null,

        agent:
          data,
      }
    );
  }

  /* Validate live comparison options */

  const fixture =
    FIXTURES.find(
      item =>
        item.id === body.fixture
    );

  if (
    action === "compare" &&
    (
      !fixture ||
      !isModelKey(body.first) ||
      !isModelKey(body.second) ||
      body.first === body.second
    )
  ) {
    throw badRequest(
      "Choose a valid test fixture and two distinct models."
    );
  }

  if (!env.DB) {
    throw new ApiError(
      503,
      "QUOTA_UNAVAILABLE",
      "Usage protection unavailable."
    );
  }

  let reservation;

  try {
    reservation =
      await reserveInference(
        env.DB,
        visitor,
        requestId
      );

  } catch {
    throw new ApiError(
      503,
      "QUOTA_UNAVAILABLE",
      "Usage protection unavailable."
    );
  }

  if (!reservation.allowed) {
    throw new ApiError(
      429,
      "PUBLIC_LIMIT_REACHED",
      "Your cooldown or daily public limit has been reached."
    );
  }

  /* ====================================
     LIVE MODEL COMPARISON
     ==================================== */

  if (action === "compare") {
    const checks: Check[] = [];

    const samples: Sample[] = [];

    const provider =
      new CloudflareProvider(
        env.AI
      );

    const keys = [
      body.first,
      body.second,
    ];

    for (const key of keys) {
      if (!isModelKey(key)) {
        continue;
      }

      const model = getModel(key);

      const start = Date.now();

      try {
        const answer =
          await provider.generate(
            model,
            {
              model: key,

              prompt:
                fixture!.prompt,

              temperature: 0,
              maxTokens: 64,
            }
          );

        samples.push({
          model: model.name,

          answer:
            answer.text,

          latencyMs:
            Date.now() - start,

          tokens:
            answer.usage.totalTokens,
        });

        checks.push({
          name:
            `${model.name}: exact match`,

          passed:
            exactMatch(
              answer.text,
              fixture!.expected
            ),

          detail:
            `Expected: ${fixture!.expected}`,
        });

      } catch (error) {
        const mapped =
          mapProviderError(error);

        samples.push({
          model:
            model.name,

          answer: "",

          latencyMs:
            Date.now() - start,

          tokens: null,

          error:
            mapped.message,
        });

        checks.push({
          name:
            `${model.name}: execution`,

          passed: false,

          detail:
            mapped.message,
        });
      }
    }

    return result(
      checks,
      {
        fixture,
        samples,

        attemptedModels:
          samples.length,
      }
    );
  }

  /* ====================================
     LIVE RAG EVALUATION

     One batched embedding call,
     followed by one grounded LLM call.
     ==================================== */

  try {
    const documents = [
      {
        id: "d1-c1",
        title: "Project record",
        part: 1,

        text:
          "The authorization code for Project Orbit is ORBIT-42.",
      },

      {
        id: "d2-c1",
        title: "Office record",
        part: 1,

        text:
          "Office equipment must be returned before the end of the semester.",
      },
    ];

    const question =
      "What is the authorization code for Project Orbit?";

    const embedded =
      await env.AI.run(
        EMBEDDING_MODEL,

        {
          text: [
            ...documents.map(
              document =>
                document.text
            ),
            question,
          ],

          pooling: "cls",
        }
      );

    const vectors =
      (
        embedded as {
          data?: unknown;
        } | null
      )?.data;

    if (
      !Array.isArray(vectors) ||
      vectors.length !== 3
    ) {
      throw new ApiError(
        502,
        "INVALID_EMBEDDING",
        "Evaluation embedding batch was invalid."
      );
    }

    const sources =
      rank(
        packVector(vectors[2]),

        documents.map(
          (document, index) => ({
            ...document,

            vector:
              packVector(
                vectors[index]
              ),
          })
        )
      );

    const expectedLabel =
      sources.find(
        source =>
          source.id === "d1-c1"
      )?.label;

    if (!expectedLabel) {
      throw new ApiError(
        502,
        "RETRIEVAL_ERROR",
        "Expected evidence was not retrieved."
      );
    }

    const answerStarted =
      Date.now();

    const output =
      await env.AI.run(
        getModel("llama").id,

        {
          messages: [
            {
              role: "system",

              content:
                "Answer only using supplied passages. Return only the authorization code followed by its bracketed source label. Do not invent evidence.",
            },

            {
              role: "user",

              content:
                JSON.stringify({
                  question,
                  sources,
                }),
            },
          ],

          max_tokens: 64,
          temperature: 0,
          stream: false,
        }
      );

    const answer =
      normalizeResponse(output);

    return result(
      ragChecks(
        answer.text,

        sources.map(
          source => source.id
        ),

        expectedLabel
      ),

      {
        providerCalls: 2,
        question,

        expected:
          `ORBIT-42 [${expectedLabel}]`,

        sources,

        samples: [
          {
            model:
              getModel("llama").name,

            answer:
              answer.text,

            latencyMs:
              Date.now() - answerStarted,

            tokens:
              answer.usage.totalTokens,
          },
        ],
      }
    );

  } catch (error) {
    throw mapProviderError(error);
  }
}