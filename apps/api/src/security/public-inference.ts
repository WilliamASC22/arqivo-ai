
import {
  CloudflareProvider,
  type AiBinding,
} from "../providers/cloudflare";

import {
  runInference,
  validateChatInput,
} from "../services/inference";

import {
  mapProviderError,
} from "../services/advanced";

import {
  PUBLIC_LIMITS,
  reserveInference,
} from "./quota";

import {
  ApiError,
  badRequest,
} from "../utils/errors";

export const PUBLIC_MAX_PROMPT_LENGTH = 2000;

export interface PublicBindings {
  AI: AiBinding;
  DB?: D1Database;
  PUBLIC_API_SECRET?: string;
  PUBLIC_INFERENCE_ENABLED?: string;
}

const VISITOR_PATTERN =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export async function handlePublicInference(
  request: Request,
  env: PublicBindings,
  requestId: string,
  readJson: (request: Request) => Promise<unknown>
): Promise<Response> {

  // Fail closed if public inference is disabled.
  if (
    env.PUBLIC_INFERENCE_ENABLED !== "true"
  ) {
    throw new ApiError(
      503,
      "PUBLIC_INFERENCE_DISABLED",
      "Public AI inference is temporarily disabled."
    );
  }

  // The public credential cannot access private routes.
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

  // The authenticated Next.js proxy supplies this ID.
  const visitorId = request.headers.get(
    "X-Arqivo-Visitor-Id"
  );

  if (
    !visitorId ||
    !VISITOR_PATTERN.test(visitorId)
  ) {
    throw badRequest(
      "A verified visitor identity is required."
    );
  }

  if (!env.DB) {
    throw new ApiError(
      503,
      "QUOTA_UNAVAILABLE",
      "Public usage protection is unavailable."
    );
  }

  const body = await readJson(request);

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    throw badRequest(
      "Expected a JSON object."
    );
  }

  const fields =
    body as Record<string, unknown>;

  const prompt = fields.prompt;

  if (
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > PUBLIC_MAX_PROMPT_LENGTH
  ) {
    throw badRequest(
      "Enter a prompt between 1 and 2000 characters."
    );
  }

  // All inference settings are controlled by the Worker.
  // User-supplied model, token and fallback settings
  // are deliberately ignored.
  const input = validateChatInput({
    prompt: prompt.trim(),
    model: "llama",
    temperature: 0.5,
    maxTokens: PUBLIC_LIMITS.maxOutputTokens,
  });

  // Reserve quota BEFORE performing any inference.
  let allowed: boolean;

  try {
    const reservation = await reserveInference(
      env.DB,
      visitorId,
      requestId
    );

    allowed = reservation.allowed;

  } catch {
    throw new ApiError(
      503,
      "QUOTA_UNAVAILABLE",
      "Public usage protection is temporarily unavailable."
    );
  }

  if (!allowed) {
    throw new ApiError(
      429,
      "PUBLIC_LIMIT_REACHED",
      "Your cooldown or a daily public limit has been reached."
    );
  }

  const provider =
    new CloudflareProvider(env.AI);

  let result;

  try {
    result = await runInference(
      input,
      provider
    );
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw mapProviderError(error);
  }

  console.log(JSON.stringify({
    event: "public_inference_completed",
    requestId,
    model: result.modelKey,
    latencyMs: result.latencyMs,
    usage: result.usage,
  }));

  return Response.json(
    {
      ...result,
      requestId,
    },
    {
      headers: {
        "Cache-Control": "no-store, private",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}
