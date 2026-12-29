"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

import Link from "next/link";

import MessageMarkdown from "./message-markdown";

import {
  prepareImage,
  prepareAudio,
  extractDocument,
} from "../lib/media";

import {
  analyzeCsv,
  analyticsSummary,
  type Dataset,
} from "../lib/analytics";

/* ========================================
   TYPES
   ======================================== */

export type ProductivityMode =
  | "vision"
  | "documents"
  | "audio"
  | "research"
  | "code"
  | "writing"
  | "study"
  | "analytics"
  | "workflow";

type Stage = {
  name: string;
  status: "success" | "error";
  ms: number;
};

type Source = {
  label: string;
  title: string;
  url: string;
  excerpt: string;
};

type Result = {
  success?: boolean;
  error?: string;
  answer?: string;
  audio?: string;
  model?: string;
  requestId?: string;
  stages?: Stage[];
  providerCalls?: number;
  auditSaved?: boolean;
  sources?: Source[];
  warnings?: string[];

  outputs?: {
    operation: string;
    output: string;
  }[];
};

const OPERATIONS = [
  {
    key: "summarize",
    label: "Summarize",
  },
  {
    key: "improve",
    label: "Improve clarity",
  },
  {
    key: "review",
    label: "Review and critique",
  },
  {
    key: "extract",
    label: "Extract action items",
  },
  {
    key: "study",
    label: "Create study guide",
  },
];

const WORKFLOW_KEY =
  "arqivo.workflow.v1";

/* ========================================
   WORKSPACE CONFIGURATION
   ======================================== */

const CONFIG: Record<
  ProductivityMode,
  {
    title: string;
    description: string;
    placeholder: string;
    button: string;
  }
> = {
  vision: {
    title: "Image understanding",

    description:
      "Analyze an image, ask visual questions or extract visible text.",

    placeholder:
      "Describe the important details in this image.",

    button:
      "Analyze image",
  },

  documents: {
    title: "Document intelligence",

    description:
      "Extract document text locally and request a grounded analysis.",

    placeholder:
      "Summarize the document and identify the key points.",

    button:
      "Analyze document",
  },

  audio: {
    title: "Audio intelligence",

    description:
      "Convert short audio clips to text or generate spoken audio.",

    placeholder:
      "Enter text to convert to speech.",

    button:
      "Process audio",
  },

  research: {
    title: "Research assistant",

    description:
      "Retrieve real Wikipedia search excerpts and generate a source-grounded overview.",

    placeholder:
      "Retrieval-augmented generation",

    button:
      "Research topic",
  },

  code: {
    title: "Coding assistant",

    description:
      "Generate, explain, debug and review software with the coding model.",

    placeholder:
      "Review this TypeScript function and explain its problems.",

    button:
      "Run coding assistant",
  },

  writing: {
    title: "Writing assistant",

    description:
      "Draft, revise and improve writing for a specified audience.",

    placeholder:
      "Write a concise professional project introduction.",

    button:
      "Generate writing",
  },

  study: {
    title: "Study assistant",

    description:
      "Create explanations, practice questions, flashcards and study guides.",

    placeholder:
      "Explain binary search and provide three practice questions.",

    button:
      "Generate study material",
  },

  analytics: {
    title: "Data analytics",

    description:
      "Calculate statistics locally and optionally request an AI interpretation.",

    placeholder:
      "Explain the important trends and limitations in these statistics.",

    button:
      "Interpret statistics",
  },

  workflow: {
    title: "Workflow builder",

    description:
      "Configure two sequential AI operations and save the configuration for reuse.",

    placeholder:
      "Keep the final result concise and professional.",

    button:
      "Execute workflow",
  },
};

const EXAMPLES: Partial<
  Record<
    ProductivityMode,
    {
      prompt: string;
      content: string;
    }
  >
