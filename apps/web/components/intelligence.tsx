"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";

import Link from "next/link";

import MessageMarkdown from "./message-markdown";

type Mode =
  | "knowledge"
  | "agents"
  | "case";

type Doc = {
  title: string;
  text: string;
};

type Chunk = Doc & {
  id: string;
  part: number;
  vector: string;
};

type Library = {
  documents: Doc[];
  chunks: Chunk[];
  embeddingModel: string;
};

type Stage = {
  name: string;
  status: "success" | "error";
  ms: number;
};

type Source = Doc & {
  id: string;
  part: number;
  label: string;
  score: number;
};

type Packet = {
  title: string;
  summary: string;
  requestedAction: string;
  includedDocuments: string;
  missingDocuments: string;
  deadline: string;
};

type AuditRun = {
  requestId: string;
  action: string;
  status: string;
  durationMs: number;
  providerCalls: number;
  stagesJson: string;
  createdAt: number;
};

type Result = {
  success?: boolean;
  error?: string;
  requestId?: string;
  stages?: Stage[];
  providerCalls?: number;
  auditSaved?: boolean;
  chunks?: Chunk[];
  embeddingModel?: string;
  sources?: Source[];
  answer?: string;
  warnings?: string[];

  plan?: {
    plan: string;
    tool: string;
    argument: string;
  };

  toolResult?: string;
  review?: string;

  intake?: {
    missing: string[];
    declaredMissing: string;
  };

  deadline?: {
    date: string;
    days: number;
  } | null;

  runs?: AuditRun[];
};

const MODEL =
  "@cf/baai/bge-small-en-v1.5";

const KB_KEY =
  "arqivo.knowledge.v1";

const CASE_KEY =
  "arqivo.case.v1";

const EMPTY: Library = {
  documents: [],
  chunks: [],
  embeddingModel: MODEL,
};

const EMPTY_CASE: Packet = {
  title: "",
  summary: "",
  requestedAction: "",
  includedDocuments: "",
  missingDocuments: "",
  deadline: "",
};

const bytes = (s: string) =>
  new TextEncoder().encode(s).length;

const message = (e: unknown) =>
  e instanceof Error
    ? e.message
    : "Something went wrong.";

const FIELDS: {
  key: keyof Packet;
  label: string;
  max: number;
}[] = [
  {
    key: "title",
    label: "Case title",
    max: 400,
  },
  {
    key: "summary",
    label: "Case summary and relevant facts",
    max: 1800,
  },
  {
    key: "requestedAction",
    label: "Requested action",
    max: 400,
  },
  {
    key: "includedDocuments",
    label: "Included documents",
    max: 400,
  },
  {
    key: "missingDocuments",
    label: "Known missing documents",
    max: 400,
  },
  {
    key: "deadline",
    label: "Known deadline (optional, UTC date)",
    max: 10,
  },
];

/* ========================================
   LOCAL PERSISTENCE
   ======================================== */

function readLibrary(): Library {
  try {
    const data = JSON.parse(
      localStorage.getItem(KB_KEY) ?? "null"
    ) as Library | null;

    if (
      !data ||
      !Array.isArray(data.documents) ||
      !data.documents.every(
        d =>
          d &&
          typeof d.title === "string" &&
          typeof d.text === "string"
      )
    ) {
      return EMPTY;
    }

    const valid =
      data.embeddingModel === MODEL &&
      Array.isArray(data.chunks) &&
      data.chunks.every(
        c =>
          c &&
          typeof c.id === "string" &&
          typeof c.title === "string" &&
          typeof c.text === "string" &&
          typeof c.part === "number" &&
          typeof c.vector === "string" &&
          /^[A-Za-z0-9+/]{512}$/.test(c.vector)
      );

    return {
      documents: data.documents.slice(0, 3),

      chunks: valid
        ? data.chunks.slice(0, 12)
        : [],

      embeddingModel: MODEL,
    };
  } catch {
    return EMPTY;
  }
}

function readPacket(): Packet {
  try {
    const data = JSON.parse(
      localStorage.getItem(CASE_KEY) ?? "null"
    ) as Partial<Packet> | null;

    const packet = {
      ...EMPTY_CASE,
    };

    for (const { key } of FIELDS) {
      if (
        typeof data?.[key] === "string"
      ) {
        packet[key] = data[key];
      }
    }

    return packet;
  } catch {
    return {
      ...EMPTY_CASE,
    };
  }
}

