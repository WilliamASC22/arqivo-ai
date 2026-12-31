"use client";

import { useRef, useState } from "react";
import Link from "next/link";

type Mode = "evaluation" | "governance";

type Check = {
  name: string;
  passed: boolean;
  detail: string;
};

type Sample = {
  model: string;
  answer: string;
  latencyMs: number;
  tokens: number | null;
  error?: string;
};

type EvaluationResult = {
  success: boolean;
  requestId: string;
  action: string;
  timestamp: string;
  durationMs: number;
  checks: Check[];
  passed: number;
  total: number;
  providerCalls?: number;
  attemptedModels?: number;
  samples?: Sample[];
  expected?: string;
  fixture?: {
    id: string;
    prompt: string;
    expected: string;
  };
  sources?: {
    id: string;
    title: string;
    label: string;
    score: number;
    text: string;
  }[];
  agent?: unknown;
};

type Governance = {
  success: boolean;
  day: string;
  enabled: boolean;
  validReview: boolean;
  expires: string;
  approved: string[];
  budget: {
    calls: number;
    estimatedNeurons: number;
  };
  usage: {
    calls: number;
    estimatedNeurons: number;
  };
  stops: {
    model: string;
    code: number;
  }[];
};

const MODELS = [
  {
    key: "gemma",
    name: "Gemma 4 26B",
  },
  {
    key: "llama",
    name: "Llama 3.3 70B",
  },
  {
    key: "qwen",
    name: "Qwen 2.5 Coder 32B",
  },
];

function Meter({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number;
}) {
  return (
    <div className="aq-governance-meter">
      <div>
        <strong>{label}</strong>
        <span>
          {used.toLocaleString()} / {limit.toLocaleString()}
        </span>
      </div>

      <progress
        value={Math.min(used, limit)}
        max={limit}
        aria-label={label}
      />

      <small>
        {Math.max(0, limit - used).toLocaleString()}
        {" remaining"}
      </small>
    </div>
  );
}

