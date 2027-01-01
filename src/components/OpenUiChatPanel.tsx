import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { listen } from "@tauri-apps/api/event";
import { Renderer } from "@openuidev/react-lang";
import {
  AlertCircle,
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  GitFork,
  Hash,
  History,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wrench,
  X
} from "lucide-react";
import { api, type CopilotStep, type CopilotStreamEvent } from "../api";
import { invariaGateLibrary } from "../lib/openui-invariagate";
import type { TraceSummary } from "../types";
import { AnimatedSelect } from "./AnimatedSelect";
import { OmegaStudioDrawer } from "./OmegaStudioDrawer";

interface Props {
  traces: TraceSummary[];
  activeProvider: string;
  activeModel: string;
  initialOpenUiLang?: string | null;
  initialTraceId?: string | null;
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

interface ChatMessage {
  id: string;
  turnId?: string;
  role: "user" | "assistant";
  text?: string;
  thinking?: string;
  thinkingMs?: number;
  narrations?: string[];
  steps?: CopilotStep[];
  openuiLang?: string;
  error?: string;
  durationMs?: number;
  traceId?: string | null;
  omegaRunId?: string | null;
  waitingForApproval?: boolean;
  provider?: string;
  createdAt: string;
}

interface LiveTurn {
  turnId: string;
  startedAtMs: number;
  thinking: string;
  thinkingDone: boolean;
  thinkingMs: number;
  narrations: Array<{ text: string; timestamp: string }>;
  steps: CopilotStep[];
  openuiLang: string;
  error?: string;
}

interface ChatSession {
  id: string;
  traceId: string | null;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
}

const STORAGE_KEY = "invariagate:openui-sessions";

function makeConvId() {
  return `conv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function fmtTime(iso?: string) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString([], { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
  } catch {
    return "";
  }
}

function fmtDuration(ms: number) {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** Lightweight inline markdown renderer STRICTLY for thinking text & tool detail areas. */
function MiniMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  const renderInline = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={i} className="font-semibold text-primary">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={i} className="rounded bg-elevated px-1 py-0.5 font-mono text-[9.5px] text-accent">
            {part.slice(1, -1)}
          </code>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <div className="space-y-1 text-[10px] leading-relaxed text-muted">
      {lines.map((raw, idx) => {
        const t = raw.trim();
        if (!t) return <div key={idx} className="h-1" />;
        if (t.startsWith("- ") || t.startsWith("* ")) {
          return (
            <div key={idx} className="flex gap-1.5 pl-1">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent/70" />
              <span>{renderInline(t.slice(2))}</span>
            </div>
          );
        }
        if (t.startsWith("#")) {
          const clean = t.replace(/^#+\s*/, "");
          return (
            <div key={idx} className="pt-0.5 font-semibold text-primary">
              {clean}
            </div>
          );
        }
        return <div key={idx}>{renderInline(raw)}</div>;
      })}
    </div>
  );
}

/** Client-side fallback so even legacy saved messages render via OpenUI Lang (never raw markdown). */
function fallbackToOpenUiLang(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.split("\n").some((l) => l.trim().startsWith("root =") || l.trim().startsWith("root="))) {
    return trimmed;
  }
  const bullets: Array<{ title: string; detail: string; tone: string }> = [];
  const prose: string[] = [];
  for (const line of trimmed.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    if (t.startsWith("- ") || t.startsWith("* ") || t.startsWith("• ")) {
      const clean = t.slice(2).replace(/\*\*/g, "").trim();
      const idx = clean.indexOf(":");
      if (idx > 0) {
        bullets.push({
          title: clean.slice(0, idx).trim(),
          detail: clean.slice(idx + 1).trim(),
          tone: /valid|pass|disabled|ok/i.test(clean) ? "verified" : /block|fail|tamper/i.test(clean) ? "blocked" : "info"
        });
      } else {
        bullets.push({ title: "Note", detail: clean, tone: "info" });
      }
    } else {
      prose.push(t.replace(/\*\*/g, ""));
    }
  }
  const title = prose[0] && prose[0].length <= 80 ? prose.shift()! : "InvariaGate Summary";
  const sub = prose.join(" ");
  const tone = /block|tamper|fail/i.test(trimmed) ? "blocked" : /valid|pass|verified/i.test(trimmed) ? "verified" : "info";
  const lines = [
    `hero = HeroBanner(${JSON.stringify(title)}, ${JSON.stringify(sub)}, ${JSON.stringify(tone)}, "OPENUI")`
  ];
  const children = ["hero"];
  if (bullets.length > 0) {
    children.push("items");
    lines.push(`items = InsightList(${JSON.stringify(bullets)})`);
  }
  lines.unshift(`root = ResponseStack([${children.join(", ")}])`);
  return lines.join("\n");
}

function getVerb(step: CopilotStep): string {
  if (step.status === "running") {
    return step.verb_active || "Running";
  }
  return step.verb_done || "Ran";
}

function ToolTimelineRow({
  step,
  rowKey,
  expanded,
  onToggle,
  nowMs
}: {
  step: CopilotStep;
  rowKey: string;
  expanded: boolean;
  onToggle: (key: string) => void;
  nowMs: number;
}) {
  const isWaiting =
    step.status === "waiting" ||
    (step.status === "running" && (step.detail ?? "").toLowerCase().includes("status: waiting"));
  const isRunning = step.status === "running" && !isWaiting;
  const liveMs = isRunning && step.started_at
    ? Math.max(0, nowMs - new Date(step.started_at).getTime())
    : step.latency_ms;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
    >
      <button
        type="button"
        onClick={() => onToggle(rowKey)}
        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left font-mono text-[10.5px] transition ${
          isRunning
            ? "bg-accent/8"
            : isWaiting
              ? "bg-amber-500/8 hover:bg-amber-500/12"
              : step.status === "error"
                ? "bg-blocked/8 hover:bg-blocked/12"
                : "hover:bg-elevated/60"
        }`}
      >
        <span className="flex min-w-0 items-center gap-1.5 truncate text-primary">
          {isRunning ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin text-accent" />
          ) : isWaiting ? (
            <AlertCircle className="h-3 w-3 shrink-0 text-amber-500" />
          ) : step.status === "ok" ? (
            <CheckCircle2 className="h-3 w-3 shrink-0 text-verified" />
          ) : (
            <AlertCircle className="h-3 w-3 shrink-0 text-blocked" />
          )}
          <span className={isRunning ? "ig-shimmer-text font-semibold" : "text-muted"}>
            {isWaiting ? "Paused" : getVerb(step)}
          </span>
          <span className="truncate font-medium">{step.title}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-[9.5px] text-muted">
          {step.started_at && (
            <span className="hidden opacity-70 sm:inline">{fmtTime(step.started_at)}</span>
          )}
          <span className={isRunning ? "font-semibold text-accent" : isWaiting ? "text-amber-500" : ""}>
            {isWaiting ? "waiting" : fmtDuration(liveMs)}
          </span>
          {expanded ? <ChevronDown className="h-2.5 w-2.5 opacity-70" /> : <ChevronRight className="h-2.5 w-2.5 opacity-70" />}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div className="ml-4 mt-0.5 space-y-1 border-l border-subtle/60 pl-3 py-1">
              {step.args_preview && step.args_preview !== "{}" && (
                <div className="font-mono text-[9.5px] text-muted">
                  <span className="font-semibold text-primary">args:</span> {step.args_preview}
                </div>
              )}
              <pre className="max-h-40 overflow-auto rounded-md bg-elevated/45 px-2.5 py-1.5 font-mono text-[9.5px] leading-relaxed text-primary/85">
                {step.detail || (isRunning ? "Waiting for tool result..." : "No output")}
              </pre>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

