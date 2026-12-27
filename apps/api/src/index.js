
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const requestId = crypto.randomUUID();

    // Public health check
    if (
      request.method === "GET" &&
      (url.pathname === "/" ||
       url.pathname === "/api/v1/health")
    ) {
      return json({
        success: true,
        application: "Arqivo AI",
        service: "arqivo-ai-api",
        version: "0.1.0",
        status: "operational",
        timestamp: new Date().toISOString()
      });
    }

    // Protected AI inference endpoint
    if (
      request.method === "POST" &&
      url.pathname === "/api/v1/chat"
    ) {
      if (
        !env.API_SHARED_SECRET ||
        request.headers.get("Authorization") !==
          `Bearer ${env.API_SHARED_SECRET}`
      ) {
        return json({
          error: "Unauthorized",
          requestId
        }, 401);
      }

      let body;

      try {
        body = await request.json();
      } catch {
        return json({
          error: "Invalid JSON",
          requestId
        }, 400);
      }

      const prompt = body?.prompt;

      if (
        typeof prompt !== "string" ||
        !prompt.trim() ||
        prompt.length > 4000
      ) {
        return json({
          error: "Enter a prompt of 1–4000 characters.",
          requestId
        }, 400);
      }

      const start = Date.now();

      try {
        const result = await env.AI.run(MODEL, {
          messages: [
            {
              role: "system",
              content:
                "You are Arqivo AI, a helpful assistant. " +
                "Be accurate, clear, and acknowledge uncertainty."
            },
            {
              role: "user",
              content: prompt.trim()
            }
          ],
          max_tokens: 512,
          temperature: 0.5
        });

        if (typeof result?.response !== "string") {
          throw new Error("Unexpected model output");
        }

        return json({
          success: true,
          response: result.response,
          model: MODEL,
          latencyMs: Date.now() - start,
          requestId
        });

      } catch {
        console.error(JSON.stringify({
          requestId,
          event: "inference_failed",
          model: MODEL
        }));

        return json({
          error:
            "AI inference is temporarily unavailable.",
          requestId
        }, 503);
      }
    }

    return json({
      error: "Endpoint not found",
      requestId
    }, 404);
  }
};
