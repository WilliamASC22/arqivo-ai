"use client";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import Link from "next/link";

import MessageMarkdown from "./message-markdown";
import Intelligence from "./intelligence";
import Productivity from "./productivity";

import {
  loadChats,
  saveChats,
  loadImages,
  replaceImages,
  type Conversation,
  type Message,
  type SavedImage,
} from "../lib/workspace-storage";

import {
  recentHistory,
} from "../lib/workspace-history";

import {
  readAIStream,
} from "../lib/stream";

type View =
  | "overview"
  | "chat"
  | "image"
  | "catalog"
  | "metrics"
  | "settings"
  | "knowledge"
  | "agents"
  | "case"
  | "vision"
  | "documents"
  | "audio"
  | "research"
  | "code"
  | "writing"
  | "study"
  | "analytics"
  | "workflow";

type Model = {
  key: string;
  name: string;
  developer: string;
  id: string;
  description: string;
  provider: string;
};

type Metric = {
  kind: string;
  model: string;
  status: string;
  requests: number;
  averageMs: number;
  tokens: number | null;
};

type Metrics = {
  day: string;
  reserved: number;
  limits: {
    globalDailyRequests: number;
    visitorDailyRequests: number;
    cooldownMs: number;
  };
  events: Metric[];
};

const pages: Record<
  View,
  {
    label: string;
    subtitle: string;
    icon: string;
  }
> = {

  vision: {
    label: "Vision",

    subtitle:
      "Understand images and extract visual information.",

    icon: "eye",
  },

  documents: {
    label: "Documents",

    subtitle:
      "Extract, summarize and analyze document text.",

    icon: "doc",
  },

  audio: {
    label: "Audio",

    subtitle:
      "Transcribe audio and generate natural speech.",

    icon: "audio",
  },

  research: {
    label: "Research",

    subtitle:
      "Retrieve encyclopedia sources and synthesize information.",

    icon: "search",
  },

  code: {
    label: "Code",

    subtitle:
      "Generate, explain, debug and review software.",

    icon: "code",
  },

  writing: {
    label: "Writing",

    subtitle:
      "Draft and refine professional written content.",

    icon: "pen",
  },

  study: {
    label: "Study",

    subtitle:
      "Learn concepts and generate practice material.",

    icon: "study",
  },

  analytics: {
    label: "Analytics",

    subtitle:
      "Explore datasets and calculate descriptive statistics.",

    icon: "chart",
  },

  workflow: {
    label: "Workflows",

    subtitle:
      "Configure and execute reusable AI pipelines.",

    icon: "workflow",
  },

  knowledge: {
    label: "Knowledge",

    subtitle:
      "Build knowledge bases, retrieve evidence and ask grounded questions.",

    icon: "book",
  },

  agents: {
    label: "AI Agents",

    subtitle:
      "Execute intelligent multi-stage workflows with validated tools.",

    icon: "robot",
  },

  case: {
    label: "Case Intelligence",

    subtitle:
      "Prepare, analyze and review structured cases.",

    icon: "brief",
  },
  overview: {
    label: "Overview",
    subtitle: "Your intelligence workspace",
    icon: "grid",
  },
  chat: {
    label: "AI Chat",
    subtitle: "Ask, reason and build with AI.",
    icon: "chat",
  },
  image: {
    label: "Image Studio",
    subtitle: "Turn ideas into original images.",
    icon: "image",
  },
  catalog: {
    label: "Model Catalog",
    subtitle: "Explore the registered inference models.",
    icon: "cpu",
  },
  metrics: {
    label: "LLMOps",
    subtitle: "Live usage and inference telemetry.",
    icon: "chart",
  },
  settings: {
    label: "Settings",
    subtitle: "Control your workspace and local data.",
    icon: "settings",
  },
};

const icons: Record<string, ReactNode> = {

  pen: (
    <path d="m14 5 5 5M4 20l4.5-1 12-12a2.2 2.2 0 0 0-3-3l-12 12L4 20Z" />
  ),

  study: (
    <>
      <path d="m2 9 10-5 10 5-10 5-10-5Z" />
      <path d="M6 11v6q6 4 12 0v-6M22 9v7" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),

  chat: (
    <path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.8-3.5A8.5 8.5 0 1 1 21 11.5Z" />
  ),

  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m3 17 5-5 4 4 3-3 6 6" />
    </>
  ),

  cpu: (
    <>
      <rect x="5" y="5" width="14" height="14" rx="2" />
      <rect x="9" y="9" width="6" height="6" />
      <path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3" />
    </>
  ),

  chart: (
    <path d="M3 3v18h18M7 15l4-5 4 3 5-7" />
  ),

  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="m10 3-1 3-3 1-3 3 2 2-2 2 3 3 3 1 1 3h4l1-3 3-1 3-3-2-2 2-2-3-3-3-1-1-3Z" />
    </>
  ),

  menu: (
    <path d="M4 6h16M4 12h16M4 18h16" />
  ),

  arrow: (
    <path d="M12 19V5m-6 6 6-6 6 6" />
  ),

  plus: (
    <path d="M12 5v14M5 12h14" />
  ),

  moon: (
    <path d="M20 15A8 8 0 0 1 9 4a9 9 0 1 0 11 11Z" />
  ),

  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2" />
    </>
  ),

  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </>
  ),

  flask: (
    <path d="M9 3h6M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10" />
  ),

  book: (
    <path d="M4 4h7a3 3 0 0 1 3 3v14a3 3 0 0 0-3-3H4Zm10 3a3 3 0 0 1 3-3h3v14h-3a3 3 0 0 0-3 3" />
  ),

  robot: (
    <>
      <rect x="4" y="7" width="16" height="13" rx="3" />
      <path d="M12 7V3M8 13h1m6 0h1M9 17h6" />
    </>
  ),

  brief: (
    <>
      <rect x="3" y="7" width="18" height="14" rx="2" />
      <path d="M8 7V4h8v3M3 13h18" />
    </>
  ),

  search: (
    <>
      <circle cx="10" cy="10" r="6" />
      <path d="m15 15 6 6" />
    </>
  ),

  workflow: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
      <path d="M6 10v7h8" />
    </>
  ),

  code: (
    <path d="m8 5-6 7 6 7m8-14 6 7-6 7m-3-16-2 18" />
  ),

  doc: (
    <path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6" />
  ),

  eye: (
    <>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),

  audio: (
    <path d="M3 9v6m4-9v12m5-15v18m5-15v12m4-9v6" />
  ),
};

