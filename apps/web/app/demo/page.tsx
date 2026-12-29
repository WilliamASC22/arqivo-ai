
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface DemoResult {
  response: string;
  modelName: string;
  latencyMs: number;
  requestId: string;

  usage: {
    totalTokens: number | null;
  };
}

type AccessStatus =
  | "checking"
  | "verified"
  | "unverified"
  | "unavailable";

const EXAMPLES = [
  {
    title: "AI Engineering",
    prompt:
      "Explain retrieval-augmented generation in simple terms.",
  },
  {
    title: "Software Development",
    prompt:
      "Explain three benefits of TypeScript over JavaScript.",
  },
  {
    title: "Creative Writing",
    prompt:
      "Write a short introduction for a futuristic AI platform.",
  },
];

export default function DemoPage() {
  const [access, setAccess] =
    useState<AccessStatus>("checking");

  const [prompt, setPrompt] =
    useState("");

  const [result, setResult] =
    useState<DemoResult | null>(null);

  const [busy, setBusy] =
    useState(false);

  const [error, setError] =
    useState("");

  const [copyStatus, setCopyStatus] =
    useState("");

  useEffect(() => {
    const controller =
      new AbortController();

    async function checkAccess() {
      try {
        const response = await fetch(
          "/api/session",
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data =
          await response.json();

        if (controller.signal.aborted) {
          return;
        }

        if (!response.ok) {
          setAccess("unavailable");

          setError(
            data.error ||
            "Public access is unavailable."
          );

          return;
        }

        setAccess(
          data.verified === true
            ? "verified"
            : "unverified"
        );

      } catch {
        if (!controller.signal.aborted) {
          setAccess("unavailable");

          setError(
            "Unable to check visitor access."
          );
        }
      }
    }

    void checkAccess();

    return () => controller.abort();
  }, []);

  async function generate() {
    if (
      access !== "verified" ||
      busy ||
      !prompt.trim()
    ) {
      return;
    }

    setBusy(true);
    setResult(null);
    setError("");
    setCopyStatus("");

    try {
      const response = await fetch(
        "/api/demo",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            prompt,
          }),

          signal:
            AbortSignal.timeout(60000),
        }
      );

      const data =
        await response.json();

      if (response.status === 401) {
        setAccess("unverified");
      }

      if (!response.ok) {
        throw new Error(
          data.error ||
          "Inference failed."
        );
      }

      if (
        data.success !== true ||
        typeof data.response !== "string"
      ) {
        throw new Error(
          "The model returned an invalid response."
        );
      }

      setResult(data);

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unexpected inference error."
      );

    } finally {
      setBusy(false);
    }
  }

  async function copyResponse() {
    if (!result) return;

    try {
      await navigator.clipboard.writeText(
        result.response
      );

      setCopyStatus("Copied!");
    } catch {
      setCopyStatus("Unable to copy");
    }
  }

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">

      <header className="border-b border-zinc-800">

        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">

          <Link
            href="/"
            className="flex items-center gap-3"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-black">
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
              Home
            </Link>

            <span className="rounded-full border border-zinc-700 px-3 py-1 text-xs text-zinc-400">
              v0.4.0
            </span>

          </nav>

        </div>

      </header>

      <section className="mx-auto max-w-6xl px-6 py-12">

        <p className="text-xs uppercase tracking-widest text-zinc-500">
          Public Workspace
        </p>

        <h1 className="mt-3 text-4xl font-semibold tracking-tight">
          Public AI Demo
        </h1>

        <p className="mt-3 max-w-2xl leading-relaxed text-zinc-400">
          Experience Arqivo&apos;s AI inference engine.
          No registration or payment required.
        </p>

        <div className="mt-6 rounded-xl border border-zinc-800 bg-zinc-900 p-5">

          {access === "checking" && (
            <p className="text-sm text-zinc-400">
              Checking visitor access...
            </p>
          )}

          {access === "verified" && (
            <>
              <p className="font-medium text-emerald-400">
                Visitor session verified
              </p>

              <p className="mt-2 text-xs text-zinc-500">
                Your anonymous session is active.
              </p>
            </>
          )}

          {access === "unverified" && (
            <>
              <p className="font-medium">
                Visitor verification required
              </p>

              <p className="mt-2 text-sm text-zinc-400">
                Complete a quick verification before
                generating AI responses.
              </p>

              <Link
                href="/verify"
                className="mt-4 inline-block rounded-lg bg-white px-5 py-3 text-sm font-medium text-black"
              >
                Verify access
              </Link>
            </>
          )}

          {access === "unavailable" && (
            <p className="text-sm text-zinc-400">
              Public access is temporarily unavailable.
            </p>
          )}

        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">

          <aside className="self-start space-y-6 rounded-2xl border border-zinc-800 bg-zinc-900 p-6">

            <div>
              <p className="text-xs uppercase tracking-wider text-zinc-500">
                Model
              </p>

              <p className="mt-2 font-semibold">
                Llama 3.3 70B
              </p>

              <p className="mt-1 text-xs text-zinc-500">
                Cloudflare Workers AI
              </p>
            </div>

            <div className="border-t border-zinc-800 pt-5">

              <p className="text-xs uppercase tracking-wider text-zinc-500">
                Public demo limits
              </p>

              <dl className="mt-4 space-y-4 text-sm">

                <div>
                  <dt className="text-zinc-500">
                    Visitor daily limit
                  </dt>
                  <dd className="mt-1">
                    3 requests
                  </dd>
                </div>

                <div>
                  <dt className="text-zinc-500">
                    Global daily limit
                  </dt>
                  <dd className="mt-1">
                    10 requests
                  </dd>
                </div>

                <div>
                  <dt className="text-zinc-500">
                    Cooldown
                  </dt>
                  <dd className="mt-1">
                    60 seconds
                  </dd>
                </div>

                <div>
                  <dt className="text-zinc-500">
                    Maximum output
                  </dt>
                  <dd className="mt-1">
                    512 tokens
                  </dd>
                </div>

              </dl>

            </div>

            <p className="border-t border-zinc-800 pt-5 text-xs leading-relaxed text-zinc-500">
              Daily request limits reset at midnight
              UTC. Failed generations may still count
              toward usage.
            </p>

          </aside>

          <div className="min-w-0 space-y-6">

            <div className="grid gap-3 sm:grid-cols-3">

              {EXAMPLES.map((example) => (
                <button
                  key={example.title}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    setPrompt(example.prompt)
                  }
                  className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-left text-sm hover:border-zinc-500 disabled:opacity-50"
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
                htmlFor="demo-prompt"
                className="text-sm text-zinc-400"
              >
                Your prompt
              </label>

              <textarea
                id="demo-prompt"
                value={prompt}
                maxLength={2000}
                disabled={busy}
                onChange={(event) =>
                  setPrompt(event.target.value)
                }
                placeholder="Ask Arqivo something..."
                className="mt-4 min-h-40 w-full resize-y bg-transparent leading-relaxed outline-none"
              />

              <div className="flex items-center justify-between gap-3 border-t border-zinc-800 pt-4">

                <span className="text-xs text-zinc-500">
                  {prompt.length}/2000
                </span>

                <button
                  type="submit"
                  disabled={
                    busy ||
                    access !== "verified" ||
                    !prompt.trim()
                  }
                  className="rounded-xl bg-white px-5 py-3 text-sm font-medium text-black hover:bg-zinc-200 disabled:opacity-40"
                >
                  {busy
                    ? "Generating..."
                    : "Generate"}
                </button>

              </div>

            </form>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            {busy && (
              <div
                role="status"
                className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 text-sm text-zinc-400"
              >
                Processing your request through
                Arqivo&apos;s inference engine...
              </div>
            )}

            {result && (
              <section
                aria-live="polite"
                className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6"
              >

                <div className="flex items-center justify-between gap-3">

                  <div>
                    <h2 className="font-semibold">
                      AI response
                    </h2>

                    <p className="mt-1 text-xs text-zinc-500">
                      {result.modelName}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      void copyResponse()
                    }
                    className="rounded-lg border border-zinc-700 px-3 py-2 text-xs"
                  >
                    {copyStatus || "Copy"}
                  </button>

                </div>

                <p className="mt-6 whitespace-pre-wrap break-words leading-relaxed text-zinc-300">
                  {result.response}
                </p>

                <div className="mt-6 grid gap-3 border-t border-zinc-800 pt-5 sm:grid-cols-2">

                  <div>
                    <p className="text-xs text-zinc-500">
                      Inference latency
                    </p>

                    <p className="mt-2 text-xl font-semibold">
                      {(result.latencyMs / 1000).toFixed(2)}s
                    </p>
                  </div>

                  <div>
                    <p className="text-xs text-zinc-500">
                      Reported tokens
                    </p>

                    <p className="mt-2 text-xl font-semibold">
                      {result.usage.totalTokens ?? "N/A"}
                    </p>
                  </div>

                </div>

                <p className="mt-5 break-all text-xs text-zinc-500">
                  Request ID: {result.requestId}
                </p>

              </section>
            )}

          </div>

        </div>

        <footer className="mt-12 border-t border-zinc-800 pt-6 text-xs leading-relaxed text-zinc-500">

          <p>
            Arqivo AI · Public AI Demo · v0.4.0
          </p>

          <p className="mt-2">
            AI-generated responses may contain errors.
            Prompts are processed by our AI provider.
            Do not submit sensitive personal information
            or confidential documents.
          </p>

        </footer>

      </section>

    </main>
  );
}
