
import {
  NextRequest,
  NextResponse,
} from "next/server";

export async function POST(
  request: NextRequest
) {
  // Public inference remains disabled.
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

  let body;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request." },
      { status: 400 }
    );
  }

  if (
    typeof body?.prompt !== "string" ||
    !body.prompt.trim() ||
    body.prompt.length > 4000
  ) {
    return NextResponse.json(
      { error: "Enter a valid prompt." },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(
      `${apiUrl.replace(/\/+$/, "")}/api/v1/chat`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({
          prompt: body.prompt,
          model: body.model ?? "auto",
          temperature: body.temperature ?? 0.5,
          maxTokens: body.maxTokens ?? 512,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
      }
    );

    const result = await response.json();

    return NextResponse.json(result, {
      status: response.status,
    });

  } catch {
    return NextResponse.json(
      {
        error:
          "Unable to connect to Arqivo AI.",
      },
      { status: 503 }
    );
  }
}