function Icon({
  name,
}: {
  name: string;
}) {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name] ?? icons.grid}
    </svg>
  );
}

function getView(): View {
  const v = location.hash.slice(1);

  return Object.hasOwn(pages, v)
    ? (v as View)
    : "overview";
}

const upcoming = [
  {
    label: "Knowledge",
    icon: "book",
    release: "0.6",
  },
  {
    label: "AI Agents",
    icon: "robot",
    release: "0.6",
  },
  {
    label: "Case Intelligence",
    icon: "brief",
    release: "0.6",
  },
  {
    label: "Research",
    icon: "search",
    release: "0.7",
  },
  {
    label: "Workflows",
    icon: "workflow",
    release: "0.7",
  },
  {
    label: "Documents",
    icon: "doc",
    release: "0.7",
  },
  {
    label: "Vision",
    icon: "eye",
    release: "0.7",
  },
  {
    label: "Audio",
    icon: "audio",
    release: "0.7",
  },
  {
    label: "Code",
    icon: "code",
    release: "0.7",
  },
  {
    label: "Analytics",
    icon: "chart",
    release: "0.7",
  },
  {
    label: "Evaluation Lab",
    icon: "flask",
    release: "1.0",
  },
];

async function fetchJson(
  path: string,
  init?: RequestInit
) {
  const response = await fetch(path, {
    cache: "no-store",
    ...init,
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error ??
        `Request failed (${response.status}).`
    );
  }

  return data;
}

const errText = (error: unknown) =>
  error instanceof Error
    ? error.message
    : "Something went wrong.";

const POST = {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
  },
};

