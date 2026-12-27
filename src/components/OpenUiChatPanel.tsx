import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Renderer } from "@openuidev/react-lang";
import {
  AlertCircle,
  ArrowUp,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Hash,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench
} from "lucide-react";
import { api, type CopilotStep } from "../api";
import { invariaGateLibrary } from "../lib/openui-invariagate";
import type { TraceSummary } from "../types";
import { AnimatedSelect } from "./AnimatedSelect";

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
  role: "user" | "assistant";
  text?: string;
  thinking?: string;
  thinkingMs?: number;
  steps?: CopilotStep[];
  openuiLang?: string;
  error?: string;
  traceId?: string | null;
  createdAt: string;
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
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [toolBusy, setToolBusy] = useState<string | null>(null);
  const [toolCount, setToolCount] = useState<number>(22);
  const [streamPreview, setStreamPreview] = useState<Record<string, string>>({});
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const toggleExpand = (key: string) =>
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));

  const activeSession = sessions.find((s) => s.id === activeId) || sessions[0];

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

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [activeSession?.messages.length, sending, streamPreview]);

  // Progressive visual reveal when LLM returns OpenUI Lang (smooth token-by-token render)
  const revealOpenUi = (msgId: string, full: string) => {
    const lines = full.split("\n");
    let i = 1;
    const step = () => {
      setStreamPreview((prev) => ({ ...prev, [msgId]: lines.slice(0, i).join("\n") }));
      if (i < lines.length) {
        i += 1;
        window.setTimeout(step, 45);
      } else {
        setStreamPreview((prev) => {
          const copy = { ...prev };
          delete copy[msgId];
          return copy;
        });
      }
    };
    step();
  };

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

  const runLiveTool = async (toolName: "ledger_verify_chain" | "security_regression_run" | "kill_switch_status") => {
    if (!activeSession || toolBusy || sending) return;
    setToolBusy(toolName);
    try {
      let summary = "";
      let ok = true;
      if (toolName === "ledger_verify_chain") {
        const v = await api.verifyLedger();
        ok = v.valid;
        summary = `Ledger chain: ${v.valid ? "VALID" : "TAMPERED"} (${v.total_records} receipts)`;
      } else if (toolName === "security_regression_run") {
        const r = await api.runSecurityRegression();
        ok = r.all_passed;
        summary = `Security suite: ${r.passed}/${r.total_probes} probes PASS (avg ${r.avg_latency_us.toFixed(0)}us, p95 ${r.p95_latency_us}us)`;
      } else {
        const g = await api.getGuardStatus();
        ok = !g.kill_switch.global_enabled;
        summary = `Kill switch: ${g.kill_switch.global_enabled ? "ENGAGED" : "ARMED"} · ${g.counters.total_evaluations} evals · ${g.counters.denied_count} denied`;
      }
      const toolMsg: ChatMessage = {
        id: `m_${Date.now()}_t`,
        role: "assistant",
        text: `${ok ? "PASS" : "ALERT"} · [${toolName}] ${summary}`,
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
    try {
      const res = await api.openuiCaseChat({
        conversationId: activeSession.id,
        traceId: activeSession.traceId,
        provider: activeProvider || "offline-demo",
        model: activeModel || null,
        message: text
      });

      const assistantId = `m_${Date.now()}_a`;
      const assistantMsg: ChatMessage = {
        id: assistantId,
        role: "assistant",
        text: res.answer_text || undefined,
        thinking: res.thinking || undefined,
        thinkingMs: res.thinking_ms ?? 0,
        steps: res.steps || [],
        openuiLang: res.openui_lang || undefined,
        error: res.error || undefined,
        traceId: activeSession.traceId,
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

      if (res.openui_lang) {
        revealOpenUi(assistantId, res.openui_lang);
      } else if (res.error) {
        onToast("error", "OpenUI Chat", res.error);
      }
    } catch (err) {
      onToast("error", "OpenUI Chat Error", String(err));
    } finally {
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
            {sessions.length > 1 && (
              <AnimatedSelect
                value={activeSession?.id || ""}
                direction="down"
                align="right"
                title="Switch conversation session"
                onChange={(val) => setActiveId(val)}
                options={sessions.map((s) => ({
                  value: s.id,
                  label: s.title
                }))}
              />
            )}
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

        {/* Quick Case Picker (Rounded-square Framer Motion AnimatedSelect) */}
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

      {/* Conversation Stream (Visual OpenUI Rendering Only — No Raw JSON) */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* If latest run emitted real OpenUI Lang and chat is empty, render it cleanly */}
        {activeSession?.messages.length === 0 && initialOpenUiLang && (
          <div className="rounded-xl border border-subtle bg-panel/60 p-2.5">
            <div className="mb-1.5 flex items-center gap-1 font-mono text-[9px] uppercase tracking-wider text-muted">
              <Sparkles className="h-3 w-3 text-accent" /> Latest Verified Run Visual
            </div>
            <Renderer library={invariaGateLibrary} response={initialOpenUiLang} />
          </div>
        )}

        {activeSession?.messages.length === 0 && !initialOpenUiLang && (
          <div className="space-y-3 rounded-2xl border border-dashed border-subtle bg-panel/40 p-4 text-center">
            <div className="text-[11px] font-medium text-primary">
              Case Copilot Ready
            </div>
            <div className="text-[10px] leading-relaxed text-muted">
              Pick a case above, run a live Rust tool, or ask a question. Answers render smoothly as visual OpenUI cards (zero raw JSON).
            </div>
            <div className="flex flex-wrap justify-center gap-1.5 pt-1">
              {[
                "Why was this case held?",
                "Summarize DB read-back",
                "Verify policy & receipt"
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void sendMessage(prompt)}
                  className="rounded-lg border border-subtle bg-canvas px-2.5 py-1 text-[10px] font-medium text-primary transition hover:border-accent/50 hover:text-accent"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {activeSession?.messages.map((msg) => (
          <div
            key={msg.id}
            className={
              msg.role === "user"
                ? "ml-6 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-[11px] text-primary"
                : "space-y-1.5"
            }
          >
            {msg.role === "user" ? (
              <div>
                <div>{msg.text}</div>
                {msg.traceId && (
                  <div className="mt-1 font-mono text-[9px] text-muted">
                    case: {msg.traceId.slice(0, 12)}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {/* Vertical Agentic Thinking + Tool Activity Timeline */}
                {(msg.thinking || (msg.steps && msg.steps.length > 0)) && (
                  <div className="ml-1 space-y-1.5 border-l-2 border-subtle pl-3">
                    {msg.thinking && (
                      <div>
                        <button
                          type="button"
                          onClick={() => toggleExpand(`${msg.id}-thought`)}
                          className="flex items-center gap-1.5 font-mono text-[10px] font-medium text-muted transition hover:text-primary"
                        >
                          <Brain className="h-3 w-3 text-accent" />
                          <span>
                            Thought {((msg.thinkingMs ?? 0) / 1000).toFixed(1)}s
                          </span>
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
                              transition={{ duration: 0.18 }}
                              className="overflow-hidden"
                            >
                              <div className="mt-1 rounded-lg border border-subtle/60 bg-canvas/70 p-2 text-[10px] leading-relaxed text-muted">
                                {msg.thinking}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    {msg.steps?.map((st, idx) => {
                      const k = `${msg.id}-step-${idx}`;
                      const isOpen = Boolean(expandedKeys[k]);
                      return (
                        <div key={k}>
                          <button
                            type="button"
                            onClick={() => toggleExpand(k)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg border border-subtle/70 bg-panel/70 px-2.5 py-1 text-left font-mono text-[10px] transition hover:border-accent/40"
                          >
                            <span className="flex items-center gap-1.5 truncate text-primary">
                              {st.status === "ok" ? (
                                <CheckCircle2 className="h-3 w-3 shrink-0 text-verified" />
                              ) : (
                                <AlertCircle className="h-3 w-3 shrink-0 text-blocked" />
                              )}
                              <span className="text-muted">Tool</span>
                              <span className="font-semibold">{st.title}</span>
                            </span>
                            <span className="flex shrink-0 items-center gap-1 text-[9px] text-muted">
                              {st.latency_ms}ms
                              {isOpen ? (
                                <ChevronDown className="h-2.5 w-2.5" />
                              ) : (
                                <ChevronRight className="h-2.5 w-2.5" />
                              )}
                            </span>
                          </button>
                          <AnimatePresence initial={false}>
                            {isOpen && (
                              <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.18 }}
                                className="overflow-hidden"
                              >
                                <pre className="mt-1 max-h-40 overflow-auto rounded-lg border border-slate-700 bg-slate-900 p-2 font-mono text-[9px] text-slate-100">
                                  {st.detail}
                                </pre>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* OpenUI Visual Card (when emitted) */}
                {msg.openuiLang && (
                  <div className="rounded-xl border border-subtle bg-panel/70 p-2.5">
                    <Renderer
                      library={invariaGateLibrary}
                      response={streamPreview[msg.id] ?? msg.openuiLang}
                    />
                  </div>
                )}

                {/* Natural Answer Text (always clear, never empty box) */}
                {msg.text && (
                  <div className="rounded-xl border border-subtle bg-panel/80 px-3 py-2 text-[11px] leading-relaxed text-primary whitespace-pre-wrap">
                    {msg.text}
                  </div>
                )}

                {/* Honest Error Card */}
                {msg.error && (
                  <div className="flex items-start gap-2 rounded-xl border border-blocked/40 bg-blocked/10 p-2.5 text-[10px] text-primary">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blocked" />
                    <span>{msg.error}</span>
                  </div>
                )}

                {!msg.openuiLang && !msg.text && !msg.error && (
                  <div className="rounded-xl border border-subtle bg-panel/60 px-3 py-2 text-[10px] text-muted">
                    Completed with no text output. Try selecting a different model in the header picker.
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {sending && (
          <div className="flex items-center gap-2 rounded-xl border border-subtle bg-panel/50 px-3 py-2 font-mono text-[10px] text-muted">
            <Sparkles className="h-3.5 w-3.5 animate-pulse text-accent" />
            Generating visual response via {activeModel || activeProvider}...
          </div>
        )}
      </div>

      {/* Premium Studio Chat Composer with Live Tool Chips & Animated Grid Send Button */}
      <div className="shrink-0 space-y-2 rounded-2xl border border-subtle bg-panel/90 p-2.5 shadow-sm transition-shadow focus-within:border-accent/60 focus-within:shadow-[0_0_0_3px_rgba(249,115,22,0.12)]">
        {/* Live Rust Tool Action Strip */}
        <div className="flex flex-wrap items-center gap-1.5 px-0.5">
          <button
            type="button"
            disabled={Boolean(toolBusy) || sending}
            onClick={() => void runLiveTool("ledger_verify_chain")}
            className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-0.5 font-mono text-[9px] font-semibold text-primary transition hover:border-verified/50 hover:text-verified disabled:opacity-40"
            title="Run live SHA-256 audit chain verification"
          >
            <ShieldCheck className="h-2.5 w-2.5 text-verified" />
            {toolBusy === "ledger_verify_chain" ? "Checking..." : "Verify Chain"}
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
            {toolBusy === "kill_switch_status" ? "Reading..." : "Guard"}
          </button>
          <span className="ml-auto rounded-md border border-subtle bg-elevated/70 px-1.5 py-0.5 font-mono text-[9px] text-muted">
            {toolCount} tools
          </span>
        </div>

        {/* Input Row */}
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
                : "Ask about any case, policy, or live tool..."
            }
            className="min-h-[44px] flex-1 resize-none rounded-xl border border-subtle/80 bg-canvas px-3 py-2 text-[11px] leading-relaxed text-primary placeholder:text-muted focus:border-accent/60 focus:outline-none"
          />

          {/* Send / Animated 3x3 Streaming Dot-Grid Button */}
          <button
            type="button"
            disabled={sending || (!draft.trim() && !sending)}
            onClick={() => void sendMessage()}
            className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition ${
              sending
                ? "bg-primary text-canvas shadow-md"
                : draft.trim()
                  ? "bg-accent text-white shadow-sm hover:opacity-90 active:scale-95"
                  : "border border-subtle bg-elevated text-muted"
            }`}
            aria-label={sending ? "Streaming OpenUI response" : "Send message"}
            title={sending ? "Streaming visual OpenUI..." : "Send (Enter)"}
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

        {/* Footer Telemetry Line (clears corner floating icon cleanly) */}
        <div className="flex items-center justify-between gap-2 px-0.5 pr-6 font-mono text-[9px] text-muted">
          <span className="truncate">
            {activeProvider} · {activeModel || "default"}
            {activeSession?.traceId ? ` · #${activeSession.traceId.slice(0, 8)}` : ""}
          </span>
          <span className="shrink-0">{sending ? "Streaming..." : "↵ Send"}</span>
        </div>
      </div>
    </div>
  );
}
