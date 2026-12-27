
"use client";

import { useState } from "react";

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const [model, setModel] = useState("");

  async function sendPrompt() {
    if (!prompt.trim() || loading) return;

    setLoading(true);
    setResponse("");
    setError("");
    setLatency(null);
    setModel("");

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prompt }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Request failed.");
      }

      setResponse(data.response);
      setLatency(data.latencyMs);
      setModel(data.model);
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

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white font-bold text-black">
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

          <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-400">
            v0.1.0
          </span>
        </div>
      </header>

      <section className="mx-auto max-w-4xl px-6 py-20">
        <p className="mb-4 text-sm font-medium uppercase tracking-widest text-zinc-500">
          Your AI Workspace
        </p>

        <h2 className="text-4xl font-semibold tracking-tight md:text-6xl">
          Intelligence, unified.
        </h2>

        <p className="mt-5 max-w-2xl leading-relaxed text-zinc-400">
          A unified platform for artificial intelligence,
          knowledge retrieval, intelligent agents,
          creative generation and productivity.
        </p>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void sendPrompt();
          }}
          className="mt-10 rounded-2xl border border-zinc-800 bg-zinc-900 p-5"
        >
          <label
            htmlFor="prompt"
            className="text-sm text-zinc-400"
          >
            Ask Arqivo anything
          </label>

          <textarea
            id="prompt"
            value={prompt}
            onChange={(event) =>
              setPrompt(event.target.value)
            }
            placeholder="What would you like to explore?"
            maxLength={4000}
            className="mt-3 min-h-32 w-full resize-y bg-transparent text-white outline-none"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-500">
              {prompt.length}/4000
            </span>

            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="rounded-xl bg-white px-5 py-2.5 text-sm font-medium text-black transition hover:bg-zinc-200 disabled:opacity-40"
            >
              {loading ? "Processing..." : "Generate"}
            </button>
          </div>
        </form>

        <div aria-live="polite">
          {error && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-red-900 bg-red-950/30 p-4 text-red-300"
            >
              {error}
            </div>
          )}

          {response && (
            <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">
              <h3 className="mb-4 font-semibold">
                Arqivo Response
              </h3>

              <p className="whitespace-pre-wrap break-words leading-relaxed text-zinc-300">
                {response}
              </p>

              <div className="mt-6 border-t border-zinc-800 pt-4 text-xs text-zinc-500">
                <p>Model: {model}</p>
                <p>Inference latency: {latency} ms</p>
              </div>
            </section>
          )}
        </div>

        <p className="mt-8 text-xs text-zinc-600">
          Development preview · Live AI enabled locally
        </p>
      </section>
    </main>
  );
}
