
import {
  NextRequest,
  NextResponse,
} from "next/server";

const FORWARDED_HEADERS = [
  "Content-Type",
  "X-Arqivo-Request-Id",
  "X-Arqivo-Model",
  "X-Arqivo-Model-Id",
  "X-Arqivo-Routing",
  "X-Arqivo-Fallback",
  "X-Arqivo-Context-Messages",
];

export async function POST(
  request: NextRequest
) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      {
        error:
          "Live inference is not enabled publicly yet.",
      },
      { status: 403 }
    );
  }

  const apiUrl = process.env.ARQIVO_API_URL;
  const secret = process.env.ARQIVO_API_SECRET;

  if (!apiUrl || !secret) {
    return NextResponse.json(
      {
        error:
          "Backend configuration is missing.",
      },
      { status: 500 }
    );
  }

  try {
    const body = await request.text();

    if (
      new TextEncoder().encode(body).byteLength >
      65536
    ) {
      return NextResponse.json(
        {
          error: "Request body is too large.",
        },
        { status: 413 }
      );
    }

    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(90000),
    ]);

    const response = await fetch(
      `${apiUrl.replace(/\/+$/, "")}/api/v1/advanced`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${secret}`,
        },

        body,
        signal,
        cache: "no-store",
      }
    );

    const headers = new Headers({
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
    });

    for (const name of FORWARDED_HEADERS) {
      const value = response.headers.get(name);

      if (value !== null) {
        headers.set(name, value);
      }
    }

    // Forward the response without buffering the stream.
    return new Response(response.body, {
      status: response.status,
      headers,
    });

  } catch {
    return NextResponse.json(
      {
        error:
          "The inference connection failed or timed out.",
      },
      { status: 503 }
    );
  }
}
