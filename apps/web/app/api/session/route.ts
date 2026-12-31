
import {
  NextRequest,
  NextResponse,
} from "next/server";

import {
  createSession,
  verifySession,
  isValidSessionSecret,
  SESSION_COOKIE,
  SESSION_TTL_SECONDS,
} from "../../../lib/session.server";

import {
  verifyTurnstile,
} from "../../../lib/turnstile.server";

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

export async function GET(
  request: NextRequest
) {
  // Public sessions remain disabled.
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.ARQIVO_PUBLIC_DEMO_ENABLED !== "true"
  ) {
    return json(
      {
        verified: false,
        error: "Public sessions are not enabled yet.",
      },
      403
    );
  }

  const secret =
    process.env.ARQIVO_SESSION_SECRET;

  if (!isValidSessionSecret(secret)) {
    return json(
      {
        verified: false,
        error: "Session configuration is missing.",
      },
      503
    );
  }

  const session = verifySession(
    request.cookies.get(
      SESSION_COOKIE
    )?.value,
    secret
  );

  return json({
    verified: session !== null,
    expiresAt: session?.expiresAt ?? null,
  });
}

export async function POST(
  request: NextRequest
) {
  // Public sessions remain disabled.
  if (
    process.env.NODE_ENV !== "development" &&
    process.env.ARQIVO_PUBLIC_DEMO_ENABLED !== "true"
  ) {
    return json(
      {
        error: "Public sessions are not enabled yet.",
      },
      403
    );
  }

  const signingSecret =
    process.env.ARQIVO_SESSION_SECRET;

  const turnstileSecret =
    process.env.TURNSTILE_SECRET_KEY;

  const origin =
    process.env.ARQIVO_APP_ORIGIN;

  if (
    !isValidSessionSecret(signingSecret) ||
    !turnstileSecret ||
    !origin ||
    (
        process.env.NODE_ENV === "production" &&
        !origin.startsWith("https://")
    )
  ) {
    return json(
      {
        error:
          "Authentication configuration is missing.",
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

  const existing = verifySession(
    request.cookies.get(
      SESSION_COOKIE
    )?.value,
    signingSecret
  );

  if (existing) {
    return json({
      verified: true,
      expiresAt: existing.expiresAt,
    });
  }

  if (
    !request.headers
      .get("Content-Type")
      ?.toLowerCase()
      .startsWith("application/json")
  ) {
    return json(
      {
        error: "Use application/json.",
      },
      415
    );
  }

  
  let body: unknown;

  try {
    body = await readLimitedJson(request);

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
        error: "Invalid JSON request.",
      },
      400
    );
  }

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

  if (
    (
      body as Record<string, unknown>
    ).acceptedUse !== true
  ) {
    return json(
      {
        error:
          "You must acknowledge the acceptable-use and privacy notice.",
      },
      400
    );
  }

  const token = (
    body as Record<string, unknown>
  ).token;

  if (
    typeof token !== "string" ||
    !token ||
    token.length > 2048
  ) {
    return json(
      {
        error:
          "A valid verification token is required.",
      },
      400
    );
  }

  try {
    const appUrl = new URL(origin);

    const result = await verifyTurnstile(
      token,
      turnstileSecret,
      appUrl.hostname
    );

    if (!result.verified) {
      return json(
        {
          verified: false,
          error:
            "Visitor verification failed. Please try again.",
        },
        403
      );
    }

    const {
      token: sessionToken,
      session,
    } = createSession(signingSecret);

    const response = json({
      verified: true,
      expiresAt: session.expiresAt,
    });

    response.cookies.set(
      SESSION_COOKIE,
      sessionToken,
      {
        httpOnly: true,
        secure: appUrl.protocol === "https:",
        sameSite: "strict",
        path: "/",
        maxAge: SESSION_TTL_SECONDS,
      }
    );

    return response;

  } catch {
    return json(
      {
        verified: false,
        error:
          "Verification is temporarily unavailable.",
      },
      503
    );
  }
}
