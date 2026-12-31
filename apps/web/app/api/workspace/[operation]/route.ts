import {
  NextRequest,
  NextResponse,
} from "next/server";

import {
  verifySession,
  isValidSessionSecret,
  SESSION_COOKIE,
} from "../../../../lib/session.server";

import {
  readLimitedJson,
  RequestBodyError,
} from "../../../../lib/request-body.server";

export const maxDuration = 60;

const headers = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
};

const json = (
  data: unknown,
  status = 200
) =>
  NextResponse.json(data, {
    status,
    headers,
  });

type Context = {
  params: Promise<{
    operation: string;
  }>;
};

function configuration() {
  const url =
    process.env.ARQIVO_API_URL?.replace(
      /\/+$/,
      ""
    );

  const secret =
    process.env.ARQIVO_PUBLIC_API_SECRET;

  const sessionSecret =
    process.env.ARQIVO_SESSION_SECRET;

  const origin =
    process.env.ARQIVO_APP_ORIGIN;

  return {
    url,
    secret,
    sessionSecret,
    origin,
  };
}

export async function GET(
  request: NextRequest,
  context: Context
) {
  const { operation } = await context.params;

  const {
    url,
    secret,
    sessionSecret,
  } = configuration();

  if (!url) {
    return json(
      {
        error: "Backend configuration unavailable.",
      },
      503
    );
  }

  if (
    !["health", "catalog", "metrics", "governance",].includes(
      operation
    )
  ) {
    return json(
      { error: "Not found." },
      404
    );
  }

  try {
    if (operation === "catalog") {
      const [text, image] = await Promise.all(
        ["models", "image-models"].map(
          (path) =>
            fetch(`${url}/api/v1/${path}`, {
              cache: "no-store",
              signal: AbortSignal.timeout(10000),
            })
        )
      );

      if (!text.ok || !image.ok) {
        return json(
          { error: "Catalog unavailable." },
          503
        );
      }

      return json({
        text: (await text.json()).models,
        image: (await image.json()).models,
      });
    }

    if (operation === "metrics") {
      if (
        !secret ||
        !isValidSessionSecret(sessionSecret)
      ) {
        return json(
          {
            error: "Metrics configuration unavailable.",
          },
          503
        );
      }

      if (
        !verifySession(
          request.cookies.get(SESSION_COOKIE)?.value,
          sessionSecret
        )
      ) {
        return json(
          {
            code: "SESSION_REQUIRED",
            error:
              "Verify visitor access to view metrics.",
          },
          401
        );
      }
    }

    const path =
      operation === "health"
        ? "health"
        : operation === "governance"
            ? "workspace/governance"
            : "workspace/metrics";

    const response = await fetch(
      `${url}/api/v1/${path}`,
      {
        cache: "no-store",
        headers:
          operation === "metrics"
            ? {
                Authorization: `Bearer ${secret}`,
              }
            : {},
        signal: AbortSignal.timeout(10000),
      }
    );

    return json(
      await response.json(),
      response.status
    );
  } catch {
    return json(
      {
        error: "Backend unavailable.",
      },
      503
    );
  }
}

export async function POST(
  request: NextRequest,
  context: Context
) {
  const { operation } = await context.params;

  if (
    operation !== "chat" &&
    operation !== "image" &&
    operation !== "intelligence" &&
    operation !== "productivity" &&
    operation !== "evaluation"
  ) {
    return json(
      { error: "Not found." },
      404
    );
  }

  if (
    process.env.ARQIVO_PUBLIC_DEMO_ENABLED !==
    "true"
  ) {
    return json(
      {
        error: "Public inference is disabled.",
      },
      503
    );
  }

  const {
    url,
    secret,
    sessionSecret,
    origin,
  } = configuration();

  if (
    !url ||
    !secret ||
    !origin ||
    !isValidSessionSecret(sessionSecret) ||
    (
      process.env.NODE_ENV === "production" &&
      !origin.startsWith("https://")
    )
  ) {
    return json(
      {
        error: "Public configuration unavailable.",
      },
      503
    );
  }

  if (request.headers.get("Origin") !== origin) {
    return json(
      {
        error: "Request origin is not allowed.",
      },
      403
    );
  }

  const session = verifySession(
    request.cookies.get(SESSION_COOKIE)?.value,
    sessionSecret
  );

  if (!session) {
    return json(
      {
        code: "SESSION_REQUIRED",
        error: "Verify visitor access first.",
      },
      401
    );
  }

  try {
    const body = await readLimitedJson(
      request,

      operation === "productivity"
          ? 1_000_000
          : 32768
    );

    const response = await fetch(
      `${url}/api/v1/workspace/${operation}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${secret}`,
          "X-Arqivo-Visitor-Id": session.visitorId,
        },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.any([
          request.signal,
          AbortSignal.timeout(55000),
        ]),
      }
    );

    if (
      response.ok &&
      response.headers
        .get("Content-Type")
        ?.includes("text/event-stream")
    ) {
      const out = new Headers(headers);

      for (const name of [
        "Content-Type",
        "X-Arqivo-Request-Id",
        "X-Arqivo-Model",
        "X-Arqivo-Routing",
        "X-Arqivo-Context-Messages",
      ]) {
        const value = response.headers.get(name);

        if (value) {
          out.set(name, value);
        }
      }

      return new Response(
        response.body,
        { headers: out }
      );
    }

    return json(
      await response.json(),
      response.status
    );
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return json(
        {
          error: error.message,
        },
        error.status
      );
    }

    return json(
      {
        error:
          "Inference engine unavailable or request timed out.",
      },
      503
    );
  }
}