export default function ReleaseTools({
  mode,
  verified,
  disabled,
}: {
  mode: Mode;
  verified: boolean | null;
  disabled: boolean;
}) {
  const [fixture, setFixture] =
    useState("arithmetic");

  const [first, setFirst] =
    useState("gemma");

  const [second, setSecond] =
    useState("llama");

  const [result, setResult] =
    useState<EvaluationResult | null>(null);

  const [governance, setGovernance] =
    useState<Governance | null>(null);

  const [running, setRunning] =
    useState(false);

  const [error, setError] =
    useState("");

  const lock = useRef(false);

  const blocked =
    running ||
    disabled ||
    verified !== true;

  async function evaluate(
    action: "offline" | "compare" | "rag" | "agent"
  ) {
    if (blocked || lock.current) return;

    lock.current = true;

    setRunning(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch(
        "/api/workspace/evaluation",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            action,
            fixture,
            first,
            second,
          }),

          cache: "no-store",
          signal: AbortSignal.timeout(55000),
        }
      );

      const data = await response.json();

      if (
        !response.ok ||
        data.success !== true
      ) {
        throw new Error(
          data.error ??
          `Evaluation failed (${response.status}).`
        );
      }

      setResult(data as EvaluationResult);

    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Evaluation failed."
      );

    } finally {
      setRunning(false);
      lock.current = false;
    }
  }

  async function refreshGovernance() {
    if (lock.current) return;

    lock.current = true;

    setRunning(true);
    setError("");
    setGovernance(null);

    try {
      const response = await fetch(
        "/api/workspace/governance",
        {
          cache: "no-store",
          signal: AbortSignal.timeout(10000),
        }
      );

      const data = await response.json();

      if (
        !response.ok ||
        data.success !== true
      ) {
        throw new Error(
          data.error ??
          "Governance status unavailable."
        );
      }

      setGovernance(data as Governance);

    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Could not retrieve governance status."
      );

    } finally {
      setRunning(false);
      lock.current = false;
    }
  }

  function exportReport() {
    if (!result) return;

    const blob = new Blob(
      [JSON.stringify(result, null, 2)],

      {
        type: "application/json",
      }
    );

    const url =
      URL.createObjectURL(blob);

    const anchor =
      document.createElement("a");

    anchor.href = url;

    anchor.download =
      `arqivo-evaluation-${result.requestId}.json`;

    anchor.click();

    window.setTimeout(
      () => URL.revokeObjectURL(url),
      1000
    );
  }

  if (mode === "governance") {
    return (
      <div className="aq-intel aq-release">
        <section className="aq-card aq-fields">
          <h2>Cost and provider governance</h2>

          <p>
            Review live application-level
            reservations, model approvals
            and provider suspensions.
          </p>

          <p className="aq-muted">
            Estimates are not provider
            billing measurements. Check
            your actual Cloudflare plan
            and usage separately.
          </p>

          <button
            className="aq-button"
            disabled={running}
            onClick={() =>
              void refreshGovernance()
            }
          >
            {running
              ? "Refreshing…"
              : "Refresh governance status"}
          </button>

          {error && (
            <p className="aq-alert" role="alert">
              {error}
            </p>
          )}
        </section>

        {governance && (
          <>
            <section className="aq-card">
              <h2>Provider policy</h2>

              <dl className="aq-infra">
                <dt>Master inference policy</dt>
                <dd>
                  {governance.enabled
                    ? "Enabled"
                    : "Disabled"}
                </dd>

                <dt>Review valid</dt>
                <dd>
                  {governance.validReview
                    ? "Yes"
                    : "No"}
                </dd>

                <dt>Review expires at UTC midnight</dt>
                <dd>
                  {governance.expires || "Not set"}
                </dd>

                <dt>Approved models</dt>
                <dd>
                  {governance.approved.length}
                </dd>
              </dl>
            </section>

            <section className="aq-card">
              <h2>Daily compute reservations</h2>

              <p className="aq-muted">
                UTC day: {governance.day}
              </p>

              <Meter
                label="Provider attempts"
                used={governance.usage.calls}
                limit={governance.budget.calls}
              />

              <Meter
                label="Estimated Neuron reserves"
                used={governance.usage.estimatedNeurons}
                limit={governance.budget.estimatedNeurons}
              />

              <p className="aq-muted">
                Failed provider attempts may
                still consume reservations.
                These values cover this Worker,
                not the entire Cloudflare account.
              </p>
            </section>

            <section className="aq-card">
              <h2>Approved model registry</h2>

              {governance.approved.length
                ? governance.approved.map(id => (
                    <div className="aq-doc" key={id}>
                      <code className="aq-model-id">
                        {id}
                      </code>
                    </div>
                  ))
                : <p>No models approved.</p>}
            </section>

            <section className="aq-card">
              <h2>Provider circuit breakers</h2>

              {governance.stops.length
                ? governance.stops.map(stop => (
                    <p
                      className="aq-alert"
                      key={stop.model}
                    >
                      {stop.model === "*"
                        ? "All inference"
                        : stop.model}

                      {" · Provider error "}
                      {stop.code}
                    </p>
                  ))
                : (
                    <p>
                      No provider suspensions
                      recorded for this UTC day.
                    </p>
                  )}
            </section>
          </>
        )}

        <section className="aq-card">
          <h2>Provider documentation</h2>

          <a
            className="aq-research-link"
            href="https://developers.cloudflare.com/workers-ai/platform/pricing/"
            target="_blank"
            rel="noopener noreferrer"
          >
            Workers AI pricing
          </a>

          <p>
            Policy changes are managed by
            the project maintainer, not
            public visitors.
          </p>

          <Link href="/responsible-ai">
            Responsible AI and privacy
          </Link>
        </section>
      </div>
    );
  }

  return (
    <div className="aq-intel aq-release">
      <div className="aq-notice">
        <span>
          {verified
            ? "Verified visitor · Live benchmarks use shared quotas."
            : "Verify visitor access to run evaluations."}
        </span>

        {!verified && (
          <Link href="/verify">
            Verify access
          </Link>
        )}
      </div>

      <section className="aq-card aq-fields">
        <h2>Evaluation Lab</h2>

        <p>
          Evaluate model behavior, retrieval
          accuracy, deterministic tools and
          sequential execution using controlled
          test fixtures.
        </p>

        <button
          className="aq-button"
          disabled={blocked}
          onClick={() =>
            void evaluate("offline")
          }
        >
          Run offline regression suite
        </button>

        <small>
          No provider calls or inference
          reservations are used by the
          offline regression suite.
        </small>
      </section>

      <section className="aq-card aq-fields">
        <h2>Model comparison</h2>

        <label>
          Benchmark fixture

          <select
            value={fixture}
            disabled={running}
            onChange={event =>
              setFixture(event.target.value)
            }
          >
            <option value="arithmetic">
              Arithmetic
            </option>

            <option value="programming">
              JavaScript reasoning
            </option>

            <option value="extraction">
              Information extraction
            </option>
          </select>
        </label>

        <div className="aq-workflow-stages">
          <label>
            Model A

            <select
              value={first}
              disabled={running}
              onChange={event =>
                setFirst(event.target.value)
              }
            >
              {MODELS.map(model => (
                <option
                  value={model.key}
                  key={model.key}
                >
                  {model.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Model B

            <select
              value={second}
              disabled={running}
              onChange={event =>
                setSecond(event.target.value)
              }
            >
              {MODELS.map(model => (
                <option
                  value={model.key}
                  key={model.key}
                >
                  {model.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          className="aq-primary"
          disabled={
            blocked ||
            first === second
          }
          onClick={() =>
            void evaluate("compare")
          }
        >
          Compare models
        </button>

        <small>
          One reservation, up to two
          provider calls. Models receive
          the same test input.
        </small>
      </section>

      <section className="aq-card aq-fields">
        <h2>Retrieval and agent evaluation</h2>

        <button
          className="aq-button"
          disabled={blocked}
          onClick={() =>
            void evaluate("rag")
          }
        >
          Evaluate RAG pipeline
        </button>

        <small>
          Real embeddings, retrieval ranking,
          answer scoring and citation checking.
        </small>

        <button
          className="aq-button"
          disabled={blocked}
          onClick={() =>
            void evaluate("agent")
          }
        >
          Evaluate agent pipeline
        </button>

        <small>
          Actual planner, tool executor
          and synthesis pipeline.
        </small>
      </section>

      {running && (
        <p className="aq-notice" role="status">
          Running evaluation…
        </p>
      )}

      {error && (
        <p className="aq-alert" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          <section className="aq-card">
            <div className="aq-result-head">
              <h2>Evaluation report</h2>

              <button
                className="aq-button"
                onClick={exportReport}
              >
                Export JSON
              </button>
            </div>

            <div className="aq-card-grid">
              <div className="aq-stat-tile">
                <small>Checks passed</small>

                <h2>
                  {result.passed}/{result.total}
                </h2>
              </div>

              <div className="aq-stat-tile">
                <small>Check pass rate</small>

                <h2>
                  {result.total
                    ? Math.round(
                        result.passed /
                        result.total * 100
                      )
                    : 0}
                  %
                </h2>
              </div>

              <div className="aq-stat-tile">
                <small>Total duration</small>

                <h2>
                  {result.durationMs} ms
                </h2>
              </div>
            </div>

            <p className="aq-muted">
              {result.action} · {result.timestamp}
            </p>

            {result.checks.map(
              (check, index) => (
                <div
                  className="aq-eval-check"
                  key={index}
                >
                  <span
                    className={
                      check.passed
                        ? "aq-eval-pass"
                        : "aq-eval-fail"
                    }
                  >
                    {check.passed
                      ? "PASS"
                      : "FAIL"}
                  </span>

                  <div>
                    <strong>
                      {check.name}
                    </strong>

                    <small>
                      {check.detail}
                    </small>
                  </div>
                </div>
              )
            )}

            <small>
              Pass rate refers only to
              these specific checks, not
              general model accuracy.
            </small>
          </section>

          {result.fixture && (
            <section className="aq-card">
              <h2>Test input</h2>

              <p>{result.fixture.prompt}</p>

              <p>
                Expected: {result.fixture.expected}
              </p>
            </section>
          )}

          {!!result.samples?.length && (
            <section className="aq-card">
              <h2>Measured model results</h2>

              {result.samples.map(
                (sample, index) => (
                  <article
                    className="aq-source"
                    key={index}
                  >
                    <strong>
                      {sample.model}
                    </strong>

                    <p>
                      Latency: {sample.latencyMs} ms
                      {" · Tokens: "}
                      {sample.tokens ?? "Not reported"}
                    </p>

                    <pre className="aq-passage">
                      {sample.error || sample.answer}
                    </pre>
                  </article>
                )
              )}
            </section>
          )}

          {!!result.sources?.length && (
            <section className="aq-card">
              <h2>Retrieved evidence</h2>

              {result.sources.map(source => (
                <article
                  className="aq-source"
                  key={source.id}
                >
                  <strong>
                    [{source.label}] {source.title}
                  </strong>

                  <small>
                    Similarity: {source.score.toFixed(3)}
                  </small>

                  <p>{source.text}</p>
                </article>
              ))}
            </section>
          )}

          {result.agent !== undefined && (
            <section className="aq-card">
              <h2>Agent execution details</h2>

              <pre className="aq-passage">
                {JSON.stringify(
                  result.agent,
                  null,
                  2
                )}
              </pre>
            </section>
          )}
        </>
      )}

      <p className="aq-muted">
        Reports are generated from actual
        execution. Export important results
        before navigating away.
      </p>
    </div>
  );
}