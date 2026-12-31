import {
  runAdvancedInference,
  validateAdvancedInput,
} from "./services/advanced";

import {
  CloudflareProvider,
  type AiBinding,
} from "./providers/cloudflare";

import {
  runInference,
  validateChatInput,
} from "./services/inference";

import {
  handlePublicInference,
  type PublicBindings,
} from "./security/public-inference";

import { listModels } from "./models/registry";
import { ApiError } from "./utils/errors";

import {
  handleWorkspace,
  workspaceMetrics,
  IMAGE_MODELS,
} from "./services/workspace";

import {
  handleIntelligence,
} from "./services/intelligence";

import {
  handleProductivity,
} from "./services/productivity";

import {
  governedAI,
  governanceStatus,
  type GovernanceConfig,
} from "./security/governance";

import {
  handleEvaluation,
} from "./services/evaluation";

const VERSION = "1.0.0";
const MAX_BODY_BYTES = 65536;

interface RuntimeBindings extends PublicBindings {
  API_SHARED_SECRET?: string;
}

function json(
  data: unknown,
  status = 200
): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readJson(
  request: Request,
  maxBytes = MAX_BODY_BYTES
): Promise<unknown> {
  if (
    !request.headers
      .get("Content-Type")
      ?.toLowerCase()
      .includes("application/json")
  ) {
    throw new ApiError(
      415,
      "UNSUPPORTED_CONTENT_TYPE",
      "Use application/json."
    );
  }

  if (!request.body) {
    throw new ApiError(
      400,
      "INVALID_JSON",
      "A JSON request body is required."
    );
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();

  let total = 0;
  let body = "";

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      total += value.byteLength;

      if (total > maxBytes) {
        await reader.cancel();

        throw new ApiError(
          413,
          "REQUEST_TOO_LARGE",
          "Request body exceeds the allowed limit."
        );
      }

      body += decoder.decode(value, {
        stream: true,
      });
    }

    body += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new ApiError(
      400,
      "INVALID_JSON",
      "The request contains invalid JSON."
    );
  }
}

export async function handleRequest(
  request: Request,
  env: RuntimeBindings
): Promise<Response> {
  const url = new URL(request.url);
  const requestId = crypto.randomUUID();

  try {
    // Public health endpoint.
    if (
      request.method === "GET" &&
      (
        url.pathname === "/" ||
        url.pathname === "/api/v1/health"
      )
    ) {
      return json({
        success: true,
        application: "Arqivo AI",
        service: "arqivo-ai-api",
        version: VERSION,
        status: "operational",
        timestamp: new Date().toISOString(),
      });
    }

    // Public model metadata. No inference is performed.
    if (
      request.method === "GET" &&
      url.pathname === "/api/v1/models"
    ) {
      return json({
        success: true,
        models: listModels(),
        count: listModels().length,
      });
    }

    // Image model catalog.
    if (
      request.method === "GET" &&
      url.pathname === "/api/v1/image-models"
    ) {
      return json({
        success: true,
        models: IMAGE_MODELS,
      });
    }

    // Workspace monitoring.
    if (
      request.method === "GET" &&
      url.pathname === "/api/v1/workspace/metrics"
    ) {
      return await workspaceMetrics(
        request,
        env
      );
    }

    // Public conversational AI.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/workspace/chat"
    ) {
      return await handleWorkspace(
        request,
        env,
        requestId,
        "chat",
        readJson
      );
    }

    // Public image generation.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/workspace/image"
    ) {
      return await handleWorkspace(
        request,
        env,
        requestId,
        "image",
        readJson
      );
    }

    // Knowledge and agentic intelligence.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/workspace/intelligence"
    ) {
      return await handleIntelligence(
        request,
        env,
        requestId,
        readJson
      );
    }

    // Multimodal and productivity inference.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/workspace/productivity"
    ) {
      return await handleProductivity(
        request,
        env,
        requestId,

        req => readJson(
          req,
          1_000_000
        )
      );
    }

    // Evaluation and model benchmarking.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/workspace/evaluation"
    ) {
      return await handleEvaluation(
        request,
        env,
        requestId,
        readJson
      );
    }

    // Quota-restricted public inference endpoint.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/public/chat"
    ) {
      return await handlePublicInference(
        request,
        env,
        requestId,
        readJson
      );
    }

    // Protected advanced inference endpoint.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/advanced"
    ) {
      const authorization =
        request.headers.get("Authorization");

      if (
        !env.API_SHARED_SECRET ||
        authorization !==
          `Bearer ${env.API_SHARED_SECRET}`
      ) {
        throw new ApiError(
          401,
          "UNAUTHORIZED",
          "Unauthorized"
        );
      }

      const body = await readJson(request);
      const input = validateAdvancedInput(body);

      return await runAdvancedInference(
        input,
        env.AI,
        requestId
      );
    }

    // Protected inference endpoint.
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/chat"
    ) {
      const authorization =
        request.headers.get("Authorization");

      if (
        !env.API_SHARED_SECRET ||
        authorization !==
          `Bearer ${env.API_SHARED_SECRET}`
      ) {
        throw new ApiError(
          401,
          "UNAUTHORIZED",
          "Unauthorized"
        );
      }

      const body = await readJson(request);
      const input = validateChatInput(body);

      const provider =
        new CloudflareProvider(env.AI);

      const result = await runInference(
        input,
        provider
      );

      console.log(JSON.stringify({
        event: "inference_completed",
        requestId,
        model: result.modelKey,
        provider: result.provider,
        latencyMs: result.latencyMs,
        usage: result.usage,
      }));

      return json({
        ...result,
        requestId,
      });
    }

    throw new ApiError(
      404,
      "NOT_FOUND",
      "Endpoint not found."
    );

  } catch (error) {
    if (error instanceof ApiError) {
      return json({
        success: false,
        error: error.message,
        code: error.code,
        requestId,
      }, error.status);
    }

    console.error(JSON.stringify({
      event: "request_failed",
      requestId,
      route: url.pathname,
    }));

    return json({
      success: false,
      error:
        "AI inference is temporarily unavailable.",
      code: "INFERENCE_UNAVAILABLE",
      requestId,
    }, 503);
  }
}

