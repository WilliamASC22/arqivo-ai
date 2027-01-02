import {
  type PublicBindings,
  PUBLIC_MAX_PROMPT_LENGTH,
} from "../security/public-inference";

import {
  PUBLIC_LIMITS,
  reserveInference,
} from "../security/quota";

import {
  ApiError,
  badRequest,
} from "../utils/errors";

import {
  validateAdvancedInput,
  runAdvancedInference,
  mapProviderError,
} from "./advanced";

import { routeModel } from "./router";

export const IMAGE_MODELS = [
  {
    key: "schnell",
    id: "@cf/black-forest-labs/flux-1-schnell",
    name: "FLUX.1 Schnell",
    developer: "Black Forest Labs",
    description:
      "Fast text-to-image generation; adjustable steps.",
    provider: "cloudflare",
  },
  {
    key: "klein4",
    id: "@cf/black-forest-labs/flux-2-klein-4b",
    name: "FLUX.2 Klein 4B",
    developer: "Black Forest Labs",
    description:
      "Four-step generation with adjustable dimensions.",
    provider: "cloudflare",
  },
  {
    key: "klein9",
    id: "@cf/black-forest-labs/flux-2-klein-9b",
    name: "FLUX.2 Klein 9B",
    developer: "Black Forest Labs",
    description:
      "Larger distilled model with adjustable dimensions.",
    provider: "cloudflare",
  },
] as const;

const VISITOR =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

const noCache = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
};

function requireAccess(
  request: Request,
  env: PublicBindings
) {
  if (env.PUBLIC_INFERENCE_ENABLED !== "true") {
    throw new ApiError(
      503,
      "PUBLIC_INFERENCE_DISABLED",
      "Public inference is disabled."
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
      "Unauthorized"
    );
  }

  if (!env.DB) {
    throw new ApiError(
      503,
      "QUOTA_UNAVAILABLE",
      "Usage protection is unavailable."
    );
  }

  return env.DB;
}

function record(
  body: unknown
): Record<string, unknown> {
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    throw badRequest("Expected a JSON object.");
  }

  return body as Record<string, unknown>;
}

function integer(
  value: unknown,
  min: number,
  max: number,
  name: string
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw badRequest(`Invalid ${name}.`);
  }

  return value;
}

export function validateImageInput(raw: unknown) {
  const body = record(raw);

  const model = IMAGE_MODELS.find(
    (m) => m.key === (body.model ?? "schnell")
  );

  if (!model) {
    throw badRequest("Unsupported image model.");
  }

  if (
    typeof body.prompt !== "string" ||
    !body.prompt.trim() ||
    body.prompt.length > PUBLIC_MAX_PROMPT_LENGTH
  ) {
    throw badRequest(
      "Enter an image prompt between 1 and 2000 characters."
    );
  }

  const seed =
    body.seed === undefined
      ? crypto.getRandomValues(
          new Uint32Array(1)
        )[0] % 2147483647
      : integer(
          body.seed,
          0,
          2147483647,
          "seed"
        );

  const steps =
    model.key === "schnell"
      ? integer(body.steps ?? 4, 1, 8, "steps")
      : 4;

  const width =
    model.key === "schnell"
      ? undefined
      : integer(body.width ?? 768, 512, 1024, "width");

  const height =
    model.key === "schnell"
      ? undefined
      : integer(body.height ?? 768, 512, 1024, "height");

  if (
    width !== undefined &&
    height !== undefined &&
    (width % 64 !== 0 || height % 64 !== 0)
  ) {
    throw badRequest(
      "Dimensions must be multiples of 64."
    );
  }

  return {
    model,
    prompt: body.prompt.trim(),
    seed,
    steps,
    width,
    height,
  };
}

export function validateWorkspaceChat(raw: unknown) {
  const body = record(raw);

  if (
    typeof body.prompt !== "string" ||
    !body.prompt.trim() ||
    body.prompt.length > PUBLIC_MAX_PROMPT_LENGTH
  ) {
    throw badRequest(
      "Enter a prompt between 1 and 2000 characters."
    );
  }

  return validateAdvancedInput({
    prompt: body.prompt,
    model: body.model ?? "auto",
    history: body.history ?? [],
    mode: body.stream === true ? "stream" : "text",
    temperature: 0.5,
    maxTokens: PUBLIC_LIMITS.maxOutputTokens,
    allowFallback: false,
  });
}

async function logOutcome(
  db: D1Database,
  id: string,
  day: string,
  kind: string,
  model: string,
  status: string,
  started: number,
  tokens: number | null = null
) {
  try {
    await db
      .prepare(`
        INSERT INTO workspace_events (
          request_id,
          utc_day,
          kind,
          model,
          status,
          latency_ms,
          total_tokens
        )
        VALUES (?1,?2,?3,?4,?5,?6,?7)
      `)
      .bind(
        id,
        day,
        kind,
        model,
        status,
        Date.now() - started,
        tokens
      )
      .run();
  } catch {
    console.error(
      JSON.stringify({
        event: "workspace_telemetry_failed",
        requestId: id,
      })
    );
  }
}