export function OpenUiChatPanel({
  traces,
  activeProvider,
  activeModel,
  initialOpenUiLang,
  initialTraceId,
  onToast
}: Props) {
  const [sessions, setSessions] = useState<ChatSession[]>(() => {
    const existing = loadSessions();
    if (existing.length > 0) return existing;
    return [
      {
        id: makeConvId(),
        traceId: initialTraceId || null,
        title: "Case Copilot",
        messages: [],
        updatedAt: new Date().toISOString()
      }
    ];
  });
  const [activeId, setActiveId] = useState<string>(() => sessions[0]?.id || "");
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [omegaDrawerOpen, setOmegaDrawerOpen] = useState(false);
  const [omegaDrawerTab, setOmegaDrawerTab] = useState<
    "memory" | "threads" | "checkpoints" | "trajectdb" | "trace"
  >("memory");
  const [omegaDrawerRunId, setOmegaDrawerRunId] = useState<string | null>(null);
  const [omegaBusyMsgId, setOmegaBusyMsgId] = useState<string | null>(null);
  const [steerMsgId, setSteerMsgId] = useState<string | null>(null);
  const [steerText, setSteerText] = useState("");
  const sessionMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sessionMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (sessionMenuRef.current && !sessionMenuRef.current.contains(e.target as Node)) {
        setSessionMenuOpen(false);
        setEditingSessionId(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSessionMenuOpen(false);
        setEditingSessionId(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [sessionMenuOpen]);

  const renameSession = (id: string, nextTitle: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed) return;
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, title: trimmed } : s))
    );
    setEditingSessionId(null);
  };

  const deleteSession = (id: string) => {
    setSessions((prev) => {
      const remaining = prev.filter((s) => s.id !== id);
      if (remaining.length === 0) {
        const fresh: ChatSession = {
          id: makeConvId(),
          title: "New Case Chat",
          traceId: null,
          messages: [],
          updatedAt: new Date().toISOString()
        };
        setActiveId(fresh.id);
        return [fresh];
      }
      if (activeIdRef.current === id) {
        setActiveId(remaining[0].id);
      }
      return remaining;
    });
    if (editingSessionId === id) setEditingSessionId(null);
  };
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [toolBusy, setToolBusy] = useState<string | null>(null);
  const [toolCount, setToolCount] = useState<number>(12);
  const [liveTurn, setLiveTurn] = useState<LiveTurn | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeSession = sessions.find((s) => s.id === activeId) || sessions[0];
  const activeIdRef = useRef(activeSession?.id || "");
  activeIdRef.current = activeSession?.id || "";

  const toggleExpand = (key: string) =>
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));

  // Live working timer tick while streaming
  useEffect(() => {
    if (!sending && !liveTurn) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [sending, liveTurn]);

  useEffect(() => {
    api
      .listAgentTools()
      .then((list) => {
        if (list.length > 0) setToolCount(list.length);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  }, [sessions]);

  // Real-time Tauri streaming event listener (thinking, narration, tool lifecycle, OpenUI Lang tokens)
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<CopilotStreamEvent>("copilot:stream", (evt) => {
      const p = evt.payload;
      if (!p || p.conversation_id !== activeIdRef.current) return;

      setLiveTurn((prev) => {
        if (p.event === "turn_started") {
          return {
            turnId: p.turn_id,
            startedAtMs: Date.now(),
            thinking: "",
            thinkingDone: false,
            thinkingMs: 0,
            narrations: [],
            steps: [],
            openuiLang: ""
          };
        }
        const cur: LiveTurn =
          prev && prev.turnId === p.turn_id
            ? { ...prev, steps: [...prev.steps], narrations: [...prev.narrations] }
            : {
                turnId: p.turn_id,
                startedAtMs: Date.now(),
                thinking: "",
                thinkingDone: false,
                thinkingMs: 0,
                narrations: [],
                steps: [],
                openuiLang: ""
              };

        if (p.event === "thinking_delta" && p.delta) {
          cur.thinking += p.delta;
          cur.thinkingMs = p.elapsed_ms ?? Date.now() - cur.startedAtMs;
        } else if (p.event === "thinking_done") {
          cur.thinkingDone = true;
          cur.thinkingMs = p.elapsed_ms ?? cur.thinkingMs;
        } else if (p.event === "narration" && p.text) {
          cur.narrations.push({ text: p.text, timestamp: p.timestamp });
        } else if (p.event === "tool_start" && p.tool_name) {
          cur.steps.push({
            kind: "tool",
            call_id: p.call_id || p.tool_name,
            title: p.tool_name,
            verb_active: p.verb_active || "Running",
            verb_done: p.verb_done || "Ran",
            status: "running",
            started_at: p.timestamp,
            latency_ms: 0,
            args_preview: p.args_preview || "{}",
            detail: ""
          });
        } else if (p.event === "tool_done" && p.tool_name) {
          const idx = cur.steps.findIndex(
            (s) => (p.call_id && s.call_id === p.call_id) || (s.title === p.tool_name && s.status === "running")
          );
          if (idx >= 0) {
            cur.steps[idx] = {
              ...cur.steps[idx],
              status: p.status || "ok",
              ended_at: p.timestamp,
              latency_ms: p.latency_ms ?? 0,
              detail: p.detail ?? cur.steps[idx].detail
            };
          }
        } else if (p.event === "openui_delta") {
          if (p.openui_lang) {
            cur.openuiLang = p.openui_lang;
          } else if (p.delta) {
            cur.openuiLang += p.delta;
          }
        } else if (p.event === "turn_error" && p.error) {
          cur.error = p.error;
        }
        return cur;
      });
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  // Auto-scroll smoothly as tokens stream in
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [
    activeSession?.messages.length,
    sending,
    liveTurn?.thinking.length,
    liveTurn?.steps.length,
    liveTurn?.narrations.length,
    liveTurn?.openuiLang.length
  ]);

  // Wire clickable OpenUI QuickActions buttons into the composer
  useEffect(() => {
    const onPrompt = (ev: Event) => {
      const prompt = (ev as CustomEvent<{ prompt?: string }>).detail?.prompt;
      if (typeof prompt === "string" && prompt.trim()) {
        setDraft(prompt.trim());
      }
    };
    window.addEventListener("invariagate:openui-prompt", onPrompt);
    return () => window.removeEventListener("invariagate:openui-prompt", onPrompt);
  }, []);

  const newSession = () => {
    const s: ChatSession = {
      id: makeConvId(),
      traceId: activeSession?.traceId || null,
      title: "New Case Chat",
      messages: [],
      updatedAt: new Date().toISOString()
    };
    setSessions((prev) => [s, ...prev]);
    setActiveId(s.id);
    setLiveTurn(null);
  };

  const setSessionCase = (traceId: string) => {
    if (!activeSession) return;
    const nextTrace = traceId || null;
    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? { ...s, traceId: nextTrace, updatedAt: new Date().toISOString() }
          : s
      )
    );
  };

  const runLiveTool = async (
    toolName: "ledger_verify_chain" | "security_regression_run" | "kill_switch_status"
  ) => {
    if (!activeSession || toolBusy || sending) return;
    setToolBusy(toolName);
    const startedAt = new Date().toISOString();
    const t0 = performance.now();
    try {
      let summary = "";
      let detail = "";
      let ok = true;
      let verbActive = "Running";
      let verbDone = "Ran";
      if (toolName === "ledger_verify_chain") {
        verbActive = "Verifying";
        verbDone = "Verified";
        const v = await api.verifyLedger();
        ok = v.valid;
        summary = `Ledger chain is ${v.valid ? "VALID" : "TAMPERED"} (${v.total_records} receipts)`;
        detail = JSON.stringify(v, null, 2);
      } else if (toolName === "security_regression_run") {
        verbActive = "Probing";
        verbDone = "Probed";
        const r = await api.runSecurityRegression();
        ok = r.all_passed;
        summary = `${r.passed}/${r.total_probes} probes PASS (avg ${r.avg_latency_us.toFixed(0)}µs, p95 ${r.p95_latency_us}µs)`;
        detail = JSON.stringify(r, null, 2);
      } else {
        verbActive = "Checking";
        verbDone = "Checked";
        const g = await api.getGuardStatus();
        ok = !g.kill_switch.global_enabled;
        summary = `Kill switch ${g.kill_switch.global_enabled ? "ENGAGED" : "ARMED"} · ${g.counters.total_evaluations} evals · ${g.counters.denied_count} denied`;
        detail = JSON.stringify(g, null, 2);
      }
      const ms = Math.round(performance.now() - t0);
      const openuiLang = [
        `root = ResponseStack([hero, verdict])`,
        `hero = HeroBanner(${JSON.stringify(toolName)}, ${JSON.stringify(summary)}, ${JSON.stringify(ok ? "verified" : "blocked")}, ${JSON.stringify(ok ? "PASS" : "ALERT")})`,
        `verdict = ActionVerdict(${JSON.stringify(toolName)}, ${JSON.stringify(ok ? "ALLOW" : "DENY")}, ${JSON.stringify(`Completed in ${ms}ms`)})`
      ].join("\n");

      const toolMsg: ChatMessage = {
        id: `m_${Date.now()}_t`,
        role: "assistant",
        steps: [
          {
            kind: "tool",
            title: toolName,
            verb_active: verbActive,
            verb_done: verbDone,
            status: ok ? "ok" : "error",
            started_at: startedAt,
            ended_at: new Date().toISOString(),
            latency_ms: ms,
            args_preview: "{}",
            detail
          }
        ],
        openuiLang,
        durationMs: ms,
        traceId: activeSession.traceId,
        createdAt: new Date().toISOString()
      };
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? { ...s, messages: [...s.messages, toolMsg], updatedAt: new Date().toISOString() }
            : s
        )
      );
      onToast(ok ? "success" : "error", toolName, summary);
    } catch (e) {
      onToast("error", `${toolName} failed`, String(e));
    } finally {
      setToolBusy(null);
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? draft).trim();
    if (!text || !activeSession || sending) return;
    if (!overrideText) setDraft("");

    const userMsg: ChatMessage = {
      id: `m_${Date.now()}_u`,
      role: "user",
      text,
      traceId: activeSession.traceId,
      createdAt: new Date().toISOString()
    };

    setSessions((prev) =>
      prev.map((s) =>
        s.id === activeSession.id
          ? {
              ...s,
              title: s.messages.length === 0 ? text.slice(0, 28) : s.title,
              messages: [...s.messages, userMsg],
              updatedAt: new Date().toISOString()
            }
          : s
      )
    );

    setSending(true);
    setLiveTurn({
      turnId: "pending",
      startedAtMs: Date.now(),
      thinking: "",
      thinkingDone: false,
      thinkingMs: 0,
      narrations: [],
      steps: [],
      openuiLang: ""
    });

    try {
      const res = await api.openuiCaseChat({
        conversationId: activeSession.id,
        traceId: activeSession.traceId,
        provider: activeProvider || "offline-demo",
        model: activeModel || null,
        message: text
      });

      const assistantId = `m_${Date.now()}_a`;
      const finalOpenUi = res.openui_lang || (res.answer_text ? fallbackToOpenUiLang(res.answer_text) : undefined);
      const assistantMsg: ChatMessage = {
        id: assistantId,
        turnId: res.turn_id,
        role: "assistant",
        thinking: res.thinking || undefined,
        thinkingMs: res.thinking_ms ?? 0,
        narrations: res.narrations || [],
        steps: res.steps || [],
        openuiLang: finalOpenUi,
        error: res.error || undefined,
        durationMs: res.duration_ms ?? 0,
        traceId: activeSession.traceId,
        omegaRunId: res.omega_run_id || null,
        waitingForApproval: Boolean(res.waiting_for_approval),
        provider: res.provider,
        createdAt: new Date().toISOString()
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSession.id
            ? {
                ...s,
                messages: [...s.messages, assistantMsg],
                updatedAt: new Date().toISOString()
              }
            : s
        )
      );

      if (res.error) {
        onToast("error", "OpenUI Chat", res.error);
      }
    } catch (err) {
      onToast("error", "OpenUI Chat Error", String(err));
    } finally {
      setLiveTurn(null);
      setSending(false);
    }
  };

  return (
    <div className="flex h-full min-h-[420px] flex-col gap-2.5 text-xs">
      {/* Top Bar: Session ID + Quick Case Picker + New Chat */}
      <div className="space-y-2 rounded-xl border border-subtle bg-panel/70 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-[10px] text-muted"
            title={activeSession?.id}
          >
            <Hash className="h-3 w-3 shrink-0" />
            {activeSession?.id}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {sessions.length > 0 && (
              <div ref={sessionMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuOpen((v) => !v);
                    setEditingSessionId(null);
                  }}
                  title="Switch, rename, or delete conversation sessions"
                  className="inline-flex max-w-[180px] items-center gap-1.5 rounded-md border border-subtle bg-elevated px-2 py-0.5 text-[10px] font-medium text-primary transition hover:border-accent/50"
                >
                  <span className="truncate">{activeSession?.title || "Sessions"}</span>
                  <ChevronDown className="h-3 w-3 shrink-0 text-muted" />
                </button>
                <AnimatePresence>
                  {sessionMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      className="absolute right-0 z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-subtle bg-panel p-1.5 shadow-xl"
                    >
                      <div className="max-h-64 space-y-0.5 overflow-y-auto">
                        {sessions.map((s) => {
                          const isCurrent = s.id === activeSession?.id;
                          const isEditing = editingSessionId === s.id;
                          return (
                            <div
                              key={s.id}
                              className={`group flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] transition ${
                                isCurrent
                                  ? "bg-accent/12 text-accent"
                                  : "text-primary hover:bg-elevated"
                              }`}
                            >
                              {isEditing ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    renameSession(s.id, editingTitle);
                                  }}
                                  className="flex min-w-0 flex-1 items-center gap-1"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingTitle}
                                    onChange={(e) => setEditingTitle(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Escape") {
                                        e.stopPropagation();
                                        setEditingSessionId(null);
                                      }
                                    }}
                                    className="min-w-0 flex-1 rounded border border-accent/50 bg-canvas px-1.5 py-0.5 text-[11px] text-primary focus:outline-none"
                                  />
                                  <button
                                    type="submit"
                                    title="Save name"
                                    className="rounded p-0.5 text-verified hover:bg-verified/15"
                                  >
                                    <Check className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingSessionId(null)}
                                    title="Cancel"
                                    className="rounded p-0.5 text-muted hover:bg-canvas hover:text-primary"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </form>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveId(s.id);
                                      setSessionMenuOpen(false);
                                    }}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                  >
                                    <span className="truncate font-medium">
                                      {s.title}
                                    </span>
                                    {isCurrent && (
                                      <Check className="h-3 w-3 shrink-0 text-accent" />
                                    )}
                                  </button>
                                  <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition group-hover:opacity-100">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingSessionId(s.id);
                                        setEditingTitle(s.title);
                                      }}
                                      title="Rename session"
                                      aria-label={`Rename ${s.title}`}
                                      className="rounded p-1 text-muted hover:bg-canvas hover:text-primary"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        deleteSession(s.id);
                                      }}
                                      title="Delete session"
                                      aria-label={`Delete ${s.title}`}
                                      className="rounded p-1 text-muted hover:bg-blocked/15 hover:text-blocked"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                const lastOmega = [...(activeSession?.messages || [])]
                  .reverse()
                  .find((m) => m.omegaRunId);
                setOmegaDrawerRunId(lastOmega?.omegaRunId ?? null);
                setOmegaDrawerTab("memory");
                setOmegaDrawerOpen((v) => !v);
              }}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium transition ${
                omegaDrawerOpen
                  ? "border-accent/50 bg-accent/12 text-accent"
                  : "border-subtle bg-elevated text-muted hover:border-accent/40 hover:text-primary"
              }`}
              title="Open Omega Memory, Checkpoints, Fork, Trace & Evals"
            >
              <Brain className="h-3 w-3" /> Omega Studio
            </button>
            <button
              type="button"
              onClick={newSession}
              className="inline-flex items-center gap-1 rounded-md border border-subtle bg-elevated px-2 py-0.5 text-[10px] font-medium text-primary hover:border-accent/50"
              title="Start new tracked conversation"
            >
              <Plus className="h-3 w-3" /> New
            </button>
          </div>
        </div>

        <AnimatedSelect
          value={activeSession?.traceId || ""}
          direction="down"
          align="left"
          title="Select a case for OpenUI Copilot context"
          onChange={(val) => setSessionCase(val)}
          className="w-full [&>button]:w-full [&>button]:justify-between [&>div]:w-full [&>div]:max-h-64 [&>div]:overflow-y-auto"
          options={[
            { value: "", label: "All Cases (no specific case selected)" },
            ...traces.slice(0, 30).map((t) => ({
              value: t.trace_id,
              label: `${t.trace_id.slice(0, 8)} · ${t.user_request.slice(0, 28)}`,
              badge: t.verdict === "VERIFIED" ? "OK" : t.verdict === "S0_BLOCKED" ? "S0" : "HOLD"
            }))
          ]}
        />
      </div>

      <OmegaStudioDrawer
        open={omegaDrawerOpen}
        onClose={() => setOmegaDrawerOpen(false)}
        sessionId={activeSession?.id || "default"}
        activeRunId={omegaDrawerRunId}
        initialTab={omegaDrawerTab}
        onToast={onToast}
      />

      {/* Live Streaming OpenUI Conversation Stream */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {activeSession?.messages.length === 0 && initialOpenUiLang && (
          <div className="rounded-xl border border-subtle bg-panel/60 p-2.5">
            <div className="mb-1.5 flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-muted">
              <Sparkles className="h-3 w-3 text-accent" /> Latest Verified Run Visual
            </div>
            <Renderer library={invariaGateLibrary} response={initialOpenUiLang} />
          </div>
        )}

        {activeSession?.messages.length === 0 && !initialOpenUiLang && !sending && (
          <div className="space-y-3 rounded-2xl border border-dashed border-subtle bg-panel/40 p-4 text-center">
            <div className="text-[11px] font-semibold text-primary">
              OpenGround Ready · Real Tools &amp; Live Proof
            </div>
            <div className="text-[10px] leading-relaxed text-muted">
              Click any real action below to run SQLite diagnostics, SHA-256 verification, security probes, or terminal guard checks with animated OpenUI Lang output.
            </div>
            <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-2">
              {[
                { label: "Verify SHA-256 Ledger Chain", prompt: "Verify the SHA-256 audit ledger chain and summarize integrity" },
                { label: "Check System Health & Tables", prompt: "Check system health, SQLite table counts, and recent traces" },
                { label: "Run 502 Silent-Success Check", prompt: "Check recent SILENT_SUCCESS_BLOCKED cases and explain the DB read-back proof" },
                { label: "Inspect Open Approvals (HITL)", prompt: "List open pending approvals in hitl_queue and summarize risk levels" },
                { label: "Verify Latest TrajectDB Run", prompt: "List recent TrajectDB runs and verify hash-chain integrity of the latest one" },
                { label: "Test Terminal Guard (rm -rf /)", prompt: "Test terminal guard on rm -rf / and show the risk classification" }
              ].map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => void sendMessage(item.prompt)}
                  className="rounded-lg border border-subtle bg-canvas px-2.5 py-2 text-left text-[10.5px] font-medium text-primary transition hover:border-accent/50 hover:text-accent"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSession?.messages.map((msg) => {
          const openuiPayload = msg.openuiLang || (msg.text ? fallbackToOpenUiLang(msg.text) : undefined);
          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className={
                msg.role === "user"
                  ? "ml-auto w-fit max-w-[78%] rounded-2xl rounded-br-md bg-accent/12 px-3.5 py-2 text-[12px] text-primary"
                  : "space-y-2"
              }
            >
              {msg.role === "user" ? (
                <div>
                  <div className="whitespace-pre-wrap break-words leading-relaxed">{msg.text}</div>
                  <div className="mt-0.5 flex items-center justify-end gap-2 font-mono text-[9px] text-muted/80">
                    <span>{fmtTime(msg.createdAt)}</span>
                    {msg.traceId && <span>· {msg.traceId.slice(0, 12)}</span>}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {/* Vertical Runtime Activity Timeline: Thinking + Narrations + Tools */}
                  {(msg.thinking || (msg.narrations && msg.narrations.length > 0) || (msg.steps && msg.steps.length > 0)) && (
                    <div className="ml-1 space-y-1.5 border-l-2 border-subtle pl-3">
                      {msg.thinking && (
                        <div>
                          <button
                            type="button"
                            onClick={() => toggleExpand(`${msg.id}-thought`)}
                            className="flex items-center gap-1.5 font-mono text-[10px] font-medium text-muted transition hover:text-primary"
                          >
                            <Brain className="h-3 w-3 text-accent" />
                            <span>Thought {fmtDuration(msg.thinkingMs ?? 0)}</span>
                            {expandedKeys[`${msg.id}-thought`] ? (
                              <ChevronDown className="h-3 w-3" />
                            ) : (
                              <ChevronRight className="h-3 w-3" />
                            )}
                          </button>
                          <AnimatePresence initial={false}>
                            {expandedKeys[`${msg.id}-thought`] && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.16 }}
                                className="overflow-hidden"
                              >
                                <div className="mt-1 rounded-lg border border-subtle/60 bg-canvas/75 p-2.5">
                                  <MiniMarkdown text={msg.thinking} />
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )}

                      {msg.narrations?.map((narr, nIdx) => (
                        <div key={`${msg.id}-narr-${nIdx}`} className="text-[10px] italic text-muted">
                          {narr}
                        </div>
                      ))}

                      {msg.steps?.map((st, idx) => (
                        <ToolTimelineRow
                          key={`${msg.id}-step-${idx}`}
                          step={st}
                          rowKey={`${msg.id}-step-${idx}`}
                          expanded={Boolean(expandedKeys[`${msg.id}-step-${idx}`])}
                          onToggle={toggleExpand}
                          nowMs={nowMs}
                        />
                      ))}
                    </div>
                  )}

                  {/* OpenUI Lang Renderer Output (ZERO raw markdown renderer) */}
                  {openuiPayload && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22 }}
                      className="rounded-xl border border-subtle bg-panel/75 p-2.5"
                    >
                      <Renderer library={invariaGateLibrary} response={openuiPayload} />
                      {msg.durationMs !== undefined && msg.durationMs > 0 && (
                        <div className="mt-2 flex items-center justify-between border-t border-subtle/60 pt-1.5 font-mono text-[9px] text-muted">
                          <span className="inline-flex items-center gap-1">
                            <Sparkles className="h-2.5 w-2.5 text-accent" /> OpenUI Lang
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-2.5 w-2.5" /> {fmtDuration(msg.durationMs)}
                          </span>
                        </div>
                      )}
                      {msg.omegaRunId && (
                        <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-subtle/60 pt-2 text-[10px]">
                          {(msg.waitingForApproval ||
                            msg.steps?.some(
                              (st) =>
                                st.title === "omega.approval" &&
                                st.detail.toLowerCase().includes("waiting")
                            )) && (
                            <>
                              <button
                                type="button"
                                disabled={omegaBusyMsgId === msg.id}
                                onClick={async () => {
                                  setOmegaBusyMsgId(msg.id);
                                  try {
                                    const r = await api.runtimeResumeOmegaRun(msg.omegaRunId!, true);
                                    onToast("success", `Omega ${r.status}`, r.text.slice(0, 120));
                                    setSessions((prev) =>
                                      prev.map((s) =>
                                        s.id === activeSession?.id
                                          ? {
                                              ...s,
                                              messages: s.messages.map((m) =>
                                                m.id === msg.id
                                                  ? { ...m, waitingForApproval: false }
                                                  : m
                                              )
                                            }
                                          : s
                                      )
                                    );
                                  } catch (e) {
                                    onToast("error", "Approve failed", String(e));
                                  } finally {
                                    setOmegaBusyMsgId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-verified/40 bg-verified/10 px-2 py-0.5 font-semibold text-verified hover:bg-verified/20 disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" /> Approve
                              </button>
                              <button
                                type="button"
                                disabled={omegaBusyMsgId === msg.id}
                                onClick={async () => {
                                  setOmegaBusyMsgId(msg.id);
                                  try {
                                    const r = await api.runtimeResumeOmegaRun(
                                      msg.omegaRunId!,
                                      false,
                                      "Rejected in OpenGround"
                                    );
                                    onToast("info", `Omega ${r.status}`, r.text.slice(0, 120));
                                  } catch (e) {
                                    onToast("error", "Reject failed", String(e));
                                  } finally {
                                    setOmegaBusyMsgId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-blocked/40 bg-blocked/10 px-2 py-0.5 font-semibold text-blocked hover:bg-blocked/20 disabled:opacity-50"
                              >
                                <X className="h-3 w-3" /> Reject
                              </button>
                            </>
                          )}
                          {(
                            [
                              { action: "continue", label: "Continue", icon: Play },
                              { action: "pause", label: "Pause", icon: Pause },
                              { action: "cancel", label: "Cancel", icon: Square },
                              { action: "fork", label: "Fork", icon: GitFork }
                            ] as const
                          ).map((btn) => {
                            const Icon = btn.icon;
                            return (
                              <button
                                key={btn.action}
                                type="button"
                                disabled={omegaBusyMsgId === msg.id}
                                onClick={async () => {
                                  setOmegaBusyMsgId(msg.id);
                                  try {
                                    await api.runtimeOmegaRunAction(msg.omegaRunId!, btn.action);
                                    onToast("success", `Omega ${btn.label}`, msg.omegaRunId!);
                                  } catch (e) {
                                    onToast("error", `${btn.label} failed`, String(e));
                                  } finally {
                                    setOmegaBusyMsgId(null);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded-md border border-subtle bg-elevated px-1.5 py-0.5 text-muted hover:border-accent/40 hover:text-primary disabled:opacity-50"
                              >
                                <Icon className="h-2.5 w-2.5" /> {btn.label}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setSteerMsgId((cur) => (cur === msg.id ? null : msg.id));
                              setSteerText("");
                            }}
                            className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition ${
                              steerMsgId === msg.id
                                ? "border-accent/50 bg-accent/12 text-accent"
                                : "border-subtle bg-elevated text-muted hover:border-accent/40 hover:text-primary"
                            }`}
                          >
                            <ArrowUp className="h-2.5 w-2.5" /> Steer
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOmegaDrawerRunId(msg.omegaRunId!);
                              setOmegaDrawerTab("checkpoints");
                              setOmegaDrawerOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-subtle bg-elevated px-1.5 py-0.5 text-muted hover:border-accent/40 hover:text-primary"
                          >
                            <History className="h-2.5 w-2.5" /> Checkpoints
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOmegaDrawerRunId(msg.omegaRunId!);
                              setOmegaDrawerTab("trace");
                              setOmegaDrawerOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-md border border-subtle bg-elevated px-1.5 py-0.5 text-muted hover:border-accent/40 hover:text-primary"
                          >
                            <Sparkles className="h-2.5 w-2.5" /> Trace
                          </button>
                          <button
                            type="button"
                            title="Thumbs up feedback"
                            onClick={() => {
                              void api
                                .runtimeOmegaSubmitFeedback(msg.omegaRunId!, "openground_rating", 1, "Helpful")
                                .then(() => onToast("success", "Feedback saved", "Score: 1"))
                                .catch((e) => onToast("error", "Feedback failed", String(e)));
                            }}
                            className="rounded-md border border-subtle bg-elevated p-1 text-muted hover:border-verified/40 hover:text-verified"
                          >
                            <ThumbsUp className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            title="Thumbs down feedback"
                            onClick={() => {
                              void api
                                .runtimeOmegaSubmitFeedback(msg.omegaRunId!, "openground_rating", 0, "Needs work")
                                .then(() => onToast("info", "Feedback saved", "Score: 0"))
                                .catch((e) => onToast("error", "Feedback failed", String(e)));
                            }}
                            className="rounded-md border border-subtle bg-elevated p-1 text-muted hover:border-blocked/40 hover:text-blocked"
                          >
                            <ThumbsDown className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      )}
                      {msg.omegaRunId && steerMsgId === msg.id && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const trimmed = steerText.trim();
                            if (!trimmed) return;
                            setOmegaBusyMsgId(msg.id);
                            try {
                              await api.runtimeOmegaRunAction(msg.omegaRunId!, "steer", trimmed);
                              onToast("success", "Omega Steered", trimmed.slice(0, 120));
                              setSteerText("");
                              setSteerMsgId(null);
                            } catch (err) {
                              onToast("error", "Steer failed", String(err));
                            } finally {
                              setOmegaBusyMsgId(null);
                            }
                          }}
                          className="mt-1.5 flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            autoFocus
                            value={steerText}
                            onChange={(e) => setSteerText(e.target.value)}
                            placeholder="Send steering instruction to this Omega run..."
                            className="min-w-0 flex-1 rounded-lg border border-accent/40 bg-canvas px-2.5 py-1 text-[11px] text-primary placeholder:text-muted/60 focus:border-accent focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={omegaBusyMsgId === msg.id || !steerText.trim()}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[10px] font-semibold text-canvas transition hover:opacity-90 disabled:opacity-50"
                          >
                            Send
                          </button>
                        </form>
                      )}
                    </motion.div>
                  )}

                  {msg.error && (
                    <div className="flex items-start gap-2 rounded-xl border border-blocked/40 bg-blocked/10 p-2.5 text-[10px] text-primary">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blocked" />
                      <span>{msg.error}</span>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          );
        })}

        {/* LIVE STREAMING TURN (Real-time Thinking, Narrations, Active Tools, Live OpenUI Lang!) */}
        {sending && liveTurn && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-2"
          >
            <div className="ml-1 space-y-1.5 border-l-2 border-accent/50 pl-3">
              {/* Live Thinking Header with Shimmer + Working Timer + Markdown Body */}
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-medium">
                  <Brain className="h-3 w-3 animate-pulse text-accent" />
                  {liveTurn.thinkingDone ? (
                    <span className="text-muted">Thought {fmtDuration(liveTurn.thinkingMs)}</span>
                  ) : (
                    <span className="ig-shimmer-text font-semibold">
                      Thinking... {fmtDuration(nowMs - liveTurn.startedAtMs)}
                    </span>
                  )}
                </div>
                {liveTurn.thinking && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="max-h-40 overflow-y-auto rounded-lg border border-accent/25 bg-canvas/80 p-2"
                  >
                    <MiniMarkdown text={liveTurn.thinking} />
                  </motion.div>
                )}
              </div>

              {/* Live Narrations */}
              {liveTurn.narrations.map((n, idx) => (
                <motion.div
                  key={`live-narr-${idx}`}
                  initial={{ opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="flex items-center justify-between gap-2 text-[10px] italic text-muted"
                >
                  <span>{n.text}</span>
                  <span className="shrink-0 font-mono text-[8.5px] opacity-70">
                    {fmtTime(n.timestamp)}
                  </span>
                </motion.div>
              ))}

              {/* Live Tool Call Rows */}
              {liveTurn.steps.map((st, idx) => (
                <ToolTimelineRow
                  key={`live-step-${idx}`}
                  step={st}
                  rowKey={`live-step-${idx}`}
                  expanded={Boolean(expandedKeys[`live-step-${idx}`])}
                  onToggle={toggleExpand}
                  nowMs={nowMs}
                />
              ))}
            </div>

            {/* Live OpenUI Lang Progressive Render */}
            {liveTurn.openuiLang &&
              liveTurn.openuiLang.includes("root =") && (
                <motion.div
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-xl border border-accent/35 bg-panel/80 p-2.5"
                >
                  <Renderer library={invariaGateLibrary} response={liveTurn.openuiLang} />
                </motion.div>
              )}

            {!liveTurn.thinking && liveTurn.steps.length === 0 && !liveTurn.openuiLang && (
              <div className="flex items-center gap-2 rounded-xl border border-subtle bg-panel/60 px-3 py-2 font-mono text-[10px]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" />
                <span className="ig-shimmer-text font-medium">
                  Connecting to {activeModel || activeProvider}... {fmtDuration(nowMs - liveTurn.startedAtMs)}
                </span>
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* Composer */}
      <div className="shrink-0 space-y-2 rounded-2xl border border-subtle bg-panel/90 p-2.5 shadow-sm transition-shadow focus-within:border-accent/60 focus-within:shadow-[0_0_0_3px_rgba(249,115,22,0.12)]">
        <div className="flex flex-wrap items-center gap-1.5 px-0.5">
          <button
            type="button"
            disabled={Boolean(toolBusy) || sending}
            onClick={() => void runLiveTool("ledger_verify_chain")}
            className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-0.5 font-mono text-[9px] font-semibold text-primary transition hover:border-verified/50 hover:text-verified disabled:opacity-40"
            title="Run live SHA-256 audit chain verification"
          >
            <ShieldCheck className="h-2.5 w-2.5 text-verified" />
            {toolBusy === "ledger_verify_chain" ? "Verifying..." : "Verify Chain"}
          </button>
          <button
            type="button"
            disabled={Boolean(toolBusy) || sending}
            onClick={() => void runLiveTool("security_regression_run")}
            className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-0.5 font-mono text-[9px] font-semibold text-primary transition hover:border-accent/50 hover:text-accent disabled:opacity-40"
            title="Run 15-probe offline Rust security regression suite"
          >
            <ShieldAlert className="h-2.5 w-2.5 text-accent" />
            {toolBusy === "security_regression_run" ? "Probing..." : "15 Probes"}
          </button>
          <button
            type="button"
            disabled={Boolean(toolBusy) || sending}
            onClick={() => void runLiveTool("kill_switch_status")}
            className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-0.5 font-mono text-[9px] font-semibold text-primary transition hover:border-primary/40 disabled:opacity-40"
            title="Inspect live kill switch and guard counters"
          >
            <Wrench className="h-2.5 w-2.5 text-muted" />
            {toolBusy === "kill_switch_status" ? "Checking..." : "Guard"}
          </button>
          <span className="ml-auto rounded-md border border-subtle bg-elevated/70 px-1.5 py-0.5 font-mono text-[9px] text-muted">
            {toolCount} tools
          </span>
        </div>

        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            rows={2}
            placeholder={
              activeSession?.traceId
                ? `Ask Copilot about case ${activeSession.traceId.slice(0, 10)}...`
                : "Ask about any case, SQL table, terminal guard, or live tool..."
            }
            className="min-h-[44px] flex-1 resize-none rounded-xl border border-subtle/80 bg-canvas px-3 py-2 text-[11px] leading-relaxed text-primary placeholder:text-muted focus:border-accent/60 focus:outline-none"
          />

          <button
            type="button"
            disabled={sending || !draft.trim()}
            onClick={() => void sendMessage()}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
              sending
                ? "bg-primary text-canvas shadow-md"
                : draft.trim()
                  ? "bg-accent text-white shadow-sm hover:opacity-90 active:scale-95"
                  : "border border-subtle bg-elevated text-muted"
            }`}
            aria-label={sending ? "Streaming OpenUI response" : "Send message"}
            title={sending ? "Streaming live OpenUI..." : "Send (Enter)"}
          >
            <AnimatePresence mode="wait" initial={false}>
              {sending || toolBusy ? (
                <motion.div
                  key="grid"
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.6, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className="grid grid-cols-3 gap-[3px]"
                >
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <motion.span
                      key={i}
                      className="h-[4px] w-[4px] rounded-[1px] bg-current"
                      animate={{ opacity: [0.22, 1, 0.22], scale: [0.85, 1.1, 0.85] }}
                      transition={{
                        duration: 0.9,
                        repeat: Infinity,
                        delay: (i % 3) * 0.12 + Math.floor(i / 3) * 0.08,
                        ease: "easeInOut"
                      }}
                    />
                  ))}
                </motion.div>
              ) : (
                <motion.span
                  key="send"
                  initial={{ scale: 0.7, opacity: 0, y: 2 }}
                  animate={{ scale: 1, opacity: 1, y: 0 }}
                  exit={{ scale: 0.7, opacity: 0, y: -2 }}
                  transition={{ duration: 0.15 }}
                  className="flex items-center justify-center"
                >
                  <ArrowUp className="h-4 w-4 stroke-[2.5]" />
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 px-0.5 pr-6 font-mono text-[9px] text-muted">
          <span className="truncate">
            {activeProvider} · {activeModel || "default"}
            {activeSession?.traceId ? ` · #${activeSession.traceId.slice(0, 8)}` : ""}
          </span>
          <span className="shrink-0">
            {sending && liveTurn
              ? `Live ${fmtDuration(nowMs - liveTurn.startedAtMs)}`
              : "↵ Send"}
          </span>
        </div>
      </div>
    </div>
  );
}
