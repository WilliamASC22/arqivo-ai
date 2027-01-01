
"use client";

import Link from "next/link";
import Script from "next/script";

import {
  useEffect,
  useRef,
  useState,
} from "react";

interface TurnstileApi {
  render(
    element: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme: "dark" | "light";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    }
  ): string;

  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const LIVE_ENABLED =
  process.env.NODE_ENV === "development" ||
  process.env.NEXT_PUBLIC_ARQIVO_DEMO_ENABLED === "true";

const SITE_KEY =
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

export default function VerifyPage() {
  const container =
    useRef<HTMLDivElement>(null);

  const widgetId =
    useRef<string | null>(null);

  const [scriptReady, setScriptReady] =
    useState(false);

  const [verified, setVerified] =
    useState(false);

  const [token, setToken] =
    useState("");

  const [busy, setBusy] =
    useState(false);

  const [checking, setChecking] =
    useState(LIVE_ENABLED);

  const [error, setError] =
    useState("");

  const [expiresAt, setExpiresAt] =
    useState<number | null>(null);

  const [acceptedUse, setAcceptedUse] =
    useState(false);

  // Check whether a signed session already exists.
  useEffect(() => {
    if (!LIVE_ENABLED) return;

    const controller =
      new AbortController();

    async function checkSession() {
      try {
        const response = await fetch(
          "/api/session",
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const data = await response.json();

        if (controller.signal.aborted) {
          return;
        }

        if (!response.ok) {
          throw new Error(
            data.error ||
            "Unable to check session."
          );
        }

        setVerified(data.verified === true);

        setExpiresAt(
          data.expiresAt ?? null
        );

      } catch (err) {
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to check session."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setChecking(false);
        }
      }
    }

    void checkSession();

    return () => controller.abort();
  }, []);

  // Render the Turnstile widget.
  useEffect(() => {
    if (
      !LIVE_ENABLED ||
      checking ||
      verified ||
      !scriptReady ||
      !SITE_KEY ||
      !container.current ||
      !window.turnstile
    ) {
      return;
    }

    const api = window.turnstile;

    const id = api.render(
      container.current,
      {
        sitekey: SITE_KEY,
        action: "arqivo_session",
        theme: "dark",

        callback: (newToken) => {
          setToken(newToken);
          setError("");
        },

        "expired-callback": () => {
          setToken("");
          setError(
            "Verification expired. Please try again."
          );
        },

        "error-callback": () => {
          setToken("");
          setError(
            "The verification challenge failed."
          );
        },
      }
    );

    widgetId.current = id;

    // Clean up when leaving the page.
    return () => {
      api.remove(id);
      widgetId.current = null;
    };
  }, [checking, verified, scriptReady]);

  function resetChallenge() {
    setToken("");

    if (
      widgetId.current !== null &&
      window.turnstile
    ) {
      window.turnstile.reset(
        widgetId.current
      );
    }
  }

  async function verifyVisitor() {
    if (
      !LIVE_ENABLED ||
      !token ||
      !acceptedUse ||
      busy
      
    ) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch(
        "/api/session",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            token,
            acceptedUse,
          }),

          signal:
            AbortSignal.timeout(15000),
        }
      );

      const data = await response.json();

      if (
        !response.ok ||
        data.verified !== true
      ) {
        throw new Error(
          data.error ||
          "Visitor verification failed."
        );
      }

      setToken("");
      setVerified(true);

      setExpiresAt(
        data.expiresAt ?? null
      );

    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Verification failed."
      );

      resetChallenge();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#09090b] text-zinc-100">

      {LIVE_ENABLED && SITE_KEY && (
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
          onReady={() => setScriptReady(true)}
          onError={() =>
            setError(
              "Unable to load Cloudflare Turnstile."
            )
          }
        />
      )}

      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">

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

          <Link
            href="/"
            className="text-sm text-zinc-400 hover:text-white"
          >
            Playground
          </Link>

        </div>
      </header>

      <section className="mx-auto max-w-xl px-6 py-16">

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-6 sm:p-8">

          <p className="text-xs font-medium uppercase tracking-widest text-zinc-500">
            Access Security
          </p>

          <h1 className="mt-3 text-3xl font-semibold tracking-tight">
            {verified
              ? "Access verified"
              : "Verify your access"}
          </h1>

          <p className="mt-3 leading-relaxed text-zinc-400">
            Secure, anonymous access to Arqivo AI.
            No account or payment required.
          </p>

          {!LIVE_ENABLED ? (
            <div className="mt-6 rounded-xl border border-zinc-700 bg-zinc-950 p-4 text-sm text-zinc-400">
              Public visitor verification is
              not enabled yet. This feature is
              currently being tested locally.
            </div>
          ) : checking ? (
            <p className="mt-6 text-sm text-zinc-400">
              Checking your session...
            </p>
          ) : verified ? (
            <div className="mt-6 space-y-4">

              <div className="rounded-xl border border-emerald-900 bg-emerald-950/30 p-4">
                <p className="font-medium text-emerald-300">
                  Visitor verification successful
                </p>

                <p className="mt-2 text-sm text-zinc-400">
                  Your anonymous session is active.
                </p>

                {expiresAt !== null && (
                  <p className="mt-3 text-xs text-zinc-500">
                    Expires:{" "}
                    {new Date(
                      expiresAt * 1000
                    ).toLocaleString()}
                  </p>
                )}
              </div>

              <Link
                    href="/#chat"
                    className="block rounded-xl bg-white px-5 py-3 text-center text-sm font-medium text-black"
                >
                Open AI Chat
                </Link>

              <Link
                href="/"
                className="block rounded-xl bg-white px-5 py-3 text-center text-sm font-medium text-black"
              >
                Open Arqivo Workspace
              </Link>

              <Link
                href="/#evaluation"
                className="block rounded-xl border border-zinc-700 px-5 py-3 text-center text-sm"
              >
                Open Evaluation Lab
              </Link>

            </div>
          ) : !SITE_KEY ? (
            <div className="mt-6 rounded-xl border border-red-900 bg-red-950/30 p-4 text-sm text-red-300">
              Turnstile site key is missing.
              Check your local environment variables.
            </div>
          ) : (
            <div className="mt-6 space-y-4">

              {!scriptReady && (
                <p className="text-sm text-zinc-400">
                  Loading verification challenge...
                </p>
              )}

              <div
                ref={container}
                className="min-h-[65px]"
              />

              <label className="flex items-start gap-3 text-sm text-zinc-300">
                <input
                    type="checkbox"
                    checked={acceptedUse}
                    disabled={busy}
                    onChange={event =>
                    setAcceptedUse(event.target.checked)
                    }
                    className="mt-1"
                />

                <span>
                    I acknowledge the{" "}

                    <Link
                    href="/responsible-ai"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                    >
                    acceptable-use and privacy notice
                    </Link>

                    {" "}and agree to use Arqivo responsibly.
                </span>
              </label>

              <button
                type="button"
                onClick={() =>
                  void verifyVisitor()
                }
                disabled={!token ||
                    !acceptedUse ||
                    busy
                }
                className="w-full rounded-xl bg-white px-5 py-3 text-sm font-medium text-black transition hover:bg-zinc-200 disabled:opacity-40"
              >
                {busy
                  ? "Verifying..."
                  : "Verify and continue"}
              </button>

              <button
                type="button"
                disabled={busy || !scriptReady}
                onClick={() => {
                  setError("");
                  resetChallenge();
                }}
                className="w-full rounded-xl border border-zinc-700 px-5 py-3 text-sm text-zinc-400 disabled:opacity-40"
              >
                Reset challenge
              </button>

            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-900 bg-red-950/30 p-4 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          <div className="mt-8 space-y-3 border-t border-zinc-800 pt-5 text-xs leading-relaxed text-zinc-500">

            <p>
              Protected by Cloudflare Turnstile.
            </p>

            <p>
              Sessions use cryptographically signed
              anonymous identifiers and expire
              after 24 hours.
            </p>

            <p>
              Public AI requests are subject to daily
                usage limits and cooldown restrictions.
            </p>

          </div>

        </div>

        <footer className="mt-8 text-center text-xs text-zinc-600">
          Arqivo AI · Visitor Security · Development Preview
        </footer>

      </section>
    </main>
  );
}