export default function Workspace() {
  const [view, setView] =
    useState<View>("overview");

  const [theme, setTheme] =
    useState("dark");

  const [menu, setMenu] =
    useState(false);

  const [ready, setReady] =
    useState(false);

  const [verified, setVerified] =
    useState<boolean | null>(null);

  const [health, setHealth] =
    useState("Checking");

  const [catalog, setCatalog] = useState<{
    text: Model[];
    image: Model[];
  }>({
    text: [],
    image: [],
  });

  const [catalogError, setCatalogError] =
    useState("");

  const [chats, setChats] =
    useState<Conversation[]>([]);

  const [active, setActive] =
    useState<string | null>(null);

  const [prompt, setPrompt] =
    useState("");

  const [model, setModel] =
    useState("auto");

  const [stream, setStream] =
    useState(false);

  const [pending, setPending] =
    useState<Message | null>(null);

  const [busy, setBusy] =
    useState(false);

  const [error, setError] =
    useState("");

  const [storageError, setStorageError] =
    useState("");

  const [imagePrompt, setImagePrompt] =
    useState("");

  const [imageModel, setImageModel] =
    useState("schnell");

  const [seed, setSeed] =
    useState("");

  const [steps, setSteps] =
    useState(4);

  const [size, setSize] =
    useState("768x768");

  const [images, setImages] =
    useState<SavedImage[]>([]);

  const [metrics, setMetrics] =
    useState<Metrics | null>(null);

  const [metricsError, setMetricsError] =
    useState("");

  const [refreshing, setRefreshing] =
    useState(false);

  const abort =
    useRef<AbortController | null>(null);

  const lock = useRef(false);

  const bottom =
    useRef<HTMLDivElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setView(getView());

      setChats(loadChats());

      try {
        setTheme(
          localStorage.getItem("arqivo.theme") ===
            "light"
            ? "light"
            : "dark"
        );
      } catch {}

      setReady(true);
    });

    const changed = () => {
      setView(getView());
      setMenu(false);
      setError("");
    };

    window.addEventListener(
      "hashchange",
      changed
    );

    const controller =
      new AbortController();

    fetchJson("/api/session", {
      signal: controller.signal,
    })
      .then((data) =>
        setVerified(data.verified === true)
      )
      .catch(() => {
        if (!controller.signal.aborted) {
          setVerified(false);
        }
      });

    fetchJson("/api/workspace/health", {
      signal: controller.signal,
    })
      .then((data) =>
        setHealth(
          data.status === "operational"
            ? "Operational"
            : "Unavailable"
        )
      )
      .catch(() => {
        if (!controller.signal.aborted) {
          setHealth("Unavailable");
        }
      });

    fetchJson("/api/workspace/catalog", {
      signal: controller.signal,
    })
      .then((data) => setCatalog(data))
      .catch((error) => {
        if (!controller.signal.aborted) {
          setCatalogError(errText(error));
        }
      });

    loadImages()
      .then(setImages)
      .catch(() =>
        setStorageError(
          "Image gallery storage is unavailable."
        )
      );

    return () => {
      cancelAnimationFrame(frame);

      window.removeEventListener(
        "hashchange",
        changed
      );

      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!ready) return;

    let frame: number | undefined;

    try {
        saveChats(chats);
    } catch {
        frame = requestAnimationFrame(() => {
        setStorageError(
            "Could not save chat history. Export important conversations before closing."
        );
        });
    }

    return () => {
        if (frame !== undefined) {
        cancelAnimationFrame(frame);
        }
    };
    }, [chats, ready]);

  useEffect(() => {
    if (ready) {
      try {
        localStorage.setItem(
          "arqivo.theme",
          theme
        );
      } catch {}
    }
  }, [theme, ready]);

  useEffect(() => {
    bottom.current?.scrollIntoView({
      block: "end",
      behavior: "smooth",
    });
  }, [pending, active]);

  const conversation = chats.find(
    (chat) => chat.id === active
  );

  const messages =
    conversation?.messages ?? [];

  function navigate(nextView: View) {
    window.location.assign(`#${nextView}`);
    setView(nextView);
    setMenu(false);
    setError("");
    }

  function newChat() {
    if (lock.current) return;

    setActive(null);
    setPrompt("");
    navigate("chat");
  }

  function changeChat(id: string) {
    if (lock.current) return;

    setActive(id);
    setPrompt("");
    navigate("chat");
  }

  function toggleTheme() {
    setTheme((current) =>
      current === "dark"
        ? "light"
        : "dark"
    );
  }

  async function submitChat(
    event: FormEvent
  ) {
    event.preventDefault();

    if (
      lock.current ||
      !ready ||
      !prompt.trim() ||
      !verified
    ) {
      return;
    }

    lock.current = true;

    const input = prompt.trim();

    const id =
      active ?? crypto.randomUUID();

    const previous = messages;

    setError("");
    setBusy(true);
    setView("chat");

    window.location.assign("#chat");

    setActive(id);

    setPending({
      role: "assistant",
      content: "",
    });

    const controller =
      new AbortController();

    abort.current = controller;

    try {
      const response = await fetch(
        "/api/workspace/chat",
        {
          ...POST,
          body: JSON.stringify({
            prompt: input,
            model,
            history: recentHistory(previous),
            stream,
          }),
          signal: controller.signal,
        }
      );

      if (!response.ok) {
        const data =
          await response.json();

        if (response.status === 401) {
          setVerified(false);
        }

        throw new Error(
          data.error ?? "Inference failed."
        );
      }

      let reply: string;

      let usedModel: string;

      if (
        response.headers
          .get("content-type")
          ?.includes("text/event-stream") &&
        response.body
      ) {
        usedModel =
          response.headers.get(
            "X-Arqivo-Model"
          ) ?? model;

        const result = await readAIStream(
          response.body,
          (delta) =>
            setPending((current) => ({
              role: "assistant",
              content:
                (current?.content ?? "") +
                delta,
              model: usedModel,
            }))
        );

        reply = result.text;
      } else {
        const data =
          await response.json();

        if (
          typeof data.response !== "string" ||
          !data.response.trim()
        ) {
          throw new Error(
            "Empty model response."
          );
        }

        reply = data.response;

        usedModel = data.model;
      }

      const next: Conversation = {
        id,
        title:
          conversation?.title ??
          input.slice(0, 48),
        updated: Date.now(),
        messages: [
          ...previous,
          {
            role: "user",
            content: input,
          },
          {
            role: "assistant",
            content: reply,
            model: usedModel,
          },
        ].slice(-40) as Message[],
      };

      setChats((old) =>
        [
          next,
          ...old.filter(
            (chat) => chat.id !== id
          ),
        ].slice(0, 30)
      );

      setPrompt("");
    } catch (error) {
      setError(
        controller.signal.aborted
          ? "Request cancelled. Reserved quota is not refunded."
          : errText(error)
      );
    } finally {
      setBusy(false);
      setPending(null);

      lock.current = false;
      abort.current = null;
    }
  }

  async function submitImage(
    event: FormEvent
  ) {
    event.preventDefault();

    if (
      lock.current ||
      !ready ||
      !imagePrompt.trim() ||
      !verified
    ) {
      return;
    }

    lock.current = true;

    setBusy(true);
    setError("");

    const controller =
      new AbortController();

    abort.current = controller;

    try {
      const [width, height] = size
        .split("x")
        .map(Number);

      const body = {
        prompt: imagePrompt.trim(),
        model: imageModel,
        seed:
          seed === ""
            ? undefined
            : Number(seed),
        steps,
        width,
        height,
      };

      const response = await fetch(
        "/api/workspace/image",
        {
          ...POST,
          body: JSON.stringify(body),
          signal: controller.signal,
        }
      );

      const data =
        await response.json();

      if (!response.ok) {
        if (response.status === 401) {
          setVerified(false);
        }

        throw new Error(
          data.error ??
            "Image generation failed."
        );
      }

      if (
        typeof data.image !== "string" ||
        !/^data:image\/(png|jpeg);base64,/.test(
          data.image
        )
      ) {
        throw new Error(
          "Invalid image response."
        );
      }

      const next = [
        {
          id: crypto.randomUUID(),
          prompt: body.prompt,
          image: data.image,
          model: data.model,
          seed: data.seed,
          created: Date.now(),
        },
        ...images,
      ].slice(0, 12);

      setImages(next);

      try {
        await replaceImages(next);
      } catch {
        setStorageError(
          "Could not save image gallery. Download images before leaving."
        );
      }
    } catch (error) {
      setError(
        controller.signal.aborted
          ? "Request cancelled. Reserved quota is not refunded."
          : errText(error)
      );
    } finally {
      setBusy(false);

      lock.current = false;
      abort.current = null;
    }
  }

  async function refreshMetrics() {
    setRefreshing(true);
    setMetricsError("");

    try {
      setMetrics(
        await fetchJson(
          "/api/workspace/metrics"
        )
      );
    } catch (error) {
      setMetricsError(errText(error));
      setMetrics(null);
    } finally {
      setRefreshing(false);
    }
  }

  async function removeImage(id: string) {
    const next = images.filter(
      (image) => image.id !== id
    );

    setImages(next);

    try {
      await replaceImages(next);
    } catch {
      setStorageError(
        "Could not update saved gallery."
      );
    }
  }

  function exportChat() {
    if (!conversation) return;

    const blob = new Blob(
      [
        JSON.stringify(
          conversation,
          null,
          2
        ),
      ],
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
      "arqivo-conversation.json";

    anchor.click();

    setTimeout(
      () => URL.revokeObjectURL(url),
      1000
    );
  }

  const nav = (nextView: View) => (
    <button
      className={`aq-nav ${
        view === nextView
          ? "active"
          : ""
      }`}
      aria-current={
        view === nextView
          ? "page"
          : undefined
      }
      onClick={() =>
        navigate(nextView)
      }
    >
      <Icon
        name={pages[nextView].icon}
      />

      {pages[nextView].label}
    </button>
  );

  const future = (
    items: typeof upcoming
  ) => (
    <>
      {items.map((item) => (
        <div
          className="aq-nav aq-future"
          key={item.label}
        >
          <Icon name={item.icon} />

          <span>{item.label}</span>

          <small>
            v{item.release}
          </small>
        </div>
      ))}
    </>
  );

  const access = (
    <div className="aq-notice">
      <Icon name="lock" />

      <span>
        {verified === null
          ? "Checking visitor access..."
          : verified
            ? "Verified visitor · 3 requests/day · 60s cooldown · 10 shared requests/day (UTC)"
            : "Verify visitor access to use live generation."}
      </span>

      {verified === false && (
        <Link href="/verify">
          Verify access
        </Link>
      )}
    </div>
  );

  const composer = (
    <form
      className="aq-composer"
      onSubmit={submitChat}
    >
      <label
        className="aq-sr"
        htmlFor="chat-prompt"
      >
        Your prompt
      </label>

      <textarea
        id="chat-prompt"
        value={prompt}
        onChange={(event) =>
          setPrompt(event.target.value)
        }
        maxLength={2000}
        placeholder="What would you like to accomplish today?"
        rows={3}
        disabled={busy}
      />

      <div className="aq-composer-bottom">
        <small>
          {prompt.length}/2000
        </small>

        <label className="aq-stream">
          <input
            type="checkbox"
            checked={stream}
            disabled={busy}
            onChange={(event) =>
              setStream(event.target.checked)
            }
          />

          Stream
        </label>

        <select
          aria-label="Chat model"
          value={model}
          disabled={busy}
          onChange={(event) =>
            setModel(event.target.value)
          }
        >
          <option value="auto">
            Auto model
          </option>

          {catalog.text.map((item) => (
            <option
              value={item.key}
              key={item.key}
            >
              {item.name}
            </option>
          ))}
        </select>

        {busy ? (
          <button
            type="button"
            className="aq-button"
            onClick={() =>
              abort.current?.abort()
            }
          >
            Cancel
          </button>
        ) : (
          <button
            className="aq-send"
            aria-label="Send prompt"
            disabled={
              !ready ||
              !verified ||
              !prompt.trim()
            }
          >
            <Icon name="arrow" />
          </button>
        )}
      </div>
    </form>
  );

  return (
    <div
      className="aq"
      data-theme={theme}
    >
      <header className="aq-top">
        <button
          className="aq-icon aq-mobile"
          aria-label="Toggle navigation"
          aria-expanded={menu}
          onClick={() => setMenu(!menu)}
        >
          <Icon name="menu" />
        </button>

        <a
          href="#overview"
          className="aq-brand"
        >
          <span>A</span>
          <strong>Arqivo AI</strong>
        </a>

        <div className="aq-top-right">
          <span className="aq-health">
            <i
              className={
                health === "Operational"
                  ? "up"
                  : ""
              }
            />

            {health}
          </span>

          <button
            className="aq-icon"
            aria-label="Toggle theme"
            onClick={toggleTheme}
          >
            <Icon
              name={
                theme === "dark"
                  ? "sun"
                  : "moon"
              }
            />
          </button>

          <Link
            className="aq-button"
            href="/verify"
          >
            {verified
              ? "Verified"
              : "Verify"}
          </Link>
        </div>
      </header>

      <div className="aq-layout">
        <aside
          className={`aq-sidebar ${
            menu ? "open" : ""
          }`}
          aria-label="Main navigation"
        >
          <div className="aq-section">
            PLATFORM
          </div>

          {nav("overview")}
          {nav("chat")}
          {nav("image")}

          <Link
            className="aq-nav"
            href="/advanced"
          >
            <Icon name="flask" />
            AI Playground

            <small>Dev</small>
          </Link>

          <div className="aq-section">
            INTELLIGENCE
          </div>

          {nav("knowledge")}
          {nav("agents")}
          {nav("case")}

          {nav("research")}
          {nav("workflow")}

          <div className="aq-section">
            TOOLS
          </div>

          {nav("documents")}
          {nav("vision")}
          {nav("audio")}
          {nav("code")}
          {nav("writing")}
          {nav("study")}
          {nav("analytics")}

          <div className="aq-section">
            DEVELOPER
          </div>

          {nav("catalog")}

          {future(
            upcoming.slice(10)
          )}

          {nav("metrics")}
          {nav("settings")}

          <div className="aq-sidefoot">
            Arqivo AI · v0.5.0
            <br />
            Free-tier workspace
          </div>
        </aside>

        {menu && (
          <button
            className="aq-overlay"
            aria-label="Close navigation"
            onClick={() =>
              setMenu(false)
            }
          />
        )}

        <main
          className="aq-main"
          id="main-content"
        >
          <div className="aq-eyebrow">
            {view === "overview"
              ? "YOUR INTELLIGENCE WORKSPACE"
              : pages[view].label.toUpperCase()}
          </div>

          <h1>
            {view === "overview"
              ? "Intelligence, unified."
              : pages[view].label}
          </h1>

          <p className="aq-subtitle">
            {view === "overview"
              ? "One platform. Multiple models. Intelligent workflows."
              : pages[view].subtitle}
          </p>

          {storageError && (
            <p
              className="aq-alert"
              role="status"
            >
              {storageError}
            </p>
          )}

          {error && (
            <p
              className="aq-alert"
              role="alert"
            >
              {error}
            </p>
          )}

          {/* OVERVIEW */}

          {view === "overview" && (
            <>
              {access}

              {composer}

              <div className="aq-card-grid">
                {(
                  [
                    "chat",
                    "image",
                    "knowledge",
                    "agents",
                    "case",
                    "research",
                    "workflow",
                    "documents",
                    "vision",
                    "audio",
                    "code",
                    "writing",
                    "study",
                    "analytics",
                    "catalog",
                    "metrics",
                  ] as View[]
                ).map((item) => (
                  <button
                    key={item}
                    className="aq-card aq-click"
                    onClick={() =>
                      navigate(item)
                    }
                  >
                    <Icon
                      name={pages[item].icon}
                    />

                    <h2>
                      {pages[item].label}
                    </h2>

                    <p>
                      {pages[item].subtitle}
                    </p>
                  </button>
                ))}

                {upcoming
                  .slice(10, 11)
                  .map((item) => (
                    <div
                      className="aq-card aq-planned"
                      key={item.label}
                    >
                      <Icon name={item.icon} />

                      <h2>
                        {item.label}
                      </h2>

                      <p>
                        Planned for v
                        {item.release}
                      </p>
                    </div>
                  ))}
              </div>

              <section className="aq-card">
                <h2>Infrastructure</h2>

                <dl className="aq-infra">
                  <dt>Inference engine</dt>
                  <dd>Cloudflare Workers AI</dd>

                  <dt>Database</dt>
                  <dd>Cloudflare D1</dd>

                  <dt>Frontend</dt>
                  <dd>Next.js / Vercel</dd>

                  <dt>History</dt>
                  <dd>Local browser storage</dd>

                  <dt>Vector search</dt>
                  <dd>Local semantic vector index</dd>
                </dl>
              </section>
            </>
          )}

          {/* AI CHAT */}

          {view === "chat" && (
            <>
              {access}

              <div className="aq-chat-layout">
                <section className="aq-history">
                  <button
                    className="aq-button"
                    disabled={busy}
                    onClick={newChat}
                  >
                    <Icon name="plus" />

                    New chat
                  </button>

                  <h2>
                    Conversations
                  </h2>

                  {chats.length === 0 && (
                    <p className="aq-muted">
                      No saved conversations.
                    </p>
                  )}

                  {chats.map((chat) => (
                    <div
                      className="aq-history-row"
                      key={chat.id}
                    >
                      <button
                        disabled={busy}
                        className={
                          chat.id === active
                            ? "active"
                            : ""
                        }
                        onClick={() =>
                          changeChat(chat.id)
                        }
                      >
                        {chat.title}
                      </button>

                      <button
                        disabled={busy}
                        aria-label={`Delete ${chat.title}`}
                        onClick={() => {
                          setChats((old) =>
                            old.filter(
                              (item) =>
                                item.id !==
                                chat.id
                            )
                          );

                          if (active === chat.id) {
                            setActive(null);
                          }
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </section>

                <section className="aq-chat">
                  <div className="aq-chat-toolbar">
                    <strong>
                      {conversation?.title ??
                        "New conversation"}
                    </strong>

                    <button
                      className="aq-button"
                      disabled={
                        !conversation || busy
                      }
                      onClick={exportChat}
                    >
                      Export
                    </button>
                  </div>

                  <div
                    className="aq-messages"
                    aria-live="polite"
                  >
                    {messages.length === 0 &&
                      !pending && (
                        <div className="aq-empty">
                          <Icon name="chat" />

                          <h2>
                            How can I help?
                          </h2>

                          <p>
                            Start a conversation
                            with a registered
                            AI model.
                          </p>
                        </div>
                      )}

                    {messages.map(
                      (message, index) => (
                        <article
                          className={`aq-message ${message.role}`}
                          key={index}
                        >
                          <small>
                            {message.role === "user"
                              ? "YOU"
                              : message.model ??
                                "ARQIVO AI"}
                          </small>

                          {message.role ===
                          "assistant" ? (
                            <MessageMarkdown
                              text={message.content}
                            />
                          ) : (
                            <p>
                              {message.content}
                            </p>
                          )}
                        </article>
                      )
                    )}

                    {pending && (
                      <>
                        <article className="aq-message user">
                          <small>YOU</small>

                          <p>{prompt}</p>
                        </article>

                        <article className="aq-message assistant">
                          <small>
                            {pending.model ??
                              "ARQIVO AI"}
                          </small>

                          {pending.content ? (
                            <MessageMarkdown
                              text={pending.content}
                            />
                          ) : (
                            <p>
                              Generating response...
                            </p>
                          )}
                        </article>
                      </>
                    )}

                    <div ref={bottom} />
                  </div>

                  {composer}
                </section>
              </div>

              <p className="aq-muted">
                History stays on this browser.
                Recent complete turns are sent
                to the selected model.
                AI can make mistakes.
              </p>
            </>
          )}

          {/* IMAGE STUDIO */}

          {view === "image" && (
            <>
              {access}

              <div className="aq-image-layout">
                <form
                  className="aq-card aq-image-form"
                  onSubmit={submitImage}
                >
                  <h2>
                    Generate image
                  </h2>

                  <label>
                    Prompt

                    <textarea
                      value={imagePrompt}
                      onChange={(event) =>
                        setImagePrompt(
                          event.target.value
                        )
                      }
                      placeholder="Describe the image you imagine..."
                      rows={5}
                      maxLength={2000}
                      disabled={busy}
                    />
                  </label>

                  <label>
                    Model

                    <select
                      value={imageModel}
                      onChange={(event) =>
                        setImageModel(
                          event.target.value
                        )
                      }
                      disabled={busy}
                    >
                      {catalog.image.length ? (
                        catalog.image.map(
                          (item) => (
                            <option
                              key={item.key}
                              value={item.key}
                            >
                              {item.name}
                            </option>
                          )
                        )
                      ) : (
                        <option value="schnell">
                          FLUX.1 Schnell
                        </option>
                      )}
                    </select>
                  </label>

                  {imageModel === "schnell" ? (
                    <label>
                      Diffusion steps: {steps}

                      <input
                        type="range"
                        min={1}
                        max={8}
                        value={steps}
                        disabled={busy}
                        onChange={(event) =>
                          setSteps(
                            +event.target.value
                          )
                        }
                      />

                      <small>
                        Native model dimensions
                      </small>
                    </label>
                  ) : (
                    <label>
                      Image dimensions

                      <select
                        value={size}
                        onChange={(event) =>
                          setSize(event.target.value)
                        }
                        disabled={busy}
                      >
                        <option value="768x768">
                          768 × 768 · Square
                        </option>

                        <option value="1024x768">
                          1024 × 768 · Landscape
                        </option>

                        <option value="768x1024">
                          768 × 1024 · Portrait
                        </option>

                        <option value="1024x1024">
                          1024 × 1024 · Square
                        </option>
                      </select>

                      <small>
                        Fixed four-step inference
                      </small>
                    </label>
                  )}

                  <label>
                    Seed (optional)

                    <input
                      type="number"
                      min={0}
                      max={2147483647}
                      step={1}
                      value={seed}
                      onChange={(event) =>
                        setSeed(
                          event.target.value
                        )
                      }
                      placeholder="Random"
                      disabled={busy}
                    />
                  </label>

                  <p className="aq-muted">
                    One image per request.
                    Shares the public chat quota.
                  </p>

                  {busy ? (
                    <button
                      className="aq-button"
                      type="button"
                      onClick={() =>
                        abort.current?.abort()
                      }
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      className="aq-primary"
                      disabled={
                        !ready ||
                        !verified ||
                        !imagePrompt.trim()
                      }
                    >
                      Generate image
                    </button>
                  )}
                </form>

                <section>
                  <h2 className="aq-gallery-title">
                    Your gallery

                    <small>
                      {images.length}/12
                    </small>
                  </h2>

                  {busy && (
                    <p role="status">
                      Generating image...
                    </p>
                  )}

                  {images.length === 0 && (
                    <div className="aq-card aq-empty">
                      <Icon name="image" />

                      <h2>
                        Your canvas awaits
                      </h2>

                      <p>
                        Generated images appear
                        here and are saved
                        on this browser.
                      </p>
                    </div>
                  )}

                  <div className="aq-gallery">
                    {images.map((image) => (
                      <article
                        className="aq-card aq-image-card"
                        key={image.id}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={image.image}
                          alt={image.prompt}
                        />

                        <div>
                          <strong>
                            {image.model}
                          </strong>

                          <p>
                            {image.prompt}
                          </p>

                          <small>
                            Seed {image.seed}
                          </small>

                          <div className="aq-actions">
                            <a
                              className="aq-button"
                              href={image.image}
                              download={`arqivo-${image.id}.${
                                image.image.startsWith(
                                  "data:image/png"
                                )
                                  ? "png"
                                  : "jpg"
                              }`}
                            >
                              Download
                            </a>

                            <button
                              className="aq-button"
                              disabled={busy}
                              onClick={() =>
                                void removeImage(
                                  image.id
                                )
                              }
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* KNOWLEDGE AND AGENTS */}

          {(
            view === "knowledge" ||
            view === "agents" ||
            view === "case"
          ) && (
            <Intelligence
              key={view}
              mode={view}
              verified={verified}
              disabled={busy}
            />
          )}

          {/* MULTIMODAL AND PRODUCTIVITY */}

          {(
            view === "vision" ||
            view === "documents" ||
            view === "audio" ||
            view === "research" ||
            view === "code" ||
            view === "writing" ||
            view === "study" ||
            view === "analytics" ||
            view === "workflow"
          ) && (
            <Productivity
              key={view}
              mode={view}
              verified={verified}
              disabled={busy}
            />
          )}

          {/* MODEL CATALOG */}

          {view === "catalog" && (
            <>
              {catalogError && (
                <p className="aq-alert">
                  {catalogError}
                </p>
              )}

              <p className="aq-muted">
                Registry entries are configured
                models, not guaranteed live
                availability. The provider may
                reject requests or exhaust
                its free allocation.
              </p>

              {(
                [
                  [
                    "Text generation",
                    catalog.text,
                  ],
                  [
                    "Image generation",
                    catalog.image,
                  ],
                ] as [string, Model[]][]
              ).map(([label, models]) => (
                <section key={label}>
                  <h2 className="aq-gallery-title">
                    {label}
                  </h2>

                  <div className="aq-card-grid">
                    {models.map((item) => (
                      <article
                        className="aq-card"
                        key={item.id}
                      >
                        <Icon
                          name={
                            label ===
                            "Text generation"
                              ? "cpu"
                              : "image"
                          }
                        />

                        <h2>
                          {item.name}
                        </h2>

                        <p>
                          {item.description}
                        </p>

                        <small>
                          {item.developer}
                          {" · Workers AI"}
                        </small>

                        <code className="aq-model-id">
                          {item.id}
                        </code>

                        <button
                          className="aq-button"
                          disabled={busy}
                          onClick={() => {
                            if (
                              label ===
                              "Text generation"
                            ) {
                              setModel(item.key);
                              navigate("chat");
                            } else {
                              setImageModel(
                                item.key
                              );

                              navigate("image");
                            }
                          }}
                        >
                          Use model
                        </button>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </>
          )}

            {view === "catalog" && (
                <section className="aq-card">
                <Icon name="book" />

                <h2>
                    BGE Small English v1.5
                </h2>

                <p>
                    Text embedding model used
                    for document indexing,
                    vector search and
                    retrieval-augmented
                    generation.
                </p>

                <small>
                    BAAI · Cloudflare Workers AI
                    · 384 dimensions
                </small>

                <code className="aq-model-id">
                    @cf/baai/bge-small-en-v1.5
                </code>

                <button
                    className="aq-button"
                    onClick={() =>
                    navigate("knowledge")
                    }
                >
                    Open Knowledge
                </button>
                </section>
            )}

          {/* MULTIMODAL MODEL REGISTRY */}

          {view === "catalog" && (
            <section>
              <h2 className="aq-gallery-title">
                Multimodal models
              </h2>

              <div className="aq-card-grid">
                {[
                  {
                    name:
                      "Llama 3.2 Vision 11B",

                    id:
                      "@cf/meta/llama-3.2-11b-vision-instruct",

                    developer:
                      "Meta",

                    description:
                      "Image understanding, visual questions and AI-assisted OCR.",

                    icon:
                      "eye",

                    target:
                      "vision" as View,
                  },
                  {
                    name:
                      "Whisper Large V3 Turbo",

                    id:
                      "@cf/openai/whisper-large-v3-turbo",

                    developer:
                      "OpenAI",

                    description:
                      "Automatic speech recognition and transcription.",

                    icon:
                      "audio",

                    target:
                      "audio" as View,
                  },
                  {
                    name:
                      "Deepgram Aura-2",

                    id:
                      "@cf/deepgram/aura-2-en",

                    developer:
                      "Deepgram",

                    description:
                      "English text-to-speech generation.",

                    icon:
                      "audio",

                    target:
                      "audio" as View,
                  },
                ].map(item => (
                  <article
                    className="aq-card"
                    key={item.id}
                  >
                    <Icon name={item.icon} />

                    <h2>
                      {item.name}
                    </h2>

                    <p>
                      {item.description}
                    </p>

                    <small>
                      {item.developer}
                      {" · Workers AI"}
                    </small>

                    <code className="aq-model-id">
                      {item.id}
                    </code>

                    <button
                      className="aq-button"
                      onClick={() =>
                        navigate(item.target)
                      }
                    >
                      Open workspace
                    </button>
                  </article>
                ))}
              </div>
            </section>
          )}
          
          {/* LLMOPS */}

          {view === "metrics" && (
            <>
              {access}

              <div className="aq-actions">
                <button
                  className="aq-button"
                  disabled={
                    !verified || refreshing
                  }
                  onClick={() =>
                    void refreshMetrics()
                  }
                >
                  {refreshing
                    ? "Refreshing..."
                    : "Refresh live metrics"}
                </button>

                <span className="aq-muted">
                  Backend: {health}
                </span>
              </div>

              {metricsError && (
                <p className="aq-alert">
                  {metricsError}
                </p>
              )}

              {metrics ? (
                <>
                  <p className="aq-muted">
                    UTC date: {metrics.day}.
                    Reservations include legacy
                    demo requests; outcomes
                    cover new workspace
                    routes only.
                  </p>

                  <div className="aq-card-grid aq-stat-grid">
                    <div className="aq-card">
                      <small>
                        Daily reservations
                      </small>

                      <h2>
                        {metrics.reserved}
                        {" / "}
                        {
                          metrics.limits
                            .globalDailyRequests
                        }
                      </h2>

                      <progress
                        value={
                          metrics.reserved
                        }
                        max={
                          metrics.limits
                            .globalDailyRequests
                        }
                      />
                    </div>

                    <div className="aq-card">
                      <small>
                        Workspace successes
                      </small>

                      <h2>
                        {metrics.events
                          .filter(
                            (event) =>
                              event.status ===
                              "success"
                          )
                          .reduce(
                            (total, event) =>
                              total +
                              event.requests,
                            0
                          )}
                      </h2>
                    </div>

                    <div className="aq-card">
                      <small>
                        Workspace errors
                      </small>

                      <h2>
                        {metrics.events
                          .filter(
                            (event) =>
                              event.status ===
                              "error"
                          )
                          .reduce(
                            (total, event) =>
                              total +
                              event.requests,
                            0
                          )}
                      </h2>
                    </div>

                    <div className="aq-card">
                      <small>
                        Streams accepted
                      </small>

                      <h2>
                        {metrics.events
                          .filter(
                            (event) =>
                              event.status ===
                              "stream_started"
                          )
                          .reduce(
                            (total, event) =>
                              total +
                              event.requests,
                            0
                          )}
                      </h2>
                    </div>
                  </div>

                  <div className="aq-card aq-table">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "Type",
                            "Model",
                            "Outcome",
                            "Requests",
                            "Avg. ms",
                            "Reported tokens",
                          ].map((heading) => (
                            <th key={heading}>
                              {heading}
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {metrics.events.map(
                          (event, index) => (
                            <tr key={index}>
                              <td>
                                {event.kind}
                              </td>

                              <td>
                                {event.model}
                              </td>

                              <td>
                                {event.status}
                              </td>

                              <td>
                                {event.requests}
                              </td>

                              <td>
                                {event.averageMs}
                              </td>

                              <td>
                                {event.tokens ??
                                  "—"}
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>

                    {!metrics.events.length && (
                      <p>
                        No workspace events
                        recorded today.
                      </p>
                    )}
                  </div>

                  <p className="aq-muted">
                    Stream latency is time to
                    provider acceptance, not
                    time to completion.
                    Reservations are not Neuron
                    usage or a billing estimate.
                  </p>
                </>
              ) : (
                <div className="aq-card aq-empty">
                  <Icon name="chart" />

                  <h2>Live telemetry</h2>

                  <p>
                    Refresh to retrieve
                    today&apos;s aggregate
                    D1 records.
                  </p>
                </div>
              )}
            </>
          )}

          {/* SETTINGS */}

          {view === "settings" && (
            <div className="aq-card">
              <h2>Appearance</h2>

              <button
                className="aq-button"
                onClick={toggleTheme}
              >
                <Icon
                  name={
                    theme === "dark"
                      ? "sun"
                      : "moon"
                  }
                />

                Switch to{" "}
                {theme === "dark"
                  ? "light"
                  : "dark"}
              </button>

              <h2>Local data</h2>

              <p>
                Chat history and generated images
                are stored in this browser, not
                synced to an account. AI requests
                are sent to the inference
                provider. Avoid confidential
                information.
              </p>

              <div className="aq-actions">
                <button
                  className="aq-button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Delete all local conversations?"
                      )
                    ) {
                      setChats([]);
                      setActive(null);
                    }
                  }}
                >
                  Clear conversations
                </button>

                <button
                  className="aq-button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "Delete all saved images?"
                      )
                    ) {
                      setImages([]);

                      void replaceImages(
                        []
                      ).catch(() =>
                        setStorageError(
                          "Could not clear saved images."
                        )
                      );
                    }
                  }}
                >
                  Clear gallery
                </button>
              </div>

              <h2>Visitor access</h2>

              {access}

              <p>
                Public limits are shared across
                chat, images and the original demo.
              </p>

              <Link href="/demo">
                Original public demo
              </Link>
            </div>
          )}

          <footer className="aq-footer">
            Arqivo AI v0.7.0 · Built on
            Cloudflare Workers AI and Next.js
          </footer>
        </main>
      </div>
    </div>
  );
}