async function generateImage(
  input: ReturnType<typeof validateImageInput>,
  env: PublicBindings
) {
  let payload: Record<string, unknown>;

  if (input.model.key === "schnell") {
    payload = {
      prompt: input.prompt,
      steps: input.steps,
    };
  } else {
    const form = new FormData();

    form.append("prompt", input.prompt);
    form.append("seed", String(input.seed));
    form.append("width", String(input.width));
    form.append("height", String(input.height));

    const serialized = new Response(form);

    payload = {
      multipart: {
        body: serialized.body,
        contentType:
          serialized.headers.get("content-type"),
      },
    };
  }

  const raw = await env.AI.run(
    input.model.id,
    payload
  );

  const image =
    raw && typeof raw === "object"
      ? (raw as Record<string, unknown>).image
      : null;

  if (
    typeof image !== "string" ||
    image.length > 3_800_000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(image)
  ) {
    throw new ApiError(
      502,
      "INVALID_IMAGE",
      "The provider did not return a supported image."
    );
  }

  const mime = image.startsWith("/9j/")
    ? "image/jpeg"
    : image.startsWith("iVBORw0KGgo")
      ? "image/png"
      : null;

  if (!mime) {
    throw new ApiError(
      502,
      "INVALID_IMAGE",
      "Unsupported image format."
    );
  }

  return {
    image: `data:${mime};base64,${image}`,
    model: input.model.name,
    seed: 
        input.model.key === "schnell"
      ? null
      : input.seed,
  };
}

export async function handleWorkspace(
  request: Request,
  env: PublicBindings,
  id: string,
  kind: "chat" | "image",
  readJson: (request: Request) => Promise<unknown>
) {
  const db = requireAccess(request, env);

  const visitor = request.headers.get(
    "X-Arqivo-Visitor-Id"
  );

  if (!visitor || !VISITOR.test(visitor)) {
    throw badRequest(
      "A verified visitor identity is required."
    );
  }

  const body = await readJson(request);

  const chat =
    kind === "chat"
      ? validateWorkspaceChat(body)
      : null;

  const image =
    kind === "image"
      ? validateImageInput(body)
      : null;

  const model = chat
    ? routeModel(chat).model.id
    : image!.model.id;

  let reservation;

  try {
    reservation = await reserveInference(
      db,
      visitor,
      id
    );
  } catch {
    throw new ApiError(
      503,
      "QUOTA_UNAVAILABLE",
      "Usage protection is unavailable."
    );
  }

  if (!reservation.allowed) {
    throw new ApiError(
      429,
      "PUBLIC_LIMIT_REACHED",
      "Your cooldown or daily public limit has been reached."
    );
  }

  const started = Date.now();

  try {
    if (chat) {
      const response =
        await runAdvancedInference(
          chat,
          env.AI,
          id
        );

      if (chat.mode === "stream") {
        await logOutcome(
          db,
          id,
          reservation.utcDay,
          kind,
          model,
          "stream_started",
          started
        );

        return response;
      }

      const data =
        (await response.clone().json()) as {
          usage?: {
            totalTokens?: number | null;
          };
        };

      await logOutcome(
        db,
        id,
        reservation.utcDay,
        kind,
        model,
        "success",
        started,
        data.usage?.totalTokens ?? null
      );

      return response;
    }

    const result = await generateImage(image!, env);

    await logOutcome(
      db,
      id,
      reservation.utcDay,
      kind,
      model,
      "success",
      started
    );

    return Response.json(
      {
        success: true,
        ...result,
        requestId: id,
        latencyMs: Date.now() - started,
      },
      {
        headers: noCache,
      }
    );
  } catch (error) {
    await logOutcome(
      db,
      id,
      reservation.utcDay,
      kind,
      model,
      "error",
      started
    );

    throw error instanceof ApiError
      ? error
      : mapProviderError(error);
  }
}

export async function workspaceMetrics(
  request: Request,
  env: PublicBindings
) {
  const db = requireAccess(
    request,
    env
  );

  const day = new Date()
    .toISOString()
    .slice(0, 10);

  const totals = await db
    .prepare(`
      SELECT COUNT(*) AS reserved
      FROM inference_reservations
      WHERE utc_day = ?1
    `)
    .bind(day)
    .first<{
      reserved: number;
    }>();

  const events = await db
    .prepare(`
      SELECT
        kind,
        model,
        status,
        COUNT(*) AS requests,
        ROUND(AVG(latency_ms)) AS averageMs,
        SUM(total_tokens) AS tokens

      FROM workspace_events

      WHERE utc_day = ?1

      GROUP BY kind, model, status

      UNION ALL

      SELECT
        a.action AS kind,
        'Intelligence workflow' AS model,
        a.status,
        COUNT(*) AS requests,
        ROUND(AVG(a.duration_ms)) AS averageMs,
        NULL AS tokens

      FROM intelligence_runs a

      JOIN inference_reservations r
        ON r.request_id = a.request_id

      WHERE r.utc_day = ?1

      GROUP BY a.action, a.status


      UNION ALL

      SELECT
        p.action AS kind,
        p.model,
        p.status,
        COUNT(*) AS requests,
        ROUND(AVG(p.duration_ms)) AS averageMs,
        NULL AS tokens

      FROM productivity_runs p

      JOIN inference_reservations r
        ON r.request_id = p.request_id

      WHERE r.utc_day = ?1

      GROUP BY
        p.action,
        p.model,
        p.status
    `)
    .bind(day)
    .all();

  if (!events.success) {
    throw new ApiError(
      503,
      "METRICS_UNAVAILABLE",
      "Telemetry unavailable."
    );
  }

  return Response.json(
    {
      success: true,
      day,
      reserved: totals?.reserved ?? 0,
      limits: PUBLIC_LIMITS,
      events: events.results,
    },
    {
      headers: noCache,
    }
  );
}