
import {
  NextRequest,
  NextResponse,
} from "next/server";

import {
  verifySession,
  isValidSessionSecret,
  SESSION_COOKIE,
} from "../../../lib/session.server";

import {
  readLimitedJson,
  RequestBodyError,
} from "../../../lib/request-body.server";

function json(
  data: unknown,
  status = 200
) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(
  request: NextRequest
) {
  if (
    process.env.ARQIVO_PUBLIC_DEMO_ENABLED
      !== "true"
  ) {
    return json(
      {
        error:
          "The public AI demo is temporarily disabled.",
      },
      503
    );
  }

  const apiUrl =
    process.env.ARQIVO_API_URL;

  const apiSecret =
    process.env.ARQIVO_PUBLIC_API_SECRET;

  const sessionSecret =
    process.env.ARQIVO_SESSION_SECRET;

  const origin =
    process.env.ARQIVO_APP_ORIGIN;

  if (
    !apiUrl ||
    !apiSecret ||
    !origin ||
    !isValidSessionSecret(sessionSecret) ||
    (
      process.env.NODE_ENV === "production" &&
      !origin.startsWith("https://")
    )
  ) {
    return json(
      {
        error:
          "Public demo configuration is unavailable.",
      },
      503
    );
  }

  if (
    request.headers.get("Origin") !== origin
  ) {
    return json(
      {
        error: "Request origin is not allowed.",
      },
      403
    );
  }

  const session = verifySession(
    request.cookies.get(
      SESSION_COOKIE
    )?.value,
    sessionSecret
  );

  if (!session) {
    return json(
      {
        code: "SESSION_REQUIRED",
        error:
          "Please verify your visitor access first.",
      },
      401
    );
  }

  try {
    const body =
      await readLimitedJson(request);

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return json(
        {
          error: "Invalid request.",
        },
        400
      );
    }

    const prompt = (
      body as Record<string, unknown>
    ).prompt;

    if (
      typeof prompt !== "string" ||
      !prompt.trim() ||
      prompt.length > 2000
    ) {
      return json(
        {
          error:
            "Enter a prompt between 1 and 2000 characters.",
        },
        400
      );
    }

    const response = await fetch(
      `${apiUrl.replace(/\/+$/, "")}/api/v1/public/chat`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",

          Authorization:
            `Bearer ${apiSecret}`,

          "X-Arqivo-Visitor-Id":
            session.visitorId,
        },

        body: JSON.stringify({
          prompt: prompt.trim(),
        }),

        cache: "no-store",

        signal: AbortSignal.any([
          request.signal,
          AbortSignal.timeout(55000),
        ]),
      }
    );

    const result = await response.json();

    return json(
      result,
      response.status
    );

  } catch (error) {
    if (
      error instanceof RequestBodyError
    ) {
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
          "Unable to connect to the public inference engine.",
      },
      503
    );
  }
}