> = {
  documents: {
    prompt:
      "Summarize this document and identify the action items.",

    content:
      "Project Arqivo will introduce a unified dashboard in January. The engineering team must complete automated tests before deployment. The documentation team will prepare a user guide and architecture overview.",
  },

  research: {
    prompt:
      "Retrieval-augmented generation",

    content: "",
  },

  code: {
    prompt:
      "Find the bug, explain it and provide corrected TypeScript.",

    content:
      "function average(values: number[]): number {\n  return values.reduce((a, b) => a + b, 0) / values.length;\n}",
  },

  writing: {
    prompt:
      "Rewrite this paragraph for a professional software engineering portfolio.",

    content:
      "I made an AI website that uses multiple models and can answer questions, generate images, search documents and run agents.",
  },

  study: {
    prompt:
      "Explain cosine similarity for a beginner. Include an example and three quiz questions with answers.",

    content: "",
  },

  analytics: {
    prompt:
      "Interpret the statistics and identify any limitations.",

    content:
      "month,revenue,expenses\nJanuary,1200,800\nFebruary,1500,900\nMarch,1800,1000\nApril,2100,1100",
  },

  workflow: {
    prompt:
      "Create a concise professional result.",

    content:
      "Arqivo is a unified AI application. The project includes a Next.js frontend, Cloudflare Workers AI, D1 usage records, model routing, image generation, semantic retrieval, and agentic workflows.",
  },
};

const byteLength = (value: string) =>
  new TextEncoder().encode(value).length;

const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong.";

const formatted = (number: number) =>
  new Intl.NumberFormat(
    "en-US",
    {
      maximumFractionDigits: 3,
    }
  ).format(number);

/* ========================================
   MAIN COMPONENT
   ======================================== */

