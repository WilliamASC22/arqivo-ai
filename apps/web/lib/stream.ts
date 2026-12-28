
function asRecord(
  value: unknown
): Record<string, unknown> {
  if (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  ) {
    return value as Record<string, unknown>;
  }

  return {};
}

export interface StreamResult {
  text: string;
  finishReason: string | null;
}

export async function readAIStream(
  stream: ReadableStream<Uint8Array>,
  onDelta: (delta: string) => void
): Promise<StreamResult> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();

  let buffer = "";
  let text = "";
  let completed = false;
  let finishReason: string | null = null;

  function processEvent(event: string) {
    const lines = event.split(/\r?\n/);

    if (
      lines.some(
        (line) => line.trim() === "event: error"
      )
    ) {
      throw new Error(
        "The provider reported a streaming error."
      );
    }

    const data = lines
      .filter((line) => line.startsWith("data:"))
      .map((line) =>
        line.slice(5).replace(/^ /, "")
      )
      .join("\n");

    if (!data.trim()) return;

    if (data.trim() === "[DONE]") {
      completed = true;
      return;
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(data);
    } catch {
      throw new Error(
        "The provider returned an invalid stream event."
      );
    }

    const eventData = asRecord(parsed);

    if (
      eventData.error ||
      eventData.success === false
    ) {
      throw new Error(
        "The provider could not finish generation."
      );
    }

    let delta = "";

    if (
      typeof eventData.response === "string"
    ) {
      delta = eventData.response;
    } else if (
      Array.isArray(eventData.choices)
    ) {
      const choice = asRecord(
        eventData.choices[0]
      );

      const messageDelta = asRecord(
        choice.delta
      );

      if (
        typeof messageDelta.content === "string"
      ) {
        delta = messageDelta.content;
      }

      if (
        typeof choice.finish_reason === "string"
      ) {
        finishReason = choice.finish_reason;

        if (
          finishReason !== "stop" &&
          finishReason !== "length"
        ) {
          throw new Error(
            "The model stopped without completing a normal text response."
          );
        }
      }
    }

    if (delta) {
      text += delta;

      if (text.length > 100000) {
        throw new Error(
          "The streamed response exceeded the allowed size."
        );
      }

      onDelta(delta);
    }
  }

  try {
    while (!completed) {
      const { done, value } =
        await reader.read();

      if (done) {
        buffer += decoder.decode();
      } else {
        buffer += decoder.decode(value, {
          stream: true,
        });
      }

      let boundary =
        buffer.match(/\r?\n\r?\n/);

      while (
        boundary &&
        boundary.index !== undefined &&
        !completed
      ) {
        const index = boundary.index;

        const event = buffer.slice(0, index);

        buffer = buffer.slice(
          index + boundary[0].length
        );

        processEvent(event);

        boundary =
          buffer.match(/\r?\n\r?\n/);
      }

      if (buffer.length > 250000) {
        throw new Error(
          "A streaming event exceeded the allowed size."
        );
      }

      if (done) {
        if (!completed && buffer.trim()) {
          processEvent(buffer);
        }

        break;
      }
    }

    if (!completed && !finishReason) {
      throw new Error(
        "The stream ended before generation was confirmed complete."
      );
    }

    if (!text.trim()) {
      throw new Error(
        "The model returned no usable text."
      );
    }

    return {
      text,
      finishReason,
    };

  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
