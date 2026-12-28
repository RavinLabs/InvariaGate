import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { listen } from "@tauri-apps/api/event";
import {
  Brain,
  ChevronDown,
  ChevronRight,
  GitFork,
  Loader2,
  Play,
  ShieldAlert,
  Sparkles,
  Wrench
} from "lucide-react";
import { api, type AgentRunResult, type AgentStreamEvent } from "../api";
import { ToolTimeline, type TimelineStep } from "./ToolTimeline";

interface ToolEntry {
  callId: string;
  toolName: string;
  verbActive: string;
  verbDone?: string;
  argsPreview?: string;
  status: "calling" | "ok" | "blocked" | "warn" | "error";
  latencyMs?: number;
  detail?: string;
  subagents: Array<{
    agentId: string;
    status: "running" | "ok" | "error";
    latencyMs?: number;
    detail?: string;
  }>;
}

interface LiveAgentRunnerProps {
  activeModel?: string | null;
  chaosMode?: string;
  onCompleted?: (result: AgentRunResult) => void;
}

export function LiveAgentRunner({ activeModel, chaosMode = "NONE", onCompleted }: LiveAgentRunnerProps) {
  const [prompt, setPrompt] = useState(
    "Check our live database tables, security kill switch, policy caps, and audit ledger chain in parallel using subagents, then give me a crisp health summary."
  );
  const [running, setRunning] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [thinking, setThinking] = useState("");
  const [thinkingOpen, setThinkingOpen] = useState(true);
  const [narration, setNarration] = useState("");
  const [tools, setTools] = useState<ToolEntry[]>([]);
  const [expandedTool, setExpandedTool] = useState<string | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<AgentRunResult | null>(null);
  const jobRef = useRef<string | null>(null);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<AgentStreamEvent>("agent:stream", (ev) => {
      const p = ev.payload;
      if (!jobRef.current || p.job_id !== jobRef.current) return;

      if (p.event === "thinking.delta" && p.delta) {
        setThinking((prev) => prev + p.delta);
      } else if (p.event === "narration" && p.delta) {
        setNarration((prev) => prev + p.delta);
      } else if (p.event === "tool.call" && p.call_id) {
        setTools((prev) => [
          ...prev,
          {
            callId: p.call_id!,
            toolName: p.tool_name ?? "tool",
            verbActive: p.verb_active ?? "Running",
            argsPreview: p.args_preview ?? undefined,
            status: "calling",
            subagents: []
          }
        ]);
      } else if (p.event === "subagent.start" && p.parent_call_id) {
        setTools((prev) =>
          prev.map((t) =>
            t.callId === p.parent_call_id
              ? {
                  ...t,
                  subagents: [
                    ...t.subagents,
                    { agentId: p.agent_id, status: "running", detail: p.detail ?? undefined }
                  ]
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
                          latencyMs: p.latency_ms ?? undefined,
                          detail: p.detail ?? undefined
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
                  verbDone: p.verb_done ?? "Ran",
                  status: (p.status as ToolEntry["status"]) ?? "ok",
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
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const runAgent = async () => {
    const q = prompt.trim();
    if (!q || running) return;
    const jobId = `ag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    jobRef.current = jobId;
    setActiveJobId(jobId);
    setRunning(true);
    setThinking("");
    setNarration("");
    setTools([]);
    setExpandedTool(null);
    setErrorMsg(null);
    setLastResult(null);
    setThinkingOpen(true);

    try {
      const res = await api.runAutonomousWorker({
        job_id: jobId,
        slot: 1,
        user_request: q,
        chaos_mode: chaosMode,
        model: activeModel || null
      });
      setLastResult(res);
      if (res.error) setErrorMsg(res.error);
      if (res.final_answer && !narration) setNarration(res.final_answer);
      onCompleted?.(res);
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="glass-card rounded-2xl p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-accent/15 text-accent">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
            Live Autonomous Agent (Real Tool-Calling Stream)
          </span>
          {activeJobId && (
            <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-muted">
              {activeJobId}
            </span>
          )}
        </div>
        {lastResult && !lastResult.error && (
          <span className="font-mono text-[10px] text-muted">
            {lastResult.rounds_used} rounds · {lastResult.tools_called} tools ·{" "}
            {lastResult.subagents_spawned} subagents · {lastResult.total_latency_ms}ms
          </span>
        )}
      </div>

      {/* Prompt Composer */}
      <div className="flex items-center gap-2">
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void runAgent();
            }
          }}
          placeholder="Give the autonomous agent any task — it decides which tools & subagents to call..."
          className="min-w-0 flex-1 rounded-xl border border-subtle bg-canvas px-3 py-2 text-xs text-primary outline-none transition focus:border-accent"
        />
        <motion.button
          whileTap={{ scale: 0.95 }}
          type="button"
          disabled={running || !prompt.trim()}
          onClick={() => void runAgent()}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-95 disabled:opacity-50"
        >
          {running ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Running
            </>
          ) : (
            <>
              <Play className="h-3 w-3 fill-current" /> Run Agent
            </>
          )}
        </motion.button>
      </div>

      {/* Honest Error Display */}
      {errorMsg && (
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-mismatch/40 bg-mismatch/10 px-3 py-2 text-[11px] text-mismatch">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{errorMsg}</span>
        </div>
      )}

      {/* Live Streamed Thinking + Dynamic Tool Chain + Parallel Subagents + Narration */}
      {(running || thinking || tools.length > 0 || narration) && (
        <div className="mt-3 space-y-2">
          {/* Collapsible Shimmering ToolTimeline */}
          {(running || tools.length > 0) && (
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
              streaming={running}
              open={timelineOpen}
              onOpenChange={setTimelineOpen}
              activeLabel="Working"
              restingLabel={`${tools.length} ${tools.length === 1 ? "step" : "steps"} · ${lastResult?.subagents_spawned ?? 0} subagents · ${lastResult?.total_latency_ms ?? 0}ms`}
            />
          )}

          {/* Streamed Reasoning / Thinking */}
          {thinking && (
            <div className="overflow-hidden rounded-xl border border-subtle/80 bg-canvas/55">
              <button
                type="button"
                onClick={() => setThinkingOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-1.5 text-[10px] font-semibold text-muted hover:text-primary"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Brain className={`h-3 w-3 text-accent ${running ? "animate-pulse" : ""}`} />
                  {running ? "Thinking..." : `Thought (${lastResult?.thinking_ms ?? 0}ms)`}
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
                    className="overflow-hidden border-t border-subtle/60 px-3 py-2 font-mono text-[10px] leading-relaxed text-muted whitespace-pre-wrap max-h-40 overflow-y-auto"
                  >
                    {thinking}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* Dynamic LLM-Chosen Tool Calls + Nested Parallel Subagents */}
          <AnimatePresence initial={false}>
            {tools.map((t) => {
              const isOpen = expandedTool === t.callId;
              const isCalling = t.status === "calling";
              return (
                <motion.div
                  key={t.callId}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="overflow-hidden rounded-xl border border-subtle/80 bg-canvas/60"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedTool(isOpen ? null : t.callId)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {isCalling ? (
                        <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-accent" />
                      ) : t.toolName === "delegate_subagents" ? (
                        <GitFork className="h-3.5 w-3.5 shrink-0 text-accent" />
                      ) : (
                        <Wrench className="h-3.5 w-3.5 shrink-0 text-verified" />
                      )}
                      <span className="font-semibold text-primary">
                        {isCalling ? t.verbActive : t.verbDone ?? "Ran"}
                      </span>
                      <span className="truncate font-mono text-[10px] text-muted">
                        {t.toolName}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2 font-mono text-[9px]">
                      {t.latencyMs !== undefined && (
                        <span className="text-muted">{t.latencyMs}ms</span>
                      )}
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-bold uppercase ${
                          isCalling
                            ? "border-accent/40 bg-accent/12 text-accent"
                            : t.status === "ok"
                              ? "border-verified/40 bg-verified/12 text-verified"
                              : t.status === "blocked" || t.status === "warn"
                                ? "border-blocked/40 bg-blocked/12 text-blocked"
                                : "border-mismatch/40 bg-mismatch/12 text-mismatch"
                        }`}
                      >
                        {t.status}
                      </span>
                    </div>
                  </button>

                  {/* Parallel Subagent Branches */}
                  {t.subagents.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 border-t border-subtle/50 bg-panel/45 px-3 py-2">
                      {t.subagents.map((sa) => (
                        <span
                          key={sa.agentId}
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
                        className="overflow-hidden border-t border-subtle/60 bg-panel/70 p-2.5"
                      >
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div>
                            <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                              Args
                            </div>
                            <pre className="max-h-32 overflow-auto rounded-lg border border-subtle/70 bg-canvas/70 p-2 font-mono text-[10px] text-primary/90">
                              {t.argsPreview || "{}"}
                            </pre>
                          </div>
                          <div>
                            <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                              Result
                            </div>
                            <pre className="max-h-32 overflow-auto rounded-lg border border-subtle/70 bg-canvas/70 p-2 font-mono text-[10px] text-primary/90">
                              {t.detail || (isCalling ? "waiting..." : "")}
                            </pre>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </AnimatePresence>

          {/* Streamed Final Narration */}
          {narration && (
            <div className="rounded-xl border border-subtle/80 bg-panel/75 px-3 py-2.5 text-xs leading-relaxed text-primary whitespace-pre-wrap">
              {narration}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