function parseStages(
  raw: string
): Stage[] {
  try {
    const value: unknown =
      JSON.parse(raw);

    return Array.isArray(value)
      ? value
      : [];
  } catch {
    return [];
  }
}

/* ========================================
   EXECUTION GRAPH
   ======================================== */

function Trace({
  stages,
}: {
  stages: Stage[];
}) {
  return (
    <ol className="aq-trace">
      {stages.map((stage, index) => (
        <li key={index}>
          <span
            className={
              `aq-stage-dot ${stage.status}`
            }
            aria-hidden="true"
          >
            {stage.status === "success"
              ? "✓"
              : "!"}
          </span>

          <div>
            <strong>
              {stage.name}
            </strong>

            <small>
              {stage.status === "success"
                ? "Completed"
                : "Failed"}
            </small>
          </div>

          <span className="aq-stage-time">
            {stage.ms} ms
          </span>
        </li>
      ))}
    </ol>
  );
}

/* ========================================
   INTELLIGENCE WORKSPACE
   ======================================== */

export default function Intelligence({
  mode,
  verified,
  disabled,
}: {
  mode: Mode;
  verified: boolean | null;
  disabled: boolean;
}) {
  const [ready, setReady] =
    useState(false);

  const [library, setLibrary] =
    useState<Library>(EMPTY);

  const [packet, setPacket] =
    useState<Packet>(EMPTY_CASE);

  const [title, setTitle] =
    useState("");

  const [document, setDocument] =
    useState("");

  const [question, setQuestion] =
    useState("");

  const [task, setTask] =
    useState("");

  const [reference, setReference] =
    useState("");

  const [running, setRunning] =
    useState(false);

  const [error, setError] =
    useState("");

  const [notice, setNotice] =
    useState("");

  const [result, setResult] =
    useState<Result | null>(null);

  const [runs, setRuns] =
    useState<AuditRun[] | null>(null);

  const controller =
    useRef<AbortController | null>(null);

  const lock = useRef(false);

  useEffect(() => {
    const frame =
      requestAnimationFrame(() => {
        setLibrary(readLibrary());
        setPacket(readPacket());
        setReady(true);
      });

    return () => {
      cancelAnimationFrame(frame);
      controller.current?.abort();
    };
  }, []);

  const blocked =
    !ready ||
    verified !== true ||
    running ||
    disabled;

  const totalBytes =
    library.documents.reduce(
      (n, d) => n + bytes(d.text),
      0
    );

  /* Save knowledge base */

  function saveLibrary(
    next: Library
  ) {
    setLibrary(next);

    try {
      localStorage.setItem(
        KB_KEY,
        JSON.stringify(next)
      );
    } catch {
      setNotice(
        "Browser storage is unavailable. This knowledge base may be lost on refresh."
      );
    }
  }

  function updateDocuments(
    documents: Doc[]
  ) {
    saveLibrary({
      documents,
      chunks: [],
      embeddingModel: MODEL,
    });

    setResult(null);
  }

  /* Add document */

  function addDocument() {
    setError("");
    setNotice("");

    const next = {
      title: title.trim(),
      text: document.trim(),
    };

    if (
      !next.title ||
      !next.text ||
      bytes(next.title) > 100 ||
      totalBytes + bytes(next.text) > 3600 ||
      library.documents.length >= 3
    ) {
      setError(
        "Use a title up to 100 bytes and at most 3 documents totaling 3600 UTF-8 bytes."
      );

      return;
    }

    updateDocuments([
      ...library.documents,
      next,
    ]);

    setTitle("");
    setDocument("");
  }

  /* Import text file */

  async function importFile(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const file =
      event.target.files?.[0];

    event.target.value = "";

    if (!file) return;

    setError("");

    if (
      !/\.(txt|md|csv|json)$/i.test(file.name) ||
      file.size > 3600
    ) {
      setError(
        "Choose a TXT, MD, CSV or JSON file up to 3600 bytes."
      );

      return;
    }

    try {
      setTitle(
        file.name.slice(0, 100)
      );

      setDocument(
        await file.text()
      );
    } catch (e) {
      setError(message(e));
    }
  }

  /* Save structured case packet */

  function savePacket(
    next: Packet
  ) {
    setPacket(next);
    setResult(null);

    try {
      localStorage.setItem(
        CASE_KEY,
        JSON.stringify(next)
      );
    } catch {
      setNotice(
        "Browser storage is unavailable. Copy your case packet before leaving."
      );
    }
  }

  /* Fictional demonstration case */

  function loadSample() {
    savePacket({
      title:
        "Sample equipment reimbursement case",

      summary:
        "An employee submitted a fictional reimbursement request for $240 of office equipment. The receipt lists the purchase date and amount, but the manager's approval has not been provided.",

      requestedAction:
        "Review whether more evidence is needed and draft a response requesting missing records.",

      includedDocuments:
        "Purchase receipt; reimbursement form",

      missingDocuments:
        "Manager approval; applicable reimbursement policy",

      deadline: new Date(
        Date.now() + 7 * 86400000
      )
        .toISOString()
        .slice(0, 10),
    });
  }

  /* ======================================
     SECURE API COMMUNICATION
     ====================================== */

  async function run(
    payload: Record<string, unknown>
  ) {
    if (
      blocked ||
      lock.current
    ) {
      return;
    }

    lock.current = true;

    setRunning(true);
    setError("");
    setNotice("");

    const audit =
      payload.action === "audit";

    if (!audit) {
      setResult(null);
    }

    const abort =
      new AbortController();

    controller.current = abort;

    try {
      const response = await fetch(
        "/api/workspace/intelligence",
        {
          method: "POST",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify(payload),

          cache: "no-store",
          signal: abort.signal,
        }
      );

      const data =
        await response.json() as Result;

      if (!audit) {
        setResult(data);
      }

      if (
        !response.ok ||
        data.success !== true
      ) {
        throw new Error(
          data.error ??
            `Request failed (${response.status}).`
        );
      }

      if (audit) {
        setRuns(
          data.runs ?? []
        );
      }

      if (
        payload.action === "index"
      ) {
        if (
          !Array.isArray(data.chunks) ||
          !data.chunks.length ||
          data.embeddingModel !== MODEL
        ) {
          throw new Error(
            "Invalid knowledge index response."
          );
        }

        saveLibrary({
          documents:
            library.documents,

          chunks:
            data.chunks,

          embeddingModel:
            MODEL,
        });
      }
    } catch (e) {
      setError(
        abort.signal.aborted
          ? "Request cancelled. An accepted reservation may still count."
          : message(e)
      );
    } finally {
      lock.current = false;
      controller.current = null;

      setRunning(false);
    }
  }

  return (
    <div className="aq-intel">
      {/* Visitor access */}

      <div className="aq-notice">
        <span>
          {verified === null
            ? "Checking visitor access…"
            : verified
              ? "Verified visitor · Shared public quota and cooldown apply."
              : "Verify visitor access before indexing or running AI workflows."}
        </span>

        {verified === false && (
          <Link href="/verify">
            Verify access
          </Link>
        )}
      </div>

      <p className="aq-muted">
        Use fictional or non-confidential data.
        Documents and case drafts are saved in
        this browser. Submitted content is sent
        to the inference provider; audit records
        contain execution metadata only.
      </p>

      {error && (
        <p
          className="aq-alert"
          role="alert"
        >
          {error}

          {!verified && (
            <>
              {" "}
              <Link href="/verify">
                Verify access
              </Link>
            </>
          )}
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

      {running && (
        <div
          className="aq-notice"
          role="status"
        >
          Executing workflow…

          <button
            className="aq-button"
            onClick={() =>
              controller.current?.abort()
            }
          >
            Cancel
          </button>
        </div>
      )}

      {/* ==================================
          KNOWLEDGE WORKSPACE
          ================================== */}

      {mode === "knowledge" && (
        <>
          <div className="aq-card aq-fields">
            <h2>
              Knowledge base
            </h2>

            <p>
              Import up to three small text
              documents. Indexing creates
              reusable semantic vectors
              for this browser.
            </p>

            <div className="aq-actions">
              <span className="aq-intel-tag">
                {library.documents.length}/3 documents
              </span>

              <span className="aq-intel-tag">
                {totalBytes}/3600 bytes
              </span>

              <span className="aq-intel-tag">
                {library.chunks.length} indexed passages
              </span>
            </div>

            {library.documents.map(
              (doc, i) => (
                <div
                  className="aq-doc"
                  key={i}
                >
                  <div>
                    <strong>
                      {doc.title}
                    </strong>

                    <small>
                      {bytes(doc.text)} bytes
                    </small>
                  </div>

                  <button
                    className="aq-button"
                    disabled={
                      running || !ready
                    }
                    onClick={() =>
                      updateDocuments(
                        library.documents.filter(
                          (_, j) => i !== j
                        )
                      )
                    }
                  >
                    Remove
                  </button>
                </div>
              )
            )}

            <details>
              <summary>
                View stored documents
              </summary>

              {library.documents.map(
                (doc, i) => (
                  <section key={i}>
                    <h3>
                      {doc.title}
                    </h3>

                    <pre className="aq-passage">
                      {doc.text}
                    </pre>
                  </section>
                )
              )}
            </details>

            <label>
              Import a text file

              <input
                type="file"
                accept=".txt,.md,.csv,.json"
                disabled={!ready || running}
                onChange={e =>
                  void importFile(e)
                }
              />
            </label>

            <label>
              Document title

              <input
                value={title}
                maxLength={100}
                disabled={running}
                onChange={e =>
                  setTitle(e.target.value)
                }
                placeholder="Document title"
              />
            </label>

            <label>
              Document text

              <textarea
                value={document}
                rows={5}
                maxLength={3600}
                disabled={running}
                onChange={e =>
                  setDocument(
                    e.target.value
                  )
                }
                placeholder="Paste document text…"
              />
            </label>

            <div className="aq-actions">
              <button
                className="aq-button"
                disabled={
                  !ready ||
                  running ||
                  !title.trim() ||
                  !document.trim() ||
                  library.documents.length >= 3
                }
                onClick={addDocument}
              >
                Add document
              </button>

              <button
                className="aq-primary"
                disabled={
                  blocked ||
                  !library.documents.length
                }
                onClick={() =>
                  void run({
                    action: "index",

                    documents:
                      library.documents,
                  })
                }
              >
                {library.chunks.length
                  ? "Rebuild index"
                  : "Build vector index"}
              </button>

              <button
                className="aq-button"
                disabled={
                  !ready || running
                }
                onClick={() => {
                  if (
                    confirm(
                      "Delete all local knowledge documents and vectors?"
                    )
                  ) {
                    updateDocuments([]);
                  }
                }}
              >
                Clear knowledge base
              </button>
            </div>

            <small>
              Changing documents invalidates
              the previous index. Rebuild
              before searching.
            </small>

            <code className="aq-model-id">
              {MODEL} · 384 dimensions ·
              compact 8-bit encoding
            </code>
          </div>

          <div className="aq-card aq-fields">
            <h2>
              Semantic search and RAG
            </h2>

            <label>
              Question

              <textarea
                value={question}
                rows={3}
                maxLength={400}
                disabled={running}
                onChange={e =>
                  setQuestion(
                    e.target.value
                  )
                }
                placeholder="Ask something about your documents…"
              />
            </label>

            <div className="aq-actions">
              <button
                className="aq-button"
                disabled={
                  blocked ||
                  !library.chunks.length ||
                  !question.trim()
                }
                onClick={() =>
                  void run({
                    action: "search",
                    question,

                    chunks:
                      library.chunks,
                  })
                }
              >
                Semantic search
              </button>

              <button
                className="aq-primary"
                disabled={
                  blocked ||
                  !library.chunks.length ||
                  !question.trim()
                }
                onClick={() =>
                  void run({
                    action: "ask",
                    question,

                    chunks:
                      library.chunks,
                  })
                }
              >
                Ask knowledge base
              </button>
            </div>

            <small>
              Search returns ranked passages.
              Ask also generates a grounded
              answer. Each action uses
              one public reservation.
            </small>
          </div>
        </>
      )}

      {/* ==================================
          AI AGENTS WORKSPACE
          ================================== */}

      {mode === "agents" && (
        <div className="aq-card aq-fields">
          <h2>
            Multi-agent orchestration
          </h2>

          <p>
            A planner selects an approved
            function, the runtime validates
            and executes it, and a second
            AI agent synthesizes the result.
          </p>

          <div className="aq-intel-pipeline">
            <span>Planner</span>

            <span aria-hidden="true">
              →
            </span>

            <span>Tool executor</span>

            <span aria-hidden="true">
              →
            </span>

            <span>Synthesis</span>
          </div>

          <label>
            Task

            <textarea
              rows={4}
              maxLength={1000}
              disabled={running}
              value={task}
              onChange={e =>
                setTask(e.target.value)
              }
              placeholder="Analyze this reference and count its words."
            />
          </label>

          <label>
            Reference text (optional)

            <textarea
              rows={5}
              maxLength={1800}
              disabled={running}
              value={reference}
              onChange={e =>
                setReference(
                  e.target.value
                )
              }
              placeholder="Provide reference data or an exact YYYY-MM-DD date."
            />
          </label>

          <div className="aq-actions">
            <button
              className="aq-button"
              disabled={running}
              onClick={() => {
                setTask(
                  "Count the words in the reference and summarize its purpose."
                );

                setReference(
                  "Arqivo combines knowledge retrieval with structured agent workflows."
                );

                setResult(null);
              }}
            >
              Load example
            </button>

            <button
              className="aq-primary"
              disabled={
                blocked ||
                !task.trim()
              }
              onClick={() =>
                void run({
                  action: "agent",
                  task,
                  reference,
                })
              }
            >
              Run agents
            </button>
          </div>

          <div className="aq-doc">
            <div>
              <strong>
                word_count
              </strong>

              <small>
                Count words in supplied
                task or reference.
              </small>
            </div>
          </div>

          <div className="aq-doc">
            <div>
              <strong>
                deadline_days
              </strong>

              <small>
                Calculate days until an
                explicitly supplied UTC date.
              </small>
            </div>
          </div>

          <p className="aq-muted">
            Tools are read-only and allowlisted.
            No shell execution, network requests
            or automatic external actions.
          </p>
        </div>
      )}

      {/* ==================================
          CASE INTELLIGENCE WORKSPACE
          ================================== */}

      {mode === "case" && (
        <div className="aq-card aq-fields">
          <h2>
            Case Builder
          </h2>

          <p>
            Prepare a structured case
            packet for evidence review
            and drafting.
          </p>

          <div className="aq-actions">
            <button
              className="aq-button"
              disabled={
                !ready || running
              }
              onClick={loadSample}
            >
              Load sample case
            </button>

            <button
              className="aq-button"
              disabled={
                !ready || running
              }
              onClick={() => {
                if (
                  confirm(
                    "Clear your local case draft?"
                  )
                ) {
                  savePacket({
                    ...EMPTY_CASE,
                  });
                }
              }}
            >
              Clear case
            </button>
          </div>

          {FIELDS.map(
            ({
              key,
              label,
              max,
            }) => (
              <label key={key}>
                {label}

                {key === "title" ||
                key === "deadline" ? (
                  <input
                    type={
                      key === "deadline"
                        ? "date"
                        : "text"
                    }
                    maxLength={max}
                    disabled={running}
                    value={packet[key]}
                    onChange={e =>
                      savePacket({
                        ...packet,

                        [key]:
                          e.target.value,
                      })
                    }
                  />
                ) : (
                  <textarea
                    rows={
                      key === "summary"
                        ? 5
                        : 3
                    }
                    maxLength={max}
                    disabled={running}
                    value={packet[key]}
                    onChange={e =>
                      savePacket({
                        ...packet,

                        [key]:
                          e.target.value,
                      })
                    }
                  />
                )}
              </label>
            )
          )}

          <details>
            <summary>
              Preview case packet
            </summary>

            <pre className="aq-passage">
              {JSON.stringify(
                packet,
                null,
                2
              )}
            </pre>
          </details>

          <div className="aq-actions">
            <button
              className="aq-button"
              disabled={
                !ready || running
              }
              onClick={() =>
                void navigator.clipboard
                  .writeText(
                    JSON.stringify(
                      packet,
                      null,
                      2
                    )
                  )
                  .then(() =>
                    setNotice(
                      "Case packet copied."
                    )
                  )
                  .catch(() =>
                    setError(
                      "Could not copy the packet."
                    )
                  )
              }
            >
              Copy case packet
            </button>

            <button
              className="aq-primary"
              disabled={
                blocked ||
                !packet.title.trim() ||
                !packet.summary.trim()
              }
              onClick={() =>
                void run({
                  action: "case",
                  packet,
                })
              }
            >
              Run case intelligence
            </button>
          </div>

          <p className="aq-muted">
            The workflow reviews evidence
            and drafts suggested next steps.
            It does not verify legal deadlines
            or send a response.
          </p>
        </div>
      )}

      {/* ==================================
          EXECUTION RESULTS
          ================================== */}

      {result && (
        <>
          {!!result.stages?.length && (
            <section className="aq-card">
              <h2>
                Execution graph
              </h2>

              <Trace
                stages={result.stages}
              />

              <p className="aq-muted">
                {result.providerCalls ?? 0}
                {" provider calls · Request "}
                {result.requestId ?? "—"}
              </p>

              {result.auditSaved === false && (
                <p className="aq-alert">
                  The workflow ran, but
                  the audit record could
                  not be saved.
                </p>
              )}
            </section>
          )}

          {result.plan && (
            <section className="aq-card">
              <h2>
                Planner output
              </h2>

              <MessageMarkdown
                text={result.plan.plan}
              />

              <p>
                <strong>
                  Selected tool:
                </strong>
                {" "}
                {result.plan.tool}
              </p>

              <p>
                <strong>
                  Tool argument:
                </strong>
                {" "}
                {result.plan.argument ||
                  "None"}
              </p>

              <p>
                <strong>
                  Tool result:
                </strong>
                {" "}
                {result.toolResult ?? "—"}
              </p>
            </section>
          )}

          {result.intake && (
            <section className="aq-card">
              <h2>
                Case intake and deadline
              </h2>

              <p>
                Blank fields:{" "}
                {result.intake.missing
                  .join(", ") ||
                  "None detected"}
              </p>

              <p>
                Declared missing documents:{" "}
                {result.intake.declaredMissing ||
                  "Not supplied"}
              </p>

              <p>
                Deadline:{" "}
                {result.deadline
                  ? `${result.deadline.date} · ${result.deadline.days} UTC calendar days remaining`
                  : "Not supplied"}
              </p>
            </section>
          )}

          {result.review && (
            <section className="aq-card">
              <h2>
                Risk and evidence review
              </h2>

              <MessageMarkdown
                text={result.review}
              />
            </section>
          )}

          {result.answer && (
            <section className="aq-card">
              <h2>
                {mode === "case"
                  ? "Draft response"
                  : "AI answer"}
              </h2>

              <MessageMarkdown
                text={result.answer}
              />
            </section>
          )}

          {!!result.sources?.length && (
            <section className="aq-card">
              <h2>
                Retrieved source passages
              </h2>

              <p>
                Similarity scores rank
                relevance; they are not
                confidence probabilities.
                Check cited passages
                against the answer.
              </p>

              {result.sources.map(s => (
                <article
                  key={s.id}
                  className="aq-source"
                >
                  <div className="aq-source-head">
                    <strong>
                      [{s.label}] {s.title}
                      {" · Passage "}
                      {s.part}
                    </strong>

                    <span>
                      Similarity{" "}
                      {s.score.toFixed(3)}
                    </span>
                  </div>

                  <p>
                    {s.text}
                  </p>
                </article>
              ))}
            </section>
          )}

          {result.warnings?.map(
            (warning, i) => (
              <p
                key={i}
                className="aq-alert"
              >
                {warning}
              </p>
            )
          )}
        </>
      )}

      {/* ==================================
          EXECUTION AUDIT HISTORY
          ================================== */}

      <section className="aq-card">
        <h2>
          Execution audit
        </h2>

        <p>
          Retrieve metadata for this
          verified visitor session.
          Audit records do not include
          submitted content.
          Re-verification may create
          a new session.
        </p>

        <button
          className="aq-button"
          disabled={blocked}
          onClick={() =>
            void run({
              action: "audit",
            })
          }
        >
          Refresh audit history
        </button>

        {runs && (
          runs.length ? (
            runs.map(row => (
              <details
                className="aq-audit-row"
                key={row.requestId}
              >
                <summary>
                  {row.action}
                  {" · "}
                  {row.status}
                  {" · "}
                  {row.durationMs} ms
                  {" · "}
                  {new Date(
                    row.createdAt
                  ).toLocaleString()}
                </summary>

                <p>
                  Request {row.requestId}
                  {" · "}
                  {row.providerCalls}
                  {" provider calls"}
                </p>

                <Trace
                  stages={parseStages(
                    row.stagesJson
                  )}
                />
              </details>
            ))
          ) : (
            <p>
              No audited runs in this
              visitor session.
            </p>
          )
        )}
      </section>
    </div>
  );
}