import type {
  AiBinding,
} from "../providers/cloudflare";

import {
  getProviderErrorCode,
} from "../services/advanced";

import {
  ApiError,
} from "../utils/errors";

export interface GovernanceConfig {
  INFERENCE_ENABLED?: string;
  APPROVED_MODELS?: string;
  REVIEW_EXPIRES_UTC?: string;
}

export const BUDGET = {
  calls: 20,
  estimatedNeurons: 8000,
} as const;

/*
  Published input/output Neuron rates
  per million tokens.

  Pricing snapshot: December 23, 2026.

  These are planning estimates,
  not provider billing measurements.
*/

const TEXT_RATES:
  Record<string, [number, number]> = {

  "@cf/google/gemma-4-26b-a4b-it":
    [9091, 27273],

  "@cf/meta/llama-3.3-70b-instruct-fp8-fast":
    [26668, 204805],

  "@cf/qwen/qwen2.5-coder-32b-instruct":
    [60000, 90909],

  "@cf/meta/llama-3.2-11b-vision-instruct":
    [4410, 61493],
};

/*
  Conservative fixed planning reserves
  for bounded media operations.

  These depend on the upload and
  generation limits from Upgrades 1–3.
*/

const MEDIA_RESERVES:
  Record<string, number> = {

  "@cf/black-forest-labs/flux-1-schnell":
    250,

  "@cf/black-forest-labs/flux-2-klein-4b":
    200,

  "@cf/black-forest-labs/flux-2-klein-9b":
    1600,

  "@cf/baai/bge-small-en-v1.5":
    100,

  "@cf/openai/whisper-large-v3-turbo":
    50,

  "@cf/deepgram/aura-2-en":
    1800,
};

export const KNOWN_MODELS = [
  ...Object.keys(TEXT_RATES),
  ...Object.keys(MEDIA_RESERVES),
];

/* ========================================
   PROVIDER APPROVAL POLICY
   ======================================== */

export function policy(
  config: GovernanceConfig,
  now = Date.now()
) {
  const expires =
    config.REVIEW_EXPIRES_UTC ?? "";

  const end =
    /^\d{4}-\d{2}-\d{2}$/.test(expires)
      ? Date.parse(
          `${expires}T00:00:00Z`
        )
      : NaN;

  const validReview =
    Number.isFinite(end) &&
    new Date(end)
      .toISOString()
      .slice(0, 10) === expires &&
    end > now &&
    end - now <= 31 * 86400000;

  const approved = new Set(
    (config.APPROVED_MODELS ?? "")
      .split(",")
      .map(s => s.trim())
      .filter(Boolean)
  );

  return {
    enabled:
      config.INFERENCE_ENABLED === "true" &&
      validReview,

    validReview,
    expires,

    approved:
      KNOWN_MODELS.filter(
        id => approved.has(id)
      ),
  };
}

/* ========================================
   ESTIMATED COMPUTE RESERVATION
   ======================================== */

export function estimateNeurons(
  model: string,
  input: Record<string, unknown>
): number {
  if (
    Object.hasOwn(
      MEDIA_RESERVES,
      model
    )
  ) {
    return MEDIA_RESERVES[model];
  }

  if (
    !Object.hasOwn(
      TEXT_RATES,
      model
    )
  ) {
    throw new ApiError(
      403,
      "MODEL_NOT_APPROVED",
      "Model is not approved."
    );
  }

  const [inRate, outRate] =
    TEXT_RATES[model];

  const output =
    input.max_completion_tokens ??
    input.max_tokens;

  if (
    typeof output !== "number" ||
    !Number.isInteger(output) ||
    output < 1 ||
    output > 512
  ) {
    throw new ApiError(
      400,
      "TOKEN_BUDGET",
      "Output token cap must be between 1 and 512."
    );
  }

  const inputUnits =
    new TextEncoder().encode(
      JSON.stringify(
        input.messages ??
        input.prompt ??
        ""
      )
    ).length + 1024;

  const imageReserve =
    model.includes("vision")
      ? 1000
      : 0;

  return Math.max(
    10,

    Math.ceil(
      (
        inputUnits * inRate +
        output * outRate
      ) / 1e6 * 1.25 +
      imageReserve
    )
  );
}

/* ========================================
   ATOMIC DAILY COMPUTE RESERVATION
   ======================================== */

