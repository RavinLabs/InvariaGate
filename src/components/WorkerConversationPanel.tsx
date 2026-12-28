import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { listen } from "@tauri-apps/api/event";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  GitFork,
  ShieldAlert,
  User,
  Wrench
} from "lucide-react";
import type { AgentRunResult, AgentStreamEvent } from "../api";
import { StreamingMarkdown } from "./StreamingMarkdown";

interface SubagentItem {
  agentId: string;
  status: "running" | "ok" | "error";
  latencyMs?: number;
}

type FeedItem =
  | { id: string; kind: "thought"; text: string; latencyMs?: number; done: boolean }
  | { id: string; kind: "narration"; text: string; done: boolean }
  | {
      id: string;
      kind: "tool";
      callId: string;
      toolName: string;
      verbActive: string;
      verbDone?: string;
      status: "calling" | "ok" | "blocked" | "warn" | "error";
      latencyMs?: number;
      argsPreview?: string;
      detail?: string;
      subagents: SubagentItem[];
    };

interface WorkerConversationPanelProps {
  slot: number;
  jobId?: string | null;
  prompt?: string | null;
  provider?: string;
  isRunning: boolean;
  result?: AgentRunResult | null;
}

function buildFeedFromEvents(events: AgentStreamEvent[]): FeedItem[] {
  const out: FeedItem[] = [];
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (ev.event === "thinking.done" && ev.detail) {
      out.push({
        id: `th-hist-${i}`,
        kind: "thought",
        text: ev.detail,
        latencyMs: ev.latency_ms ?? undefined,
        done: true
      });
    } else if (ev.event === "narration.done" && ev.detail) {
      out.push({
        id: `nr-hist-${i}`,
        kind: "narration",
        text: ev.detail,
        done: true
      });
    } else if (ev.event === "tool.call" && ev.call_id) {
      if (!out.some((x) => x.kind === "tool" && x.callId === ev.call_id)) {
        out.push({
          id: `tool-${ev.call_id}`,
          kind: "tool",
          callId: ev.call_id,
          toolName: ev.tool_name ?? "tool",
          verbActive: ev.verb_active ?? "Running",
          status: "calling",
          argsPreview: ev.args_preview ?? undefined,
          subagents: []
        });
      }
    } else if (ev.event === "subagent.start" && ev.parent_call_id) {
      const parent = out.find(
        (x): x is Extract<FeedItem, { kind: "tool" }> =>
          x.kind === "tool" && x.callId === ev.parent_call_id
      );
      if (parent && !parent.subagents.some((s) => s.agentId === ev.agent_id)) {
        parent.subagents.push({ agentId: ev.agent_id, status: "running" });
      }
    } else if (ev.event === "subagent.done" && ev.parent_call_id) {
      const parent = out.find(
        (x): x is Extract<FeedItem, { kind: "tool" }> =>
          x.kind === "tool" && x.callId === ev.parent_call_id
      );
      const sa = parent?.subagents.find((s) => s.agentId === ev.agent_id);
      if (sa) {
        sa.status = ev.status === "ok" ? "ok" : "error";
        sa.latencyMs = ev.latency_ms ?? undefined;
      }
    } else if (ev.event === "tool.result" && ev.call_id) {
      const item = out.find(
        (x): x is Extract<FeedItem, { kind: "tool" }> =>
          x.kind === "tool" && x.callId === ev.call_id
      );
      if (item) {
        item.verbDone = ev.verb_done ?? "Ran";
        item.status = (ev.status as Extract<FeedItem, { kind: "tool" }>["status"]) ?? "ok";
        item.latencyMs = ev.latency_ms ?? undefined;
        item.detail = ev.detail ?? undefined;
      }
    }
  }
  return out;
}

