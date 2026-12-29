
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Model {
  key: string;
  id: string;
  name: string;
  developer: string;
  description: string;
}

interface InferenceResponse {
  success: boolean;
  response: string;
  model: string;
  modelKey: string;
  modelName: string;
  provider: string;
  routingReason: string;
  latencyMs: number;
  requestId: string;
  usage: {
    promptTokens: number | null;
    completionTokens: number | null;
    totalTokens: number | null;
  };
}

const LIVE_ENABLED =
  process.env.NODE_ENV === "development";

const examples = [
  {
    title: "General knowledge",
    prompt:
      "Explain retrieval-augmented generation in three sentences.",
  },
  {
    title: "Programming",
    prompt:
      "Write a Python function that checks whether a string is a palindrome.",
  },
  {
    title: "Analysis",
    prompt:
      "Analyze the tradeoffs of serverless computing.",
  },
];

export default function Home() {
  const [models, setModels] = useState<Model[]>([]);
  const [model, setModel] = useState("auto");
  const [prompt, setPrompt] = useState("");
  const [temperature, setTemperature] = useState(0.5);
  const [maxTokens, setMaxTokens] = useState(512);

  const [result, setResult] =
    useState<InferenceResponse | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] =
    useState(LIVE_ENABLED);

  const [copyMessage, setCopyMessage] = useState("");

  useEffect(() => {
    if (!LIVE_ENABLED) return;

    const controller = new AbortController();

    async function loadModels() {
      try {
        const response = await fetch("/api/models", {
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await response.json();

        if (
          !response.ok ||
          !Array.isArray(data.models)
        ) {
          throw new Error(
            data.error || "Model catalog unavailable."
          );
        }

        if (!controller.signal.aborted) {
          setModels(data.models);
        }

      } catch (err) {
        if (!controller.signal.aborted) {
          setCatalogError(
            err instanceof Error
              ? err.message
              : "Unable to load models."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setCatalogLoading(false);
        }
      }
    }

    void loadModels();

    return () => controller.abort();
  }, []);

  const selectedModel = models.find(
    (item) => item.key === model
  );

  async function generate() {
    if (
      !LIVE_ENABLED ||
      !prompt.trim() ||
      loading
    ) {
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);
    setCopyMessage("");

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt,
          model,
          temperature,
          maxTokens,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        const detail = data.requestId
          ? ` Request ID: ${data.requestId}`
          : "";

        throw new Error(
          (data.error || "Inference failed.") + detail
        );
      }

      setResult(data);

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unexpected error."
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyResponse() {
    if (!result) return;

    try {
      await navigator.clipboard.writeText(
        result.response
      );
      setCopyMessage("Copied!");
    } catch {
      setCopyMessage("Unable to copy.");
    }
  }

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-black">
              A
            </div>

            <div>
              <h1 className="font-semibold">
                Arqivo AI
              </h1>

              <p className="text-xs text-zinc-500">
                Unified Intelligence Platform
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/advanced"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:bg-zinc-800"
            >
              Advanced AI
            </Link>

            <Link
              href="/demo"
              className="rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-zinc-200"
            >
              Try Arqivo AI
            </Link>

            <Link
              href="/verify"
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 transition hover:bg-zinc-800"
            >
              Visitor Access
            </Link>

            <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-400">
              v0.4.0
            </span>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-6 py-12">
        <p className="mb-3 text-xs font-medium uppercase tracking-widest text-zinc-500">
          Developer Workspace
        </p>

        <h2 className="text-4xl font-semibold tracking-tight">
          AI Playground
        </h2>

        <p className="mt-3 max-w-2xl text-zinc-400">
          Experiment with language models, automatic
          routing, and inference parameters using
          Arqivo&apos;s centralized AI engine.
        </p>

        {!LIVE_ENABLED && (
          <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-900 p-4 text-sm text-zinc-300">
            Public development preview. Live AI inference
            is restricted until usage protection is enabled.
          </div>
        )}

        <div className="mt-10 grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">

          {/* Configuration panel */}
          <aside className="self-start rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
            <h3 className="font-semibold">
              Inference settings
            </h3>

            <label
              htmlFor="model"
              className="mt-6 block text-sm text-zinc-400"
            >
              Model
            </label>

            <select
              id="model"
              value={model}
              disabled={loading}
              onChange={(event) =>
                setModel(event.target.value)
              }
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm"
            >
              <option value="auto">
                Auto — Intelligent routing
              </option>

              {models.map((item) => (
                <option
                  key={item.key}
                  value={item.key}
                >
                  {item.name}
                </option>
              ))}
            </select>

            <p className="mt-3 text-xs leading-relaxed text-zinc-500">
              {selectedModel?.description ??
                "Automatically selects an approved model based on the prompt."}
            </p>

            {catalogLoading && (
              <p className="mt-2 text-xs text-zinc-400">
                Loading model catalog...
              </p>
            )}

            {catalogError && (
              <p className="mt-2 text-xs text-amber-300">
                {catalogError}
              </p>
            )}

            <div className="mt-7 flex justify-between text-sm">
              <label
                htmlFor="temperature"
                className="text-zinc-400"
              >
                Temperature
              </label>

              <span className="font-mono">
                {temperature.toFixed(1)}
              </span>
            </div>

            <input
              id="temperature"
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={temperature}
              disabled={loading}
              onChange={(event) =>
                setTemperature(Number(event.target.value))
              }
              className="mt-3 w-full accent-white"
            />

            <div className="mt-1 flex justify-between text-xs text-zinc-500">
              <span>Focused</span>
              <span>Creative</span>
            </div>

            <label
              htmlFor="maxTokens"
              className="mt-7 block text-sm text-zinc-400"
            >
              Maximum output tokens
            </label>

            <select
              id="maxTokens"
              value={maxTokens}
              disabled={loading}
              onChange={(event) =>
                setMaxTokens(Number(event.target.value))
              }
              className="mt-2 w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm"
            >
              <option value={256}>256</option>
              <option value={512}>512</option>
              <option value={1024}>1024</option>
            </select>

            <div className="mt-8 border-t border-zinc-800 pt-5">
              <p className="text-xs uppercase tracking-wider text-zinc-500">
                Infrastructure
              </p>

              <p className="mt-2 text-sm">
                Cloudflare Workers AI
              </p>

              <p className="mt-1 text-xs text-zinc-500">
                {LIVE_ENABLED
                  ? `${models.length} models registered`
                  : "Local inference only"}
              </p>
            </div>
          </aside>

          {/* Main playground */}
          <div className="min-w-0 space-y-6">
            <div className="grid gap-3 sm:grid-cols-3">
              {examples.map((example) => (
                <button
                  key={example.title}
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    setPrompt(example.prompt)
                  }
                  className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-left text-sm transition hover:border-zinc-500 disabled:opacity-50"
                >
                  {example.title}
                </button>
              ))}
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void generate();
              }}
              className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6"
            >
              <label
                htmlFor="prompt"
                className="text-sm text-zinc-400"
              >
                Enter a prompt
              </label>

              <textarea
                id="prompt"
                value={prompt}
                maxLength={4000}
                disabled={loading}
                onChange={(event) =>
                  setPrompt(event.target.value)
                }
                placeholder="What would you like to explore?"
                className="mt-4 min-h-40 w-full resize-y bg-transparent leading-relaxed outline-none"
              />

              <div className="flex items-center justify-between border-t border-zinc-800 pt-4">
                <span className="text-xs text-zinc-500">
                  {prompt.length}/4000
                </span>

                <button
                  type="submit"
                  disabled={
                    loading ||
                    !prompt.trim() ||
                    !LIVE_ENABLED
                  }
                  className="rounded-xl bg-white px-5 py-3 text-sm font-medium text-black transition hover:bg-zinc-200 disabled:opacity-40"
                >
                  {loading
                    ? "Running inference..."
                    : LIVE_ENABLED
                      ? "Run inference"
                      : "Local inference only"}
                </button>
              </div>
            </form>

            {error && (
              <div
                role="alert"
                className="break-words rounded-xl border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            <div aria-live="polite">
              {loading && (
                <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-6 text-sm text-zinc-400">
                  Processing your request through the inference engine...
                </div>
              )}

              {result && (
                <div className="space-y-6">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                      <p className="text-xs text-zinc-500">
                        Inference latency
                      </p>

                      <p className="mt-2 text-2xl font-semibold">
                        {result.latencyMs >= 1000
                          ? `${(result.latencyMs / 1000).toFixed(2)}s`
                          : `${result.latencyMs}ms`}
                      </p>
                    </div>

                    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                      <p className="text-xs text-zinc-500">
                        Total tokens
                      </p>

                      <p className="mt-2 text-2xl font-semibold">
                        {result.usage.totalTokens ?? "N/A"}
                      </p>
                    </div>

                    <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                      <p className="text-xs text-zinc-500">
                        Provider
                      </p>

                      <p className="mt-2 text-lg font-semibold capitalize">
                        {result.provider}
                      </p>
                    </div>
                  </div>

                  <section className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">
                          {result.modelName}
                        </h3>

                        <p className="mt-1 text-xs text-zinc-500">
                          AI-generated response
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void copyResponse()}
                        className="rounded-lg border border-zinc-700 px-3 py-2 text-xs transition hover:bg-zinc-800"
                      >
                        {copyMessage || "Copy"}
                      </button>
                    </div>

                    <p className="mt-6 whitespace-pre-wrap break-words leading-relaxed text-zinc-300">
                      {result.response}
                    </p>

                    <div className="mt-6 space-y-3 border-t border-zinc-800 pt-5">
                      <p className="text-xs font-medium uppercase tracking-wider text-zinc-500">
                        Execution details
                      </p>

                      <p className="break-all text-xs text-zinc-400">
                        Model ID: {result.model}
                      </p>

                      <p className="text-xs text-zinc-400">
                        Routing: {result.routingReason}
                      </p>

                      <p className="text-xs text-zinc-400">
                        Input tokens:{" "}
                        {result.usage.promptTokens ?? "N/A"}
                      </p>

                      <p className="text-xs text-zinc-400">
                        Output tokens:{" "}
                        {result.usage.completionTokens ?? "N/A"}
                      </p>

                      <p className="break-all text-xs text-zinc-500">
                        Request ID: {result.requestId}
                      </p>
                    </div>
                  </section>
                </div>
              )}
            </div>
          </div>
        </div>

        <footer className="mt-12 border-t border-zinc-800 pt-6 text-xs text-zinc-600">
          Arqivo AI · Modular inference engine ·
          Development preview
        </footer>
      </section>
    </main>
  );
}