export const RESERVE_PROVIDER_SQL = `
  INSERT INTO provider_calls (
    call_id,
    utc_day,
    model,
    estimated_neurons
  )

  SELECT ?1, ?2, ?3, ?4

  WHERE (
    SELECT COUNT(*)
    FROM provider_calls
    WHERE utc_day = ?2
  ) < ?5

  AND (
    SELECT COALESCE(
      SUM(estimated_neurons),
      0
    )
    FROM provider_calls
    WHERE utc_day = ?2
  ) + ?4 <= ?6

  AND NOT EXISTS (
    SELECT 1
    FROM provider_stops
    WHERE utc_day = ?2
      AND model IN (?3, '*')
  );
`;

/* ========================================
   GOVERNED AI BINDING
   ======================================== */

export function governedAI(
  raw: AiBinding,
  db: D1Database | undefined,
  config: GovernanceConfig
): AiBinding {

  let calls = 0;

  return {
    async run(model, input) {
      const now = Date.now();

      const state = policy(
        config,
        now
      );

      if (!state.enabled) {
        throw new ApiError(
          503,
          "GOVERNANCE_DISABLED",
          "Live AI is disabled or provider review has expired."
        );
      }

      if (
        !state.approved.includes(model)
      ) {
        throw new ApiError(
          403,
          "MODEL_NOT_APPROVED",
          "This model has not been approved."
        );
      }

      if (++calls > 2) {
        throw new ApiError(
          429,
          "WORKFLOW_LIMIT",
          "Maximum two provider attempts per request."
        );
      }

      if (!db) {
        throw new ApiError(
          503,
          "GOVERNANCE_UNAVAILABLE",
          "Compute protection is unavailable."
        );
      }

      const day =
        new Date(now)
          .toISOString()
          .slice(0, 10);

      const estimate =
        estimateNeurons(
          model,
          input
        );

      let allowed: boolean;

      try {
        const result = await db
          .prepare(
            RESERVE_PROVIDER_SQL
          )
          .bind(
            crypto.randomUUID(),
            day,
            model,
            estimate,
            BUDGET.calls,
            BUDGET.estimatedNeurons
          )
          .run();

        if (
          !result.success ||
          ![0, 1].includes(
            result.meta.changes
          )
        ) {
          throw new Error(
            "Reservation failed"
          );
        }

        allowed =
          result.meta.changes === 1;

      } catch {
        throw new ApiError(
          503,
          "GOVERNANCE_UNAVAILABLE",
          "Compute protection is unavailable."
        );
      }

      if (!allowed) {
        throw new ApiError(
          429,
          "COMPUTE_LIMIT",
          "Daily compute budget reached or model suspended."
        );
      }

      /*
        The actual provider call occurs
        only after all policy checks
        and the database reservation.
      */

      try {
        return await raw.run(
          model,
          input
        );

      } catch (error) {
        const code =
          getProviderErrorCode(error);

        /*
          3036: free allocation exhausted
          5035: paid plan required
          5028 / 3042: model unavailable
        */

        if (
          code !== null &&
          [3036, 5035, 5028, 3042]
            .includes(code)
        ) {
          try {
            const result = await db
              .prepare(`
                INSERT OR IGNORE
                INTO provider_stops (
                  utc_day,
                  model,
                  code
                )
                VALUES (?1, ?2, ?3)
              `)
              .bind(
                day,

                code === 3036
                  ? "*"
                  : model,

                code
              )
              .run();

            if (!result.success) {
              throw new Error(
                "Stop write failed"
              );
            }

          } catch {
            console.error(
              "Provider circuit breaker write failed"
            );
          }
        }

        throw error;
      }
    },
  };
}

/* ========================================
   GOVERNANCE DASHBOARD DATA
   ======================================== */

export async function governanceStatus(
  db: D1Database | undefined,
  config: GovernanceConfig
) {
  if (!db) {
    throw new ApiError(
      503,
      "GOVERNANCE_UNAVAILABLE",
      "Compute protection is unavailable."
    );
  }

  const day =
    new Date()
      .toISOString()
      .slice(0, 10);

  const state =
    policy(config);

  const usage = await db
    .prepare(`
      SELECT
        COUNT(*) AS calls,

        COALESCE(
          SUM(estimated_neurons),
          0
        ) AS estimatedNeurons

      FROM provider_calls

      WHERE utc_day = ?1
    `)
    .bind(day)
    .first<{
      calls: number;
      estimatedNeurons: number;
    }>();

  const stops = await db
    .prepare(`
      SELECT model, code
      FROM provider_stops
      WHERE utc_day = ?1
    `)
    .bind(day)
    .all<{
      model: string;
      code: number;
    }>();

  if (
    !usage ||
    !stops.success
  ) {
    throw new ApiError(
      503,
      "GOVERNANCE_UNAVAILABLE",
      "Compute status unavailable."
    );
  }

  return {
    success: true,
    day,
    ...state,
    budget: BUDGET,
    usage,
    stops: stops.results,
  };
}