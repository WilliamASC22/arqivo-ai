
export class RequestBodyError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "RequestBodyError";
  }
}

export async function readLimitedJson(
  request: Request,
  maxBytes = 8192
): Promise<unknown> {
  const contentType =
    request.headers
      .get("Content-Type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();

  if (contentType !== "application/json") {
    throw new RequestBodyError(
      415,
      "Use application/json."
    );
  }

  if (!request.body) {
    throw new RequestBodyError(
      400,
      "A request body is required."
    );
  }

  const reader =
    request.body.getReader();

  const decoder =
    new TextDecoder("utf-8", {
      fatal: true,
    });

  let totalBytes = 0;
  let text = "";

  try {
    while (true) {
      const { done, value } =
        await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});

        throw new RequestBodyError(
          413,
          "Request body is too large."
        );
      }

      text += decoder.decode(value, {
        stream: true,
      });
    }

    text += decoder.decode();

    return JSON.parse(text) as unknown;

  } catch (error) {
    if (error instanceof RequestBodyError) {
      throw error;
    }

    throw new RequestBodyError(
      400,
      "Invalid JSON request."
    );

  } finally {
    reader.releaseLock();
  }
}