export function WorkerConversationPanel({
  slot,
  jobId,
  prompt,
  provider,
  isRunning,
  result
}: WorkerConversationPanelProps) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [openThoughts, setOpenThoughts] = useState<Record<string, boolean>>({});
  const [openTools, setOpenTools] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const trackedJobRef = useRef<string | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const handleScrollBody = () => {
    const el = scrollBodyRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
    stickToBottomRef.current = nearBottom;
    setShowJumpBottom(!nearBottom && isRunning);
  };

  useEffect(() => {
    const el = scrollBodyRef.current;
    if (el && isRunning && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [items, isRunning]);

  // Reset or hydrate full chronological history when switching workers or finishing
  useEffect(() => {
    trackedJobRef.current = jobId ?? result?.job_id ?? null;
    if (isRunning) {
      setItems([]);
      setOpenThoughts({});
      setOpenTools({});
      setErrorMsg(null);
      stickToBottomRef.current = true;
      return;
    }
    if (result) {
      setErrorMsg(result.error || null);
      const rebuilt = buildFeedFromEvents(result.events || []);
      if (rebuilt.length === 0 && result.final_answer) {
        rebuilt.push({
          id: "final-fallback",
          kind: "narration",
          text: result.final_answer,
          done: true
        });
      }
      setItems(rebuilt);
    }
  }, [slot, jobId, isRunning, result]);

  // StrictMode-safe chronological live event stream (zero duplicates!)
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    listen<AgentStreamEvent>("agent:stream", (ev) => {
      if (disposed) return;
      const p = ev.payload;
      if (p.slot !== slot && (!trackedJobRef.current || p.job_id !== trackedJobRef.current)) {
        return;
      }

      if (p.event === "turn.start") {
        trackedJobRef.current = p.job_id;
        setItems([]);
        setOpenThoughts({});
        setOpenTools({});
        setErrorMsg(null);
        return;
      }

      if (p.event === "thinking.delta" && p.delta) {
        setItems((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.kind === "thought" && !last.done) {
            return [...prev.slice(0, -1), { ...last, text: last.text + p.delta }];
          }
          const id = `th-${Date.now()}-${prev.length}`;
          return [...prev, { id, kind: "thought", text: p.delta!, done: false }];
        });
        return;
      }

      if (p.event === "thinking.done") {
        setItems((prev) => {
          const idx = [...prev].map((x) => x.kind === "thought" && !x.done).lastIndexOf(true);
          if (idx >= 0) {
            const copy = [...prev];
            const t = copy[idx] as Extract<FeedItem, { kind: "thought" }>;
            copy[idx] = { ...t, done: true, latencyMs: p.latency_ms ?? undefined };
            return copy;
          }
          return prev;
        });
        return;
      }

      if (p.event === "narration" && p.delta) {
        setItems((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.kind === "narration" && !last.done) {
            return [...prev.slice(0, -1), { ...last, text: last.text + p.delta }];
          }
          const id = `nr-${Date.now()}-${prev.length}`;
          return [...prev, { id, kind: "narration", text: p.delta!, done: false }];
        });
        return;
      }

      if (p.event === "narration.done") {
        setItems((prev) => {
          const idx = [...prev].map((x) => x.kind === "narration" && !x.done).lastIndexOf(true);
          if (idx >= 0) {
            const copy = [...prev];
            const n = copy[idx] as Extract<FeedItem, { kind: "narration" }>;
            copy[idx] = { ...n, done: true };
            return copy;
          }
          return prev;
        });
        return;
      }

      if (p.event === "tool.call" && p.call_id) {
        setItems((prev) => {
          if (prev.some((x) => x.kind === "tool" && x.callId === p.call_id)) return prev;
          return [
            ...prev,
            {
              id: `tool-${p.call_id}`,
              kind: "tool",
              callId: p.call_id!,
              toolName: p.tool_name ?? "tool",
              verbActive: p.verb_active ?? "Calling",
              argsPreview: p.args_preview ?? undefined,
              status: "calling",
              subagents: []
            }
          ];
        });
        return;
      }

      if (p.event === "subagent.start" && p.parent_call_id) {
        setItems((prev) =>
          prev.map((x) =>
            x.kind === "tool" && x.callId === p.parent_call_id
              ? {
                  ...x,
                  subagents: x.subagents.some((s) => s.agentId === p.agent_id)
                    ? x.subagents
                    : [...x.subagents, { agentId: p.agent_id, status: "running" }]
                }
              : x
          )
        );
        return;
      }

      if (p.event === "subagent.done" && p.parent_call_id) {
        setItems((prev) =>
          prev.map((x) =>
            x.kind === "tool" && x.callId === p.parent_call_id
              ? {
                  ...x,
                  subagents: x.subagents.map((sa) =>
                    sa.agentId === p.agent_id
                      ? {
                          ...sa,
                          status: p.status === "ok" ? "ok" : "error",
                          latencyMs: p.latency_ms ?? undefined
                        }
                      : sa
                  )
                }
              : x
          )
        );
        return;
      }

      if (p.event === "tool.result" && p.call_id) {
        setItems((prev) =>
          prev.map((x) =>
            x.kind === "tool" && x.callId === p.call_id
              ? {
                  ...x,
                  verbDone: p.verb_done ?? "Called",
                  status: (p.status as Extract<FeedItem, { kind: "tool" }>["status"]) ?? "ok",
                  latencyMs: p.latency_ms ?? undefined,
                  detail: p.detail ?? undefined
                }
              : x
          )
        );
        return;
      }

      if (p.event === "turn.error" && p.error) {
        setErrorMsg(p.error);
      }
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [slot]);

  if (!isRunning && !prompt && !result && items.length === 0) {
    return (
      <div className="glass-card flex min-h-[320px] flex-1 items-center justify-center rounded-2xl px-4 py-6 text-xs text-muted">
        Click any Scenario on the left to enqueue a customer prompt — Worker #{slot} will stream its thinking, tool calls, and answer right here.
      </div>
    );
  }

  return (
    <div className="glass-card flex min-h-[340px] flex-1 flex-col overflow-hidden rounded-2xl p-3.5">
      {/* Pinned Header */}
      <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              isRunning ? "animate-ping bg-accent" : errorMsg ? "bg-mismatch" : "bg-verified"
            }`}
          />
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
            Worker #{slot} · Live Agent Session
          </span>
          {provider && (
            <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-muted">
              {provider}
            </span>
          )}
        </div>
        {result && !isRunning && (
          <span className="font-mono text-[10px] text-muted">
            {result.rounds_used} rounds · {result.tools_called} tools ·{" "}
            {result.subagents_spawned} subagents · {result.total_latency_ms}ms
          </span>
        )}
      </div>

      {/* Smooth Internally Scrollable Chronological Conversation */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollBodyRef}
          onScroll={handleScrollBody}
          className="h-full space-y-2 overflow-y-auto overscroll-contain pr-1.5"
        >
          {/* Customer Prompt */}
          {prompt && (
            <div className="flex items-start gap-2 rounded-xl border border-accent/25 bg-accent/8 px-3 py-2">
              <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <div className="min-w-0 text-xs leading-relaxed text-primary">{prompt}</div>
            </div>
          )}

          {/* Interleaved chronological stream: Thought -> Narration -> Tool -> Thought -> Tool -> Answer */}
          {items.map((item) => {
            if (item.kind === "thought") {
              const active = isRunning && !item.done;
              const isOpen = openThoughts[item.id] ?? active;
              return (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-xl border border-subtle/75 bg-canvas/50"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setOpenThoughts((prev) => ({ ...prev, [item.id]: !isOpen }))
                    }
                    className="flex w-full items-center justify-between px-3 py-1.5 text-[10px] font-medium text-muted transition hover:text-primary"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Brain className={`h-3 w-3 ${active ? "animate-pulse text-accent" : "text-muted"}`} />
                      <span className={active ? "ig-shimmer-text font-semibold" : ""}>
                        {active
                          ? "Thinking..."
                          : item.latencyMs !== undefined
                            ? `Thought ${(item.latencyMs / 1000).toFixed(1)}s`
                            : "Thought"}
                      </span>
                    </span>
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.14 }}
                        className="overflow-hidden border-t border-subtle/60 px-3 py-2 text-muted"
                      >
                        <StreamingMarkdown text={item.text} compact />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            }

            if (item.kind === "narration") {
              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-subtle/75 bg-panel/80 px-3 py-2 text-primary"
                >
                  <StreamingMarkdown text={item.text} />
                </div>
              );
            }

            // Tool row with optional nested parallel subagents + expandable args/result
            const isCalling = item.status === "calling";
            const isOpen = openTools[item.id] ?? false;
            return (
              <div
                key={item.id}
                className="overflow-hidden rounded-xl border border-subtle/80 bg-canvas/60"
              >
                <button
                  type="button"
                  onClick={() => setOpenTools((prev) => ({ ...prev, [item.id]: !isOpen }))}
                  className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[11px] transition hover:bg-elevated/45"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {item.toolName === "delegate_subagents" ? (
                      <GitFork className={`h-3.5 w-3.5 shrink-0 ${isCalling ? "text-accent" : "text-muted"}`} />
                    ) : (
                      <Wrench
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isCalling
                            ? "text-accent"
                            : item.status === "error" || item.status === "blocked"
                              ? "text-mismatch"
                              : "text-muted"
                        }`}
                      />
                    )}
                    <span className={`font-semibold ${isCalling ? "ig-shimmer-text" : "text-primary/90"}`}>
                      {isCalling ? item.verbActive : item.verbDone ?? "Ran"}
                    </span>
                    <span className="truncate rounded-md border border-subtle/80 bg-panel/70 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      {item.toolName}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-[9px] text-muted">
                    {item.latencyMs !== undefined && <span>{item.latencyMs}ms</span>}
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" />
                    )}
                  </div>
                </button>

                {/* Nested Parallel Subagents */}
                {item.subagents.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 border-t border-subtle/50 bg-panel/45 px-3 py-1.5">
                    {item.subagents.map((sa, idx) => (
                      <span
                        key={`${sa.agentId}-${idx}`}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                          sa.status === "running"
                            ? "border-accent/40 bg-accent/10 text-accent"
                            : sa.status === "ok"
                              ? "border-verified/40 bg-verified/10 text-verified"
                              : "border-mismatch/40 bg-mismatch/10 text-mismatch"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            sa.status === "running"
                              ? "animate-ping bg-accent"
                              : sa.status === "ok"
                                ? "bg-verified"
                                : "bg-mismatch"
                          }`}
                        />
                        {sa.agentId}
                        {sa.latencyMs !== undefined && ` · ${sa.latencyMs}ms`}
                      </span>
                    ))}
                  </div>
                )}

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.14 }}
                      className="overflow-hidden border-t border-subtle/60 bg-panel/70 p-2.5"
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="min-w-0">
                          <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                            Args
                          </div>
                          <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-subtle/70 bg-canvas/80 p-2 font-mono text-[10px] text-primary/90">
                            {item.argsPreview || "{}"}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                            Result
                          </div>
                          <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-subtle/70 bg-canvas/80 p-2 font-mono text-[10px] text-primary/90">
                            {item.detail || (isCalling ? "running..." : "")}
                          </pre>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}

          {isRunning && items.length === 0 && (
            <div className="ig-shimmer-text px-1 font-mono text-[10px]">
              Waiting for first token from model...
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-mismatch/40 bg-mismatch/10 px-3 py-2 text-[11px] text-mismatch">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-words">{errorMsg}</span>
            </div>
          )}
        </div>

        {showJumpBottom && (
          <button
            type="button"
            onClick={() => {
              const el = scrollBodyRef.current;
              if (el) {
                stickToBottomRef.current = true;
                setShowJumpBottom(false);
                el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
              }
            }}
            className="absolute bottom-2 right-3 rounded-full border border-accent/40 bg-panel/95 px-2.5 py-1 font-mono text-[10px] font-semibold text-accent shadow-md backdrop-blur transition hover:bg-accent/15"
          >
            ↓ Latest
          </button>
        )}
      </div>
    </div>
  );
}