export async function handleGovernedRequest(
  request: Request,
  env: RuntimeBindings & GovernanceConfig
): Promise<Response> {

  const path =
    new URL(request.url).pathname;

  /*
    Read-only status endpoint.
    No prompts, secrets or visitor
    identities are returned.
  */

  if (
    request.method === "GET" &&
    path === "/api/v1/workspace/governance"
  ) {
    try {
      return json(
        await governanceStatus(
          env.DB,
          env
        )
      );

    } catch {
      return json(
        {
          success: false,

          error:
            "Governance status unavailable.",
        },
        503
      );
    }
  }

  /*
    Disable legacy private live routes.

    They previously had no shared
    public visitor quota.
  */

  if (
    request.method === "POST" &&
    (
      path === "/api/v1/advanced" ||
      path === "/api/v1/chat"
    )
  ) {
    return json(
      {
        success: false,

        code:
          "LEGACY_INFERENCE_DISABLED",

        error:
          "Use the quota-protected Arqivo workspace.",
      },
      403
    );
  }

  /*
    Every inference service receives
    the governed binding, not the
    underlying raw provider binding.
  */

  return handleRequest(
    request,
    {
      ...env,

      AI: governedAI(
        env.AI,
        env.DB,
        env
      ),
    }
  );
}

export default {
  async fetch(
    request: Request,
    env: Env & GovernanceConfig & {
      API_SHARED_SECRET?: string;
      PUBLIC_API_SECRET?: string;
    }
  ): Promise<Response> {

    return handleGovernedRequest(
      request,
      {
        AI:
          env.AI as unknown as AiBinding,

        DB:
          env.DB,

        API_SHARED_SECRET:
          env.API_SHARED_SECRET,

        PUBLIC_API_SECRET:
          env.PUBLIC_API_SECRET,

        PUBLIC_INFERENCE_ENABLED:
          env.PUBLIC_INFERENCE_ENABLED,

        INFERENCE_ENABLED:
          env.INFERENCE_ENABLED,

        APPROVED_MODELS:
          env.APPROVED_MODELS,

        REVIEW_EXPIRES_UTC:
          env.REVIEW_EXPIRES_UTC,
      }
    );
  },
};

