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
import { ToolTimeline, type TimelineStep } from "./ToolTimeline";

interface LiveToolItem {
  callId: string;
  toolName: string;
  verbActive: string;
  verbDone?: string;
  status: "calling" | "ok" | "blocked" | "warn" | "error";
  latencyMs?: number;
  argsPreview?: string;
  detail?: string;
  subagents: Array<{
    agentId: string;
    status: "running" | "ok" | "error";
    latencyMs?: number;
  }>;
}

interface WorkerConversationPanelProps {
  slot: number;
  jobId?: string | null;
  prompt?: string | null;
  provider?: string;
  isRunning: boolean;
  result?: AgentRunResult | null;
}

export function WorkerConversationPanel({
  slot,
  jobId,
  prompt,
  provider,
  isRunning,
  result
}: WorkerConversationPanelProps) {
  const [thinking, setThinking] = useState("");
  const [thinkingOpen, setThinkingOpen] = useState(true);
  const [narration, setNarration] = useState("");
  const [tools, setTools] = useState<LiveToolItem[]>([]);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const trackedJobRef = useRef<string | null>(null);
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);
  const [showJumpBottom, setShowJumpBottom] = useState(false);

  const handleScrollBody = () => {
    const el = scrollBodyRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 72;
    stickToBottomRef.current = nearBottom;
    setShowJumpBottom(!nearBottom && isRunning);
  };

  useEffect(() => {
    const el = scrollBodyRef.current;
    if (el && isRunning && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [thinking, narration, tools.length, isRunning]);

  // Reset / hydrate when switching selected worker or when a new job starts
  useEffect(() => {
    trackedJobRef.current = jobId ?? result?.job_id ?? null;
    if (isRunning) {
      setThinking("");
      setNarration("");
      setTools([]);
      setErrorMsg(null);
      setThinkingOpen(true);
      setTimelineOpen(true);
      return;
    }
    if (result) {
      setNarration(result.final_answer || "");
      setErrorMsg(result.error || null);
      const rebuilt: LiveToolItem[] = [];
      for (const ev of result.events || []) {
        if (ev.event === "tool.call" && ev.call_id) {
          rebuilt.push({
            callId: ev.call_id,
            toolName: ev.tool_name ?? "tool",
            verbActive: ev.verb_active ?? "Running",
            status: "calling",
            argsPreview: ev.args_preview ?? undefined,
            subagents: []
          });
        } else if (ev.event === "subagent.start" && ev.parent_call_id) {
          const parent = rebuilt.find((t) => t.callId === ev.parent_call_id);
          if (parent) {
            parent.subagents.push({ agentId: ev.agent_id, status: "running" });
          }
        } else if (ev.event === "subagent.done" && ev.parent_call_id) {
          const parent = rebuilt.find((t) => t.callId === ev.parent_call_id);
          const sa = parent?.subagents.find((s) => s.agentId === ev.agent_id);
          if (sa) {
            sa.status = ev.status === "ok" ? "ok" : "error";
            sa.latencyMs = ev.latency_ms ?? undefined;
          }
        } else if (ev.event === "tool.result" && ev.call_id) {
          const item = rebuilt.find((t) => t.callId === ev.call_id);
          if (item) {
            item.verbDone = ev.verb_done ?? "Ran";
            item.status = (ev.status as LiveToolItem["status"]) ?? "ok";
            item.latencyMs = ev.latency_ms ?? undefined;
            item.detail = ev.detail ?? undefined;
          }
        }
      }
      setTools(rebuilt);
    }
  }, [slot, jobId, isRunning, result]);

  // Real-time token & tool-call streaming subscription (StrictMode-safe, zero duplicates)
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
        setThinking("");
        setNarration("");
        setTools([]);
        setErrorMsg(null);
      } else if (p.event === "thinking.delta" && p.delta) {
        setThinking((prev) => prev + p.delta);
      } else if (p.event === "narration" && p.delta) {
        setNarration((prev) => prev + p.delta);
      } else if (p.event === "tool.call" && p.call_id) {
        setTools((prev) => {
          if (prev.some((t) => t.callId === p.call_id)) return prev;
          return [
            ...prev,
            {
              callId: p.call_id!,
              toolName: p.tool_name ?? "tool",
              verbActive: p.verb_active ?? "Calling",
              argsPreview: p.args_preview ?? undefined,
              status: "calling",
              subagents: []
            }
          ];
        });
      } else if (p.event === "subagent.start" && p.parent_call_id) {
        setTools((prev) =>
          prev.map((t) =>
            t.callId === p.parent_call_id
              ? {
                  ...t,
                  subagents: t.subagents.some((s) => s.agentId === p.agent_id)
                    ? t.subagents
                    : [...t.subagents, { agentId: p.agent_id, status: "running" }]
                }
              : t
          )
        );
      } else if (p.event === "subagent.done" && p.parent_call_id) {
        setTools((prev) =>
          prev.map((t) =>
            t.callId === p.parent_call_id
              ? {
                  ...t,
                  subagents: t.subagents.map((sa) =>
                    sa.agentId === p.agent_id
                      ? {
                          ...sa,
                          status: p.status === "ok" ? "ok" : "error",
                          latencyMs: p.latency_ms ?? undefined
                        }
                      : sa
                  )
                }
              : t
          )
        );
      } else if (p.event === "tool.result" && p.call_id) {
        setTools((prev) =>
          prev.map((t) =>
            t.callId === p.call_id
              ? {
                  ...t,
                  verbDone: p.verb_done ?? "Called",
                  status: (p.status as LiveToolItem["status"]) ?? "ok",
                  latencyMs: p.latency_ms ?? undefined,
                  detail: p.detail ?? undefined
                }
              : t
          )
        );
      } else if (p.event === "turn.error" && p.error) {
        setErrorMsg(p.error);
      }
    })
      .then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [slot]);

  if (!isRunning && !prompt && !result && !thinking && tools.length === 0 && !narration) {
    return (
      <div className="glass-card flex min-h-[320px] flex-1 items-center justify-center rounded-2xl px-4 py-6 text-xs text-muted">
        Click any Scenario on the left to enqueue a customer prompt — Worker #{slot} will stream its thinking, tool calls, and answer right here.
      </div>
    );
  }

  const allSubagents = tools.flatMap((t) => t.subagents);

  return (
    <div className="glass-card flex min-h-[340px] flex-1 flex-col overflow-hidden rounded-2xl p-3.5">
      {/* Header (pinned) */}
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

      {/* Internally Scrollable Chat Stream (overscroll-contain prevents jitter) */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollBodyRef}
          onScroll={handleScrollBody}
          className="h-full space-y-2.5 overflow-y-auto overscroll-contain pr-1.5"
        >

      {/* Customer Prompt Bubble */}
      {prompt && (
        <div className="flex items-start gap-2 rounded-xl border border-accent/25 bg-accent/8 px-3 py-2">
          <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
          <div className="min-w-0 text-xs leading-relaxed text-primary">{prompt}</div>
        </div>
      )}

      {/* Live Streamed Thinking Accordion */}
      {thinking && (
        <div className="overflow-hidden rounded-xl border border-subtle/80 bg-canvas/55">
          <button
            type="button"
            onClick={() => setThinkingOpen((v) => !v)}
            className="flex w-full items-center justify-between px-3 py-1.5 text-[10px] font-semibold text-muted hover:text-primary"
          >
            <span className="inline-flex items-center gap-1.5">
              <Brain className={`h-3 w-3 text-accent ${isRunning ? "animate-pulse" : ""}`} />
              <span className={isRunning ? "ig-shimmer-text" : ""}>
                {isRunning ? "Thinking..." : `Thought (${result?.thinking_ms ?? 0}ms)`}
              </span>
            </span>
            {thinkingOpen ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
          <AnimatePresence initial={false}>
            {thinkingOpen && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden border-t border-subtle/60 px-3 py-2"
              >
                <div className="max-h-48 overflow-y-auto overscroll-contain text-muted">
                  <StreamingMarkdown text={thinking} compact />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Shimmering Dynamic ToolTimeline */}
      {(isRunning || tools.length > 0) && (
        <ToolTimeline
          steps={tools.map<TimelineStep>((t) => ({
            id: t.callId,
            verb: t.status === "calling" ? t.verbActive : t.verbDone ?? "Ran",
            chip: t.toolName,
            icon: t.toolName === "delegate_subagents" ? GitFork : Wrench,
            latencyMs: t.latencyMs,
            status: t.status
          }))}
          visibleSteps={tools.length}
          streaming={isRunning}
          open={timelineOpen}
          onOpenChange={setTimelineOpen}
          activeLabel="Working"
          restingLabel={`${tools.length} ${tools.length === 1 ? "tool call" : "tool calls"}${allSubagents.length > 0 ? ` · ${allSubagents.length} subagents` : ""}`}
        />
      )}

      {/* Parallel Subagent Pills */}
      {allSubagents.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {allSubagents.map((sa, idx) => (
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

      {/* Streamed Assistant Response (Real-time Markdown) */}
      {narration && (
        <div className="rounded-xl border border-subtle/80 bg-panel/80 px-3 py-2.5 text-primary">
          <StreamingMarkdown text={narration} />
        </div>
      )}

      {/* Waiting indicator before first token */}
      {isRunning && !thinking && tools.length === 0 && !narration && (
        <div className="ig-shimmer-text px-1 font-mono text-[10px]">
          Waiting for first token from model...
        </div>
      )}

      {/* Honest error display */}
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
