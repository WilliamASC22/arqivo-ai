
import { NextResponse } from "next/server";

export async function GET() {
  const apiUrl = process.env.ARQIVO_API_URL;

  if (!apiUrl) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Live model catalog is unavailable in this environment.",
      },
      { status: 503 }
    );
  }

  try {
    const response = await fetch(
      `${apiUrl.replace(/\/+$/, "")}/api/v1/models`,
      {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );

    const data = await response.json();

    return NextResponse.json(data, {
      status: response.status,
    });

  } catch {
    return NextResponse.json(
      {
        success: false,
        error: "Unable to retrieve the model catalog.",
      },
      { status: 503 }
    );
  }
}
