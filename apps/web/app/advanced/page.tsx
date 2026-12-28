
"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { readAIStream } from "../../lib/stream";

type Mode = "stream" | "text" | "structured";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface Model {
  key: string;
  name: string;
}

interface Metrics {
  model: string;
  modelId: string;
  routing: string;
  fallback: boolean;
  contextMessages: number;
  durationMs: number;
  firstTextMs: number | null;
  finishReason: string | null;
  requestId: string;
}

const LIVE_ENABLED =
  process.env.NODE_ENV === "development";

function prepareHistory(
  messages: Message[]
): Message[] {
  const selected: Message[] = [];
  let budget = 16000;

  for (
    let i = messages.length - 2;
    i >= 0 && selected.length < 12;
    i -= 2
  ) {
    const user = messages[i];
    const assistant = messages[i + 1];

    const size =
      user.content.length +
      assistant.content.length;

    if (
      user.content.length > 12000 ||
      assistant.content.length > 12000 ||
      size > budget
    ) {
      break;
    }

    selected.unshift(user, assistant);
    budget -= size;
  }

  return selected;
}

export default function AdvancedPage() {
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("auto");
  const [mode, setMode] = useState<Mode>("stream");

  const [prompt, setPrompt] = useState("");
  const [history, setHistory] = useState<Message[]>([]);

  const [temperature, setTemperature] = useState(0.5);
  const [maxTokens, setMaxTokens] = useState(512);

  const [allowFallback, setAllowFallback] =
    useState(false);

  const [output, setOutput] = useState("");
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");

  const [status, setStatus] = useState("Ready");
  const [busy, setBusy] = useState(false);

  const [metrics, setMetrics] =
    useState<Metrics | null>(null);

  const activeRequest =
    useRef<AbortController | null>(null);

  useEffect(() => {
    if (!LIVE_ENABLED) return;

    const controller = new AbortController();

    fetch("/api/models", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();

        if (
          !response.ok ||
          !Array.isArray(data.models)
        ) {
          throw new Error(
            "Unable to load model catalog."
          );
        }

        if (!controller.signal.aborted) {
          setModels(data.models);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCatalogError(
            "Model catalog unavailable. Auto mode is still available."
          );
        }
      });

    return () => {
      controller.abort();
      activeRequest.current?.abort();
    };
  }, []);

  async function generate() {
    if (
      !LIVE_ENABLED ||
      activeRequest.current ||
      !prompt.trim()
    ) {
      return;
    }

    const controller = new AbortController();

    activeRequest.current = controller;

    const currentPrompt = prompt.trim();

    setBusy(true);
    setOutput("");
    setError("");
    setMetrics(null);
    setStatus("Connecting");

    const started = performance.now();
    let firstTextMs: number | null = null;
    let finishReason: string | null = null;

    try {
      const payload = {
        prompt: currentPrompt,

        model:
          mode === "structured"
            ? "llama"
            : model,

        mode,

        history:
          mode === "structured"
            ? []
            : prepareHistory(history),

        temperature,
        maxTokens,

        allowFallback:
          allowFallback &&
          model === "auto" &&
          mode !== "structured",
      };

      // Leave room for JSON encoding overhead.
      while (
        payload.history.length > 0 &&
        new TextEncoder().encode(
          JSON.stringify(payload)
        ).byteLength > 60000
      ) {
        payload.history =
          payload.history.slice(2);
      }

      const response = await fetch(
        "/api/advanced",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(payload),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        const data = await response
          .json()
          .catch(() => ({}));

        throw new Error(
          (data.error || "Inference failed.") +
          (
            data.requestId
              ? ` Request ID: ${data.requestId}`
              : ""
          )
        );
      }

      let finalText = "";

      if (mode === "stream") {
        if (
          !response.body ||
          !response.headers
            .get("Content-Type")
            ?.includes("text/event-stream")
        ) {
          throw new Error(
            "The server did not return a valid AI stream."
          );
        }

        setStatus("Streaming");

        const result = await readAIStream(
          response.body,
          (delta) => {
            if (firstTextMs === null) {
              firstTextMs =
                Math.round(
                  performance.now() - started
                );
            }

            setOutput(
              (previous) => previous + delta
            );
          }
        );

        finalText = result.text;
        finishReason = result.finishReason;

      } else {
        setStatus("Generating");

        const data = await response.json();

        if (mode === "structured") {
          if (!data.structured) {
            throw new Error(
              "Structured output is missing."
            );
          }

          finalText = JSON.stringify(
            data.structured,
            null,
            2
          );
        } else {
          if (
            typeof data.response !== "string" ||
            !data.response.trim()
          ) {
            throw new Error(
              "The response contains no usable text."
            );
          }

          finalText = data.response;
        }
      }

      if (controller.signal.aborted) {
        throw new Error("Generation cancelled.");
      }

      setOutput(finalText);

      // Only completed text conversations enter history.
      // Structured extraction is an independent operation.
      if (mode !== "structured") {
        setHistory((previous) => {
          const updated: Message[] = [
            ...previous,
            {
              role: "user",
              content: currentPrompt,
            },
            {
              role: "assistant",
              content: finalText,
            },
          ];

          return updated.slice(-24);
        });
      }

      setMetrics({
        model:
          response.headers.get("X-Arqivo-Model")
          ?? "Unknown",

        modelId:
          response.headers.get("X-Arqivo-Model-Id")
          ?? "",

        routing:
          response.headers.get("X-Arqivo-Routing")
          ?? "",

        fallback:
          response.headers.get("X-Arqivo-Fallback")
          === "true",

        contextMessages: Number(
          response.headers.get(
            "X-Arqivo-Context-Messages"
          ) ?? 0
        ),

        durationMs: Math.round(
          performance.now() - started
        ),

        firstTextMs,
        finishReason,

        requestId:
          response.headers.get(
            "X-Arqivo-Request-Id"
          ) ?? "",
      });

      setPrompt("");

      setStatus(
        finishReason === "length"
          ? "Completed at token limit"
          : "Completed"
      );

    } catch (err) {
      if (controller.signal.aborted) {
        setStatus("Cancelled");
        setError(
          "Generation stopped. Partial output was not added to conversation history."
        );
      } else {
        setStatus("Failed");

        setError(
          err instanceof Error
            ? err.message
            : "Unexpected inference error."
        );
      }
    } finally {
      activeRequest.current = null;
      setBusy(false);
    }
  }

  function clearConversation() {
    if (activeRequest.current) return;

    setHistory([]);
    setOutput("");
    setMetrics(null);
    setError("");
    setPrompt("");
    setStatus("Ready");
  }

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">

      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <Link
            href="/"
            className="flex items-center gap-3"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white font-bold text-black">
              A
            </div>

            <div>
              <p className="font-semibold">
                Arqivo AI
              </p>

              <p className="text-xs text-zinc-500">
                Unified Intelligence Platform
              </p>
            </div>
          </Link>

          <nav className="flex items-center gap-4 text-sm">
            <Link
              href="/"
              className="text-zinc-400 hover:text-white"
            >
              Playground
            </Link>

            <span className="text-white">
              Advanced AI
            </span>

            <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-400">
              v0.3.0
            </span>
          </nav>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-6 py-12">
        <p className="text-xs uppercase tracking-widest text-zinc-500">
          Inference Engineering
        </p>

        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          Advanced AI
        </h1>

        <p className="mt-3 text-zinc-400">
          Streaming, multi-turn context, structured
          outputs and controlled model fallback.
        </p>

        {!LIVE_ENABLED && (
          <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-900 p-4 text-sm text-zinc-400">
            Public development preview.
            Live inference remains restricted to
            local development.
          </div>
        )}

        <div className="mt-10 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">

          <aside className="self-start space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">

            <h2 className="font-semibold">
              Inference configuration
            </h2>

            <label className="block text-sm text-zinc-400">
              Generation mode

              <select
                value={mode}
                disabled={busy}
                onChange={(event) => {
                  const next =
                    event.target.value as Mode;

                  setMode(next);

                  if (next === "structured") {
                    setModel("auto");
                  }
                }}
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-zinc-100"
              >
                <option value="stream">
                  Streaming text
                </option>

                <option value="text">
                  Standard text
                </option>

                <option value="structured">
                  Structured JSON
                </option>
              </select>
            </label>

            <label className="block text-sm text-zinc-400">
              Model

              <select
                value={
                  mode === "structured"
                    ? "llama"
                    : model
                }
                disabled={
                  busy ||
                  mode === "structured"
                }
                onChange={(event) =>
                  setModel(event.target.value)
                }
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-zinc-100"
              >
                {mode === "structured" ? (
                  <option value="llama">
                    Llama 3.3 — JSON mode
                  </option>
                ) : (
                  <>
                    <option value="auto">
                      Auto — intelligent routing
                    </option>

                    {models.map((item) => (
                      <option
                        key={item.key}
                        value={item.key}
                      >
                        {item.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </label>

            {catalogError && (
              <p className="text-xs text-amber-300">
                {catalogError}
              </p>
            )}

            <label className="block text-sm text-zinc-400">
              Temperature: {temperature.toFixed(1)}

              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={temperature}
                disabled={busy}
                onChange={(event) =>
                  setTemperature(
                    Number(event.target.value)
                  )
                }
                className="mt-3 block w-full accent-white"
              />
            </label>

            <label className="block text-sm text-zinc-400">
              Maximum output tokens

              <select
                value={maxTokens}
                disabled={busy}
                onChange={(event) =>
                  setMaxTokens(
                    Number(event.target.value)
                  )
                }
                className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-zinc-100"
              >
                <option value={256}>256</option>
                <option value={512}>512</option>
                <option value={1024}>1024</option>
              </select>
            </label>

            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                checked={
                  allowFallback &&
                  model === "auto" &&
                  mode !== "structured"
                }
                disabled={
                  busy ||
                  model !== "auto" ||
                  mode === "structured"
                }
                onChange={(event) =>
                  setAllowFallback(
                    event.target.checked
                  )
                }
                className="mt-1 accent-white"
              />

              <span>
                Allow one fallback model

                <span className="mt-1 block text-xs leading-relaxed text-zinc-500">
                  Only for recognized capacity
                  failures in automatic mode.
                </span>
              </span>
            </label>

            <div className="border-t border-zinc-800 pt-5">
              <p className="text-xs text-zinc-500">
                Recent conversation
              </p>

              <p className="mt-2 text-2xl font-semibold">
                {history.length / 2} turns
              </p>

              <p className="mt-2 text-xs text-zinc-500">
                Context budget: 8,000 characters
              </p>

              <button
                type="button"
                disabled={busy}
                onClick={clearConversation}
                className="mt-4 w-full rounded-lg border border-zinc-700 p-2 text-sm hover:bg-zinc-800 disabled:opacity-40"
              >
                Clear conversation
              </button>
            </div>

          </aside>

          <div className="min-w-0 space-y-6">

            {history.length > 0 && (
              <details className="rounded-xl border border-zinc-800 bg-zinc-900 p-5">
                <summary className="cursor-pointer text-sm font-medium">
                  Recent conversation history
                </summary>

                <div className="mt-5 space-y-4">
                  {history.map((message, index) => (
                    <div
                      key={index}
                      className="rounded-lg border border-zinc-800 bg-zinc-950 p-4"
                    >
                      <p className="mb-2 text-xs font-medium uppercase text-zinc-500">
                        {message.role === "user"
                          ? "You"
                          : "Arqivo"}
                      </p>

                      <p className="whitespace-pre-wrap break-words text-sm text-zinc-300">
                        {message.content}
                      </p>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void generate();
              }}
              className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6"
            >
              <label
                htmlFor="advanced-prompt"
                className="text-sm text-zinc-400"
              >
                {mode === "structured"
                  ? "Enter text to summarize"
                  : "Enter a prompt or follow-up question"}
              </label>

              <textarea
                id="advanced-prompt"
                value={prompt}
                maxLength={4000}
                disabled={busy}
                onChange={(event) =>
                  setPrompt(event.target.value)
                }
                placeholder={
                  mode === "structured"
                    ? "Paste text for structured extraction..."
                    : "What would you like to explore?"
                }
                className="mt-4 min-h-40 w-full resize-y bg-transparent leading-relaxed outline-none"
              />

              {mode === "structured" && (
                <p className="mb-4 text-xs text-zinc-500">
                  Output schema: summary and keyPoints.
                  Conversation history is excluded.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-4">
                <span className="text-xs text-zinc-500">
                  {prompt.length}/4000
                </span>

                {busy ? (
                  <button
                    type="button"
                    onClick={() =>
                      activeRequest.current?.abort()
                    }
                    className="rounded-lg border border-zinc-600 px-4 py-3 text-sm"
                  >
                    Stop generation
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={
                      !prompt.trim() ||
                      !LIVE_ENABLED
                    }
                    className="rounded-lg bg-white px-5 py-3 text-sm font-medium text-black disabled:opacity-40"
                  >
                    {LIVE_ENABLED
                      ? "Run inference"
                      : "Local inference only"}
                  </button>
                )}
              </div>
            </form>

            <div
              aria-live="polite"
              className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm"
            >
              Status: {status}
            </div>

            {error && (
              <div
                role="alert"
                className="break-words rounded-xl border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            {(output || busy) && (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">

                <h2 className="font-semibold">
                  {busy
                    ? "Generating response"
                    : error
                      ? "Partial output"
                      : "Inference output"}
                </h2>

                <pre className="mt-5 whitespace-pre-wrap break-words font-sans leading-relaxed text-zinc-300">
                  {output || "Waiting for model output..."}
                </pre>

              </section>
            )}

            {metrics && (
              <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">

                <h2 className="font-semibold">
                  Execution telemetry
                </h2>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">

                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4">
                    <p className="text-xs text-zinc-500">
                      Total duration
                    </p>

                    <p className="mt-2 text-xl font-semibold">
                      {(metrics.durationMs / 1000).toFixed(2)}s
                    </p>
                  </div>

                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4">
                    <p className="text-xs text-zinc-500">
                      First text received
                    </p>

                    <p className="mt-2 text-xl font-semibold">
                      {metrics.firstTextMs === null
                        ? "N/A"
                        : `${metrics.firstTextMs}ms`}
                    </p>
                  </div>

                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4">
                    <p className="text-xs text-zinc-500">
                      Context messages
                    </p>

                    <p className="mt-2 text-xl font-semibold">
                      {metrics.contextMessages}
                    </p>
                  </div>

                </div>

                <div className="mt-6 space-y-3 border-t border-zinc-800 pt-5 text-sm text-zinc-400">

                  <p>Model: {metrics.model}</p>

                  <p className="break-all">
                    Model ID: {metrics.modelId}
                  </p>

                  <p>Routing: {metrics.routing}</p>

                  <p>
                    Fallback used:{" "}
                    {metrics.fallback ? "Yes" : "No"}
                  </p>

                  <p>
                    Finish reason:{" "}
                    {metrics.finishReason ?? "Not reported"}
                  </p>

                  <p className="break-all text-xs">
                    Request ID: {metrics.requestId}
                  </p>

                </div>

              </section>
            )}

          </div>
        </div>

        <footer className="mt-12 border-t border-zinc-800 pt-6 text-xs text-zinc-500">
          Arqivo AI · Advanced inference engine · v0.3.0
        </footer>

      </section>
    </main>
  );
}