export default function Productivity({
  mode,
  verified,
  disabled,
}: {
  mode: ProductivityMode;
  verified: boolean | null;
  disabled: boolean;
}) {
  const config = CONFIG[mode];

  const [prompt, setPrompt] =
    useState("");

  const [content, setContent] =
    useState("");

  const [media, setMedia] =
    useState("");

  const [preview, setPreview] =
    useState("");

  const [fileName, setFileName] =
    useState("");

  const [duration, setDuration] =
    useState(0);

  const [visionMode, setVisionMode] =
    useState<"vision" | "ocr">(
      "vision"
    );

  const [audioMode, setAudioMode] =
    useState<"transcribe" | "speak">(
      "transcribe"
    );

  const [voice, setVoice] =
    useState("luna");

  const [steps, setSteps] =
    useState<string[]>([
      "summarize",
      "improve",
    ]);

  const [dataset, setDataset] =
    useState<Dataset | null>(
      null
    );

  const [result, setResult] =
    useState<Result | null>(
      null
    );

  const [loading, setLoading] =
    useState(false);

  const [preparing, setPreparing] =
    useState(false);

  const [error, setError] =
    useState("");

  const [notice, setNotice] =
    useState("");

  const request =
    useRef<AbortController | null>(
      null
    );

  const lock =
    useRef(false);

  const blocked =
    verified !== true ||
    disabled ||
    loading ||
    preparing;

  const localBlocked =
    loading || preparing;

  useEffect(() => {
    return () => {
      request.current?.abort();
    };
  }, []);

  /* ======================================
     FILE IMPORT
     ====================================== */

  async function importFile(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file =
      event.target.files?.[0];

    event.target.value = "";

    if (
      !file ||
      lock.current
    ) {
      return;
    }

    lock.current = true;

    setPreparing(true);
    setError("");
    setNotice("");
    setResult(null);
    setMedia("");
    setPreview("");
    setFileName("");
    setDuration(0);
    setDataset(null);

    try {
      if (
        mode === "vision"
      ) {
        const image =
          await prepareImage(file);

        setMedia(
          image.media
        );

        setPreview(
          image.preview
        );

        setNotice(
          "Image prepared locally as a compressed JPEG."
        );
      } else if (
        mode === "audio"
      ) {
        const audio =
          await prepareAudio(file);

        setMedia(
          audio.media
        );

        setDuration(
          audio.duration
        );

        setNotice(
          "Audio normalized to 16 kHz mono PCM."
        );
      } else if (
        mode === "analytics"
      ) {
        if (
          !/\.csv$/i.test(file.name) ||
          file.size > 100_000
        ) {
          throw new Error(
            "Choose a CSV file up to 100 KB."
          );
        }

        const text =
          await file.text();

        const calculated =
          analyzeCsv(text);

        setContent(text);
        setDataset(calculated);

        setNotice(
          "CSV imported and analyzed locally."
        );
      } else {
        const document =
          await extractDocument(file);

        setContent(
          document.text
        );

        setNotice(
          document.notice
        );
      }

      setFileName(
        file.name
      );
    } catch (error) {
      setError(
        errorMessage(error)
      );
    } finally {
      setPreparing(false);

      lock.current = false;
    }
  }

  /* ======================================
     LOCAL DATA ANALYSIS
     ====================================== */

  function calculate() {
    setError("");
    setNotice("");
    setResult(null);

    try {
      setDataset(
        analyzeCsv(content)
      );

      setNotice(
        "Statistics calculated locally. No AI quota was used."
      );
    } catch (error) {
      setDataset(null);

      setError(
        errorMessage(error)
      );
    }
  }

  /* ======================================
     REUSABLE WORKFLOW CONFIGURATION
     ====================================== */

  function saveWorkflow() {
    try {
      localStorage.setItem(
        WORKFLOW_KEY,

        JSON.stringify({
          steps,
          prompt,
        })
      );

      setNotice(
        "Workflow configuration saved on this browser."
      );
    } catch {
      setError(
        "Could not save the workflow."
      );
    }
  }

  function loadWorkflow() {
    try {
      const saved = JSON.parse(
        localStorage.getItem(
          WORKFLOW_KEY
        ) ?? "null"
      ) as {
        steps?: unknown;
        prompt?: unknown;
      } | null;

      if (
        !saved ||
        !Array.isArray(saved.steps) ||
        saved.steps.length !== 2 ||
        !saved.steps.every(
          step =>
            OPERATIONS.some(
              item =>
                item.key === step
            )
        ) ||
        typeof saved.prompt !== "string"
      ) {
        throw new Error(
          "No valid saved workflow."
        );
      }

      setSteps(saved.steps);

      setPrompt(
        saved.prompt.slice(0, 1500)
      );

      setNotice(
        "Saved workflow loaded."
      );
    } catch (error) {
      setError(
        errorMessage(error)
      );
    }
  }

  /* ======================================
     SECURE INFERENCE REQUEST
     ====================================== */

  async function run() {
    if (
      blocked ||
      lock.current
    ) {
      return;
    }

    let payload: Record<
      string,
      unknown
    >;

    if (
      mode === "vision"
    ) {
      if (!media) {
        setError(
          "Import an image first."
        );

        return;
      }

      payload = {
        action: visionMode,
        media,
        prompt,
      };
    } else if (
      mode === "audio"
    ) {
      if (
        audioMode === "transcribe"
      ) {
        if (!media) {
          setError(
            "Import an audio clip first."
          );

          return;
        }

        payload = {
          action: "transcribe",
          media,
        };
      } else {
        if (
          !content.trim() ||
          byteLength(content) > 600
        ) {
          setError(
            "Enter speech text up to 600 UTF-8 bytes."
          );

          return;
        }

        payload = {
          action: "speak",
          content,
          voice,
        };
      }
    } else if (
      mode === "analytics"
    ) {
      if (
        !dataset ||
        !dataset.statistics.length
      ) {
        setError(
          "Calculate at least one numeric column first."
        );

        return;
      }

      payload = {
        action: "analytics",

        content:
          analyticsSummary(dataset),

        prompt,
      };
    } else if (
      mode === "workflow"
    ) {
      payload = {
        action: "workflow",
        content,
        prompt,
        steps,
      };
    } else {
      payload = {
        action: mode,

        content:
          mode === "research"
            ? undefined
            : content,

        prompt,
      };
    }

    const requiredContent =
      mode === "documents" ||
      mode === "workflow";

    const requiredPrompt = [
      "research",
      "code",
      "writing",
      "study",
    ].includes(mode);

    if (
      (
        requiredContent &&
        !content.trim()
      ) ||
      (
        requiredPrompt &&
        !prompt.trim()
      ) ||
      (
        typeof payload.content === "string" &&
        byteLength(payload.content) > 12000
      ) ||
      (
        typeof payload.prompt === "string" &&
        byteLength(payload.prompt) >
          (
            mode === "research"
              ? 300
              : 1500
          )
      )
    ) {
      setError(
        "Complete the required fields and stay within the displayed size limits."
      );

      return;
    }

    lock.current = true;

    setLoading(true);
    setResult(null);
    setError("");
    setNotice("");

    const controller =
      new AbortController();

    request.current =
      controller;

    try {
      const response =
        await fetch(
          "/api/workspace/productivity",

          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(payload),

            cache: "no-store",

            signal:
              controller.signal,
          }
        );

      const data =
        await response.json() as Result;

      setResult(data);

      if (
        !response.ok ||
        data.success !== true
      ) {
        throw new Error(
          data.error ??
            `Request failed (${response.status}).`
        );
      }
    } catch (error) {
      setError(
        controller.signal.aborted
          ? "Request cancelled. Accepted reservations may still count."
          : errorMessage(error)
      );
    } finally {
      setLoading(false);

      lock.current = false;

      request.current = null;
    }
  }

  /* ======================================
     REUSABLE INTERFACE ELEMENTS
     ====================================== */

  const upload = (
    accept: string,
    label: string
  ) => (
    <label>
      {label}

      <input
        type="file"
        accept={accept}
        disabled={localBlocked}
        onChange={event =>
          void importFile(event)
        }
      />
    </label>
  );

  const contentField = (
    label: string,
    limit = 12000,
    rows = 7
  ) => (
    <label>
      {label}

      <textarea
        rows={rows}
        maxLength={limit}
        value={content}
        disabled={localBlocked}
        onChange={event => {
          setContent(
            event.target.value
          );

          setDataset(null);
          setResult(null);
        }}
      />

      <small>
        {byteLength(content)}
        {" / "}
        {limit} UTF-8 bytes
      </small>
    </label>
  );

  const promptField = (
    label: string,
    limit = 1500
  ) => (
    <label>
      {label}

      <textarea
        rows={3}
        maxLength={limit}
        value={prompt}
        placeholder={
          config.placeholder
        }
        disabled={localBlocked}
        onChange={event =>
          setPrompt(
            event.target.value
          )
        }
      />

      <small>
        {byteLength(prompt)}
        {" / "}
        {limit} UTF-8 bytes
      </small>
    </label>
  );

  const runLabel =
    mode === "vision"
      ? visionMode === "ocr"
        ? "Extract visible text"
        : "Analyze image"
      : mode === "audio"
        ? audioMode === "transcribe"
          ? "Transcribe audio"
          : "Generate speech"
        : config.button;

  const missingInput =
    (
      mode === "vision" &&
      !media
    ) ||
    (
      mode === "audio" &&
      (
        audioMode === "transcribe"
          ? !media
          : !content.trim()
      )
    ) ||
    (
      mode === "analytics" &&
      !dataset?.statistics.length
    ) ||
    (
      (
        mode === "documents" ||
        mode === "workflow"
      ) &&
      !content.trim()
    ) ||
    (
      [
        "research",
        "code",
        "writing",
        "study",
      ].includes(mode) &&
      !prompt.trim()
    );

  const maxMean =
    Math.max(
      1,

      ...(
        dataset?.statistics.map(
          item => Math.abs(item.mean)
        ) ?? []
      )
    );

  return (
    <div className="aq-intel aq-productivity">
      {/* ACCESS STATUS */}

      <div className="aq-notice">
        <span>
          {verified === null
            ? "Checking visitor access…"
            : verified
              ? "Verified visitor · Shared public quota and cooldown apply."
              : "Verify visitor access to enable live AI inference."}
        </span>

        {verified === false && (
          <Link href="/verify">
            Verify access
          </Link>
        )}
      </div>

      <p className="aq-muted">
        Use non-confidential content.
        Files are prepared locally;
        submitted content is sent
        to the inference provider.
        Productivity results are not
        automatically saved.
      </p>

      {error && (
        <p
          className="aq-alert"
          role="alert"
        >
          {error}
        </p>
      )}

      {notice && (
        <p
          className="aq-notice"
          role="status"
        >
          {notice}
        </p>
      )}

      {preparing && (
        <p role="status">
          Preparing file locally…
        </p>
      )}

      <section className="aq-card aq-fields">
        <h2>
          {config.title}
        </h2>

        <p>
          {config.description}
        </p>

        {EXAMPLES[mode] && (
          <button
            className="aq-button"
            disabled={localBlocked}
            onClick={() => {
              const example =
                EXAMPLES[mode];

              if (example) {
                setPrompt(
                  example.prompt
                );

                setContent(
                  example.content
                );

                setResult(null);
                setDataset(null);
                setFileName("");
                setNotice("");
                setError("");
              }
            }}
          >
            Load example
          </button>
        )}

        {/* VISION */}

        {mode === "vision" && (
          <>
            <label>
              Analysis mode

              <select
                value={visionMode}
                disabled={localBlocked}
                onChange={event => {
                  setVisionMode(
                    event.target.value as
                      "vision" | "ocr"
                  );

                  setResult(null);
                }}
              >
                <option value="vision">
                  Visual understanding
                </option>

                <option value="ocr">
                  OCR — extract visible text
                </option>
              </select>
            </label>

            {upload(
              "image/jpeg,image/png,image/webp",
              "Upload image"
            )}

            {preview && (
              <div className="aq-media-preview">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={preview}
                  alt="Uploaded image preview"
                />
              </div>
            )}

            {visionMode === "vision" &&
              promptField(
                "Question about the image (optional)"
              )}

            <small>
              Maximum processed resolution:
              1024 × 1024.
              OCR is AI-assisted and may
              misread small or unclear text.
            </small>
          </>
        )}

        {/* DOCUMENTS */}

        {mode === "documents" && (
          <>
            {upload(
              ".pdf,.txt,.md,.csv,.json,.log",
              "Import document"
            )}

            {contentField(
              "Extracted or pasted document text"
            )}

            {promptField(
              "Analysis instructions (optional)"
            )}

            <small>
              PDF extraction reads up to
              five pages and 12000 UTF-8 bytes.
              Scanned PDFs require a screenshot
              and the Vision OCR workspace.
            </small>
          </>
        )}

        {/* AUDIO */}

        {mode === "audio" && (
          <>
            <label>
              Audio operation

              <select
                value={audioMode}
                disabled={localBlocked}
                onChange={event => {
                  setAudioMode(
                    event.target.value as
                      "transcribe" | "speak"
                  );

                  setResult(null);
                }}
              >
                <option value="transcribe">
                  Speech to text
                </option>

                <option value="speak">
                  Text to speech
                </option>
              </select>
            </label>

            {audioMode === "transcribe" ? (
              <>
                {upload(
                  "audio/*,.mp3,.wav,.m4a",
                  "Import audio clip"
                )}

                {duration > 0 && (
                  <p>
                    Prepared audio:{" "}
                    {duration.toFixed(2)}
                    {" seconds"}
                  </p>
                )}

                <small>
                  Maximum clip duration:
                  20 seconds. The browser
                  must support the file codec.
                </small>
              </>
            ) : (
              <>
                {contentField(
                  "Text to speak",
                  600,
                  5
                )}

                <label>
                  Voice

                  <select
                    value={voice}
                    disabled={localBlocked}
                    onChange={event =>
                      setVoice(
                        event.target.value
                      )
                    }
                  >
                    {[
                      "luna",
                      "orion",
                      "athena",
                      "zeus",
                    ].map(name => (
                      <option
                        key={name}
                        value={name}
                      >
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
          </>
        )}

        {/* RESEARCH */}

        {mode === "research" && (
          <>
            {promptField(
              "Research topic or search keywords",
              300
            )}

            <p className="aq-muted">
              Source: English Wikipedia.
              This workspace synthesizes
              search excerpts, not complete
              articles or general web searches.
            </p>
          </>
        )}

        {/* CODE, WRITING AND STUDY */}

        {(
          mode === "code" ||
          mode === "writing" ||
          mode === "study"
        ) && (
          <>
            {promptField(
              "What would you like the assistant to do?"
            )}

            {mode !== "code" &&
              upload(
                ".pdf,.txt,.md,.csv,.json,.log",
                "Import reference material (optional)"
              )}

            {contentField(
              mode === "code"
                ? "Code or error details (optional)"
                : "Reference material (optional)"
            )}

            {mode === "code" && (
              <p className="aq-muted">
                Code is analyzed as text.
                It is not executed or tested
                inside this application.
              </p>
            )}
          </>
        )}

        {/* ANALYTICS */}

        {mode === "analytics" && (
          <>
            {upload(
              ".csv,text/csv",
              "Import CSV dataset"
            )}

            <label>
              CSV data

              <textarea
                rows={8}
                maxLength={100000}
                value={content}
                disabled={localBlocked}
                onChange={event => {
                  setContent(
                    event.target.value
                  );

                  setDataset(null);
                  setResult(null);
                }}
                placeholder={
                  "month,revenue,expenses\nJanuary,1200,800"
                }
              />
            </label>

            <button
              className="aq-button"
              disabled={
                localBlocked ||
                !content.trim()
              }
              onClick={calculate}
            >
              Calculate statistics locally
            </button>

            <small>
              Up to 1000 data rows and
              20 columns. Local calculations
              do not require visitor verification.
            </small>

            {promptField(
              "AI interpretation instructions (optional)"
            )}
          </>
        )}

        {/* WORKFLOWS */}

        {mode === "workflow" && (
          <>
            <div className="aq-workflow-stages">
              {steps.map(
                (step, index) => (
                  <label key={index}>
                    Stage {index + 1}

                    <select
                      value={step}
                      disabled={localBlocked}
                      onChange={event =>
                        setSteps(old =>
                          old.map(
                            (value, i) =>
                              i === index
                                ? event.target.value
                                : value
                          )
                        )
                      }
                    >
                      {OPERATIONS.map(
                        item => (
                          <option
                            key={item.key}
                            value={item.key}
                          >
                            {item.label}
                          </option>
                        )
                      )}
                    </select>
                  </label>
                )
              )}
            </div>

            {upload(
              ".pdf,.txt,.md,.csv,.json,.log",
              "Import workflow input (optional)"
            )}

            {contentField(
              "Workflow input"
            )}

            {promptField(
              "Additional requirements (optional)"
            )}

            <div className="aq-actions">
              <button
                className="aq-button"
                disabled={localBlocked}
                onClick={saveWorkflow}
              >
                Save workflow
              </button>

              <button
                className="aq-button"
                disabled={localBlocked}
                onClick={loadWorkflow}
              >
                Load saved workflow
              </button>
            </div>

            <small>
              Saved configurations contain
              stage selections and instructions,
              not uploaded files.
              Workflows run only when
              you request execution.
            </small>
          </>
        )}

        {fileName && (
          <small className="aq-file-label">
            Selected file: {fileName}
          </small>
        )}

        {/* EXECUTION CONTROL */}

        {loading ? (
          <button
            className="aq-button"
            onClick={() =>
              request.current?.abort()
            }
          >
            Cancel request
          </button>
        ) : (
          <button
            className="aq-primary"
            disabled={
              blocked ||
              missingInput
            }
            onClick={() => void run()}
          >
            {runLabel}
          </button>
        )}

        {!verified && (
          <small>
            Live AI generation requires
            visitor verification.
          </small>
        )}
      </section>

      {/* ==================================
          DETERMINISTIC ANALYTICS
          ================================== */}

      {mode === "analytics" &&
        dataset && (
          <>
            <section className="aq-card">
              <h2>
                Dataset overview
              </h2>

              <div className="aq-card-grid">
                <div className="aq-stat-tile">
                  <small>Data rows</small>

                  <h2>
                    {dataset.rows.length}
                  </h2>
                </div>

                <div className="aq-stat-tile">
                  <small>Columns</small>

                  <h2>
                    {dataset.headers.length}
                  </h2>
                </div>

                <div className="aq-stat-tile">
                  <small>Numeric columns</small>

                  <h2>
                    {dataset.statistics.length}
                  </h2>
                </div>

                <div className="aq-stat-tile">
                  <small>Missing numeric values</small>

                  <h2>
                    {dataset.statistics.reduce(
                      (n, item) =>
                        n + item.missing,
                      0
                    )}
                  </h2>
                </div>
              </div>

              <p>
                These statistics were calculated
                with TypeScript, not generated
                by an AI model.
              </p>
            </section>

            <section className="aq-card aq-table">
              <h2>
                Descriptive statistics
              </h2>

              <table>
                <thead>
                  <tr>
                    {[
                      "Column",
                      "Count",
                      "Missing",
                      "Sum",
                      "Mean",
                      "Median",
                      "Min",
                      "Max",
                    ].map(label => (
                      <th key={label}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {dataset.statistics.map(
                    item => (
                      <tr key={item.column}>
                        <td>
                          {item.column}
                        </td>

                        {[
                          item.count,
                          item.missing,
                          item.sum,
                          item.mean,
                          item.median,
                          item.min,
                          item.max,
                        ].map((value, i) => (
                          <td key={i}>
                            {formatted(value)}
                          </td>
                        ))}
                      </tr>
                    )
                  )}
                </tbody>
              </table>

              {!dataset.statistics.length && (
                <p>
                  No fully numeric columns
                  were detected.
                </p>
              )}
            </section>

            {!!dataset.statistics.length && (
              <section className="aq-card">
                <h2>
                  Absolute mean magnitude
                </h2>

                <p>
                  Compare magnitudes only when
                  column units are comparable.
                  Signed means are shown beside
                  the bars.
                </p>

                {dataset.statistics.map(
                  item => (
                    <div
                      className="aq-chart-row"
                      key={item.column}
                    >
                      <div>
                        <span>
                          {item.column}
                        </span>

                        <strong>
                          {formatted(item.mean)}
                        </strong>
                      </div>

                      <div className="aq-chart-track">
                        <div
                          className="aq-chart-bar"
                          style={{
                            width:
                              `${
                                Math.abs(item.mean) /
                                maxMean *
                                100
                              }%`,
                          }}
                        />
                      </div>
                    </div>
                  )
                )}
              </section>
            )}

            <section className="aq-card aq-table">
              <h2>
                Dataset preview
              </h2>

              <table>
                <thead>
                  <tr>
                    {dataset.headers.map(
                      header => (
                        <th key={header}>
                          {header}
                        </th>
                      )
                    )}
                  </tr>
                </thead>

                <tbody>
                  {dataset.rows
                    .slice(0, 10)
                    .map((row, index) => (
                      <tr key={index}>
                        {row.map(
                          (value, i) => (
                            <td key={i}>
                              {value}
                            </td>
                          )
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>

              <p className="aq-muted">
                Showing the first{" "}
                {Math.min(
                  10,
                  dataset.rows.length
                )}
                {" data rows."}
              </p>
            </section>
          </>
        )}

      {/* ==================================
          EXECUTION RESULTS
          ================================== */}

      {loading && (
        <div
          className="aq-card aq-empty"
          role="status"
        >
          Processing your request…
        </div>
      )}

      {result && (
        <>
          {!!result.stages?.length && (
            <section className="aq-card">
              <h2>
                Execution graph
              </h2>

              <ol className="aq-trace">
                {result.stages.map(
                  (stage, i) => (
                    <li key={i}>
                      <span
                        className={
                          `aq-stage-dot ${stage.status}`
                        }
                      >
                        {stage.status ===
                          "success"
                          ? "✓"
                          : "!"}
                      </span>

                      <div>
                        <strong>
                          {stage.name}
                        </strong>

                        <small>
                          {stage.status}
                        </small>
                      </div>

                      <span className="aq-stage-time">
                        {stage.ms} ms
                      </span>
                    </li>
                  )
                )}
              </ol>

              <p className="aq-muted">
                {result.providerCalls ?? 0}
                {" provider calls"}
              </p>

              <code className="aq-model-id">
                {result.model}
              </code>

              <small>
                Request {result.requestId}
              </small>

              {result.auditSaved === false && (
                <p className="aq-alert">
                  The operation completed,
                  but telemetry could not be saved.
                </p>
              )}
            </section>
          )}

          {result.answer && (
            <section className="aq-card">
              <div className="aq-result-head">
                <h2>
                  {mode === "vision" &&
                  visionMode === "ocr"
                    ? "Extracted text"
                    : mode === "audio"
                      ? "Transcript"
                      : "AI result"}
                </h2>

                <button
                  className="aq-button"
                  onClick={() =>
                    void navigator.clipboard
                      .writeText(
                        result.answer!
                      )
                      .then(() =>
                        setNotice(
                          "Result copied."
                        )
                      )
                      .catch(() =>
                        setError(
                          "Could not copy the result."
                        )
                      )
                  }
                >
                  Copy result
                </button>
              </div>

              <MessageMarkdown
                text={result.answer}
              />
            </section>
          )}

          {result.audio &&
            /^data:audio\/mpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(
              result.audio
            ) && (
              <section className="aq-card">
                <h2>
                  Generated speech
                </h2>

                <audio
                  controls
                  src={result.audio}
                />

                <div className="aq-actions">
                  <a
                    className="aq-button"
                    href={result.audio}
                    download="arqivo-speech.mp3"
                  >
                    Download MP3
                  </a>
                </div>
              </section>
            )}

          {!!result.outputs?.length && (
            <section className="aq-card">
              <h2>
                Intermediate workflow outputs
              </h2>

              {result.outputs.map(
                (output, i) => (
                  <details
                    key={i}
                    className="aq-audit-row"
                  >
                    <summary>
                      Stage {i + 1}
                      {" · "}
                      {output.operation}
                    </summary>

                    <MessageMarkdown
                      text={output.output}
                    />
                  </details>
                )
              )}
            </section>
          )}

          {!!result.sources?.length && (
            <section className="aq-card">
              <h2>
                Retrieved research sources
              </h2>

              {result.sources.map(
                source => (
                  <article
                    className="aq-source"
                    key={source.label}
                  >
                    <strong>
                      [{source.label}]
                      {" "}
                      {source.title}
                    </strong>

                    <p>
                      {source.excerpt}
                    </p>

                    <a
                      className="aq-research-link"
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Read Wikipedia article
                    </a>
                  </article>
                )
              )}

              <p className="aq-muted">
                Search excerpts from Wikipedia
                contributors, under{" "}

                <a
                  className="aq-research-link"
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  CC BY-SA 4.0
                </a>

                . Source excerpts may be
                incomplete. Verify claims
                against the original articles.
              </p>
            </section>
          )}

          {result.warnings?.map(
            (warning, i) => (
              <p
                className="aq-alert"
                key={i}
              >
                {warning}
              </p>
            )
          )}
        </>
      )}
    </div>
  );
}