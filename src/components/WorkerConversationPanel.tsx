import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowRight,
  Brain,
  ChevronDown,
  ChevronRight,
  GitFork,
  ShieldAlert,
  User,
  Wrench
} from "lucide-react";
import type { AgentRunResult, AgentStreamEvent, OmegaResumeResult } from "../api";
import { HumanJsonView } from "./HumanJsonView";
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

type StepItem = Exclude<FeedItem, { kind: "narration" }>;

type GroupedBlock =
  | { id: string; kind: "narration"; item: Extract<FeedItem, { kind: "narration" }> }
  | { id: string; kind: "work_group"; steps: StepItem[]; isLatest: boolean };

interface WorkerConversationPanelProps {
  slot: number;
  jobId?: string | null;
  prompt?: string | null;
  provider?: string;
  isRunning: boolean;
  result?: AgentRunResult | null;
  onOpenApprovalQueue?: (traceId?: string | null) => void;
  onResumeOmega?: (runId: string, approved: boolean) => Promise<OmegaResumeResult>;
}

function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return "0.1s";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function summarizeWorkGroup(steps: StepItem[], active: boolean): string {
  const tools = steps.filter((s): s is Extract<FeedItem, { kind: "tool" }> => s.kind === "tool");
  const thoughts = steps.filter((s) => s.kind === "thought");
  if (tools.length === 0 && thoughts.length > 0) {
    return active ? "Thinking..." : `Thought (${thoughts.length})`;
  }
  const verbs = Array.from(
    new Set(tools.map((t) => (t.status === "calling" ? t.verbActive : t.verbDone ?? "Ran")))
  );
  const label = verbs.slice(0, 3).join(", ");
  const extra = tools.length > 1 ? ` · ${tools.length} tools` : "";
  return `${label}${extra}`;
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
  result,
  onOpenApprovalQueue,
  onResumeOmega
}: WorkerConversationPanelProps) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [workOpen, setWorkOpen] = useState(true);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [openThoughts, setOpenThoughts] = useState<Record<string, boolean>>({});
  const [openTools, setOpenTools] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [omegaResumeBusy, setOmegaResumeBusy] = useState(false);
  const [omegaResumeResult, setOmegaResumeResult] = useState<OmegaResumeResult | null>(null);
  const [omegaResumeError, setOmegaResumeError] = useState<string | null>(null);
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

  const handleOmegaDecision = async (approved: boolean) => {
    const runId = result?.omega_run_id;
    if (!runId || !onResumeOmega || omegaResumeBusy) return;
    setOmegaResumeBusy(true);
    setOmegaResumeError(null);
    try {
      setOmegaResumeResult(await onResumeOmega(runId, approved));
    } catch (error) {
      setOmegaResumeError(String(error));
    } finally {
      setOmegaResumeBusy(false);
    }
  };

  useEffect(() => {
    setOmegaResumeBusy(false);
    setOmegaResumeResult(null);
    setOmegaResumeError(null);
  }, [jobId]);

  useEffect(() => {
    const el = scrollBodyRef.current;
    if (el && isRunning && stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [items, isRunning]);

  // Expand live while running; auto-collapse under top "Worked for Xs" row when done!
  useEffect(() => {
    trackedJobRef.current = jobId ?? result?.job_id ?? null;
    if (isRunning) {
      setItems([]);
      setWorkOpen(true);
      setOpenGroups({});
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
      // Auto-collapse work trace when finished so final answer stands clean
      setWorkOpen(false);
    } else {
      // Idle slot selected: clear stale items/errors from whichever slot was previously viewed
      setItems([]);
      setErrorMsg(null);
      setOpenGroups({});
      setOpenThoughts({});
      setOpenTools({});
      setWorkOpen(true);
    }
  }, [slot, jobId, isRunning, result]);

  // StrictMode-safe chronological live event stream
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
        setWorkOpen(true);
        setOpenGroups({});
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
          return [
            ...prev,
            { id: `th-${Date.now()}-${prev.length}`, kind: "thought", text: p.delta!, done: false }
          ];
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
          return [
            ...prev,
            { id: `nr-${Date.now()}-${prev.length}`, kind: "narration", text: p.delta!, done: false }
          ];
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

  // Separate final answer from intermediate trace steps & group steps between narrations
  const { workBlocks, finalAnswerText, toolCount, subagentCount } = useMemo(() => {
    let lastNarIdx = -1;
    if (!isRunning) {
      for (let i = items.length - 1; i >= 0; i--) {
        if (items[i].kind === "narration") {
          lastNarIdx = i;
          break;
        }
      }
    }

    const workSlice = lastNarIdx >= 0 ? items.slice(0, lastNarIdx) : items;
    const finalText =
      !isRunning && lastNarIdx >= 0
        ? (items[lastNarIdx] as Extract<FeedItem, { kind: "narration" }>).text
        : !isRunning && result?.final_answer
          ? result.final_answer
          : "";

    const blocks: GroupedBlock[] = [];
    let pending: StepItem[] = [];
    const flush = (isLatest: boolean) => {
      if (pending.length === 0) return;
      blocks.push({
        id: `grp-${pending[0].id}`,
        kind: "work_group",
        steps: pending,
        isLatest
      });
      pending = [];
    };

    for (let i = 0; i < workSlice.length; i++) {
      const it = workSlice[i];
      if (it.kind === "narration") {
        flush(false);
        blocks.push({ id: it.id, kind: "narration", item: it });
      } else {
        pending.push(it);
      }
    }
    flush(true);

    const tCount = workSlice.filter((x) => x.kind === "tool").length;
    const sCount = workSlice.reduce(
      (acc, x) => acc + (x.kind === "tool" ? x.subagents.length : 0),
      0
    );

    return {
      workBlocks: blocks,
      finalAnswerText: finalText,
      toolCount: tCount,
      subagentCount: sCount
    };
  }, [items, isRunning, result?.final_answer]);

  if (!isRunning && !prompt && !result && items.length === 0) {
    return (
      <div className="glass-card flex min-h-[320px] flex-1 items-center justify-center rounded-2xl px-4 py-6 text-xs text-muted">
        Click any Scenario on the left to enqueue a customer prompt — Agent #{slot} will stream its thinking, tool calls, and answer right here.
      </div>
    );
  }

  const totalElapsedLabel = result?.total_latency_ms
    ? `Worked for ${formatDuration(result.total_latency_ms)}`
    : "Worked";

  return (
    <div className="glass-card flex min-h-[340px] flex-1 flex-col overflow-hidden rounded-2xl p-3.5">
      {/* Pinned Header */}
      <div className="mb-2.5 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              isRunning
                ? "animate-ping bg-accent"
                : errorMsg
                  ? "bg-mismatch"
                  : result?.paused_for_hitl
                    ? "bg-amber-400"
                    : result?.verdict === "VERIFIED"
                      ? "bg-verified"
                      : "bg-muted"
            }`}
          />
          <span className="text-[10px] font-bold uppercase tracking-wider text-primary">
            Agent #{slot} · Live Agent Session
          </span>
          {provider && (
            <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-muted">
              {provider}
            </span>
          )}
          {result && !isRunning && (
            <span
              className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                errorMsg
                  ? "border-mismatch/30 bg-mismatch/10 text-mismatch"
                  : result.paused_for_hitl
                    ? "border-amber-600/35 bg-amber-500/15 text-amber-800 dark:border-amber-400/35 dark:bg-amber-400/10 dark:text-amber-300"
                    : result.verdict === "VERIFIED"
                      ? "border-verified/30 bg-verified/10 text-verified"
                      : "border-subtle bg-canvas text-muted"
              }`}
            >
              {errorMsg
                ? "FAILED"
                : result.paused_for_hitl
                  ? "APPROVAL REQUIRED"
                  : result.verdict === "VERIFIED"
                    ? "VERIFIED"
                    : "UNVERIFIED"}
            </span>
          )}
        </div>
        {result && !isRunning && (
          <span className="font-mono text-[10px] text-muted">
            {result.rounds_used} rounds · {result.tools_called} tools ·{" "}
            {result.subagents_spawned} subagents · {formatDuration(result.total_latency_ms)}
          </span>
        )}
      </div>

      {/* Internally Scrollable Conversation Body */}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollBodyRef}
          onScroll={handleScrollBody}
          className="h-full space-y-2.5 overflow-y-auto overscroll-contain pr-1.5"
        >
          {/* 1. Customer Prompt */}
          {prompt && (
            <div className="flex items-start gap-2 rounded-xl border border-accent/25 bg-accent/8 px-3 py-2">
              <User className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" />
              <div className="min-w-0 text-xs leading-relaxed text-primary">{prompt}</div>
            </div>
          )}

          {/* 2. Single Top Lead Collapsible Row: "Working..." -> "Worked for 19.4s" */}
          {(isRunning || workBlocks.length > 0) && (
            <div className="overflow-hidden rounded-xl border border-subtle/80 bg-canvas/45">
              <button
                type="button"
                onClick={() => setWorkOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-medium transition hover:bg-elevated/45"
              >
                <span className="inline-flex items-center gap-1.5">
                  {workOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                  <span className={isRunning ? "ig-shimmer-text font-semibold" : "font-semibold text-muted"}>
                    {isRunning ? "Working" : totalElapsedLabel}
                  </span>
                </span>
                <span className="font-mono text-[9px] text-muted">
                  {toolCount} {toolCount === 1 ? "tool" : "tools"}
                  {subagentCount > 0 ? ` · ${subagentCount} subagents` : ""}
                </span>
              </button>

              <AnimatePresence initial={false}>
                {workOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.16 }}
                    className="overflow-hidden border-t border-subtle/60 bg-panel/35"
                  >
                    <div className="space-y-2 p-2.5">
                      {workBlocks.length === 0 && isRunning && (
                        <div className="ig-shimmer-text px-1 font-mono text-[10px]">
                          Waiting for first token from model...
                        </div>
                      )}

                      {workBlocks.map((block) => {
                        if (block.kind === "narration") {
                          return (
                            <div
                              key={block.id}
                              className="rounded-xl border border-subtle/75 bg-panel/85 px-3 py-2 text-primary"
                            >
                              <StreamingMarkdown text={block.item.text} />
                            </div>
                          );
                        }

                        // Sub-group auto-collapses once narration follows it!
                        const groupActive = isRunning && block.isLatest;
                        const groupOpen = openGroups[block.id] ?? groupActive;
                        const groupMs = block.steps.reduce(
                          (acc, s) => acc + (s.latencyMs ?? 0),
                          0
                        );
                        return (
                          <div
                            key={block.id}
                            className="overflow-hidden rounded-xl border border-subtle/75 bg-canvas/60"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setOpenGroups((prev) => ({ ...prev, [block.id]: !groupOpen }))
                              }
                              className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[10.5px] font-medium text-muted transition hover:bg-elevated/45 hover:text-primary"
                            >
                              <span className="inline-flex min-w-0 items-center gap-1.5">
                                {groupOpen ? (
                                  <ChevronDown className="h-3 w-3 shrink-0" />
                                ) : (
                                  <ChevronRight className="h-3 w-3 shrink-0" />
                                )}
                                <span
                                  className={`truncate ${
                                    groupActive ? "ig-shimmer-text font-semibold" : ""
                                  }`}
                                >
                                  {summarizeWorkGroup(block.steps, groupActive)}
                                </span>
                              </span>
                              <span className="shrink-0 font-mono text-[9px] text-muted">
                                {formatDuration(groupMs)}
                              </span>
                            </button>

                            <AnimatePresence initial={false}>
                              {groupOpen && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: "auto", opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  transition={{ duration: 0.14 }}
                                  className="overflow-hidden border-t border-subtle/50 bg-panel/35"
                                >
                                  <div className="space-y-1.5 p-2">
                                    {block.steps.map((step) => {
                                      if (step.kind === "thought") {
                                        const tActive = isRunning && !step.done;
                                        const tOpen = openThoughts[step.id] ?? tActive;
                                        return (
                                          <div
                                            key={step.id}
                                            className="overflow-hidden rounded-lg border border-subtle/75 bg-canvas/65"
                                          >
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setOpenThoughts((prev) => ({
                                                  ...prev,
                                                  [step.id]: !tOpen
                                                }))
                                              }
                                              className="flex w-full items-center justify-between px-2.5 py-1 text-[10px] font-medium text-muted hover:text-primary"
                                            >
                                              <span className="inline-flex items-center gap-1.5">
                                                <Brain
                                                  className={`h-3 w-3 ${
                                                    tActive
                                                      ? "animate-pulse text-accent"
                                                      : "text-muted"
                                                  }`}
                                                />
                                                <span className={tActive ? "ig-shimmer-text" : ""}>
                                                  {tActive
                                                    ? "Thinking..."
                                                    : `Thought ${formatDuration(step.latencyMs)}`}
                                                </span>
                                              </span>
                                              {tOpen ? (
                                                <ChevronDown className="h-3 w-3" />
                                              ) : (
                                                <ChevronRight className="h-3 w-3" />
                                              )}
                                            </button>
                                            <AnimatePresence initial={false}>
                                              {tOpen && (
                                                <motion.div
                                                  initial={{ height: 0, opacity: 0 }}
                                                  animate={{ height: "auto", opacity: 1 }}
                                                  exit={{ height: 0, opacity: 0 }}
                                                  transition={{ duration: 0.14 }}
                                                  className="overflow-hidden border-t border-subtle/50 px-2.5 py-1.5 text-muted"
                                                >
                                                  <StreamingMarkdown text={step.text} compact />
                                                </motion.div>
                                              )}
                                            </AnimatePresence>
                                          </div>
                                        );
                                      }

                                      // Tool row with HumanJsonView + nested parallel subagents
                                      const isCalling = step.status === "calling";
                                      const tlOpen = openTools[step.id] ?? false;
                                      return (
                                        <div
                                          key={step.id}
                                          className="overflow-hidden rounded-lg border border-subtle/80 bg-canvas/75"
                                        >
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setOpenTools((prev) => ({
                                                ...prev,
                                                [step.id]: !tlOpen
                                              }))
                                            }
                                            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] hover:bg-elevated/45"
                                          >
                                            <div className="flex min-w-0 items-center gap-2">
                                              {step.toolName === "delegate_subagents" ? (
                                                <GitFork
                                                  className={`h-3.5 w-3.5 shrink-0 ${
                                                    isCalling ? "text-accent" : "text-muted"
                                                  }`}
                                                />
                                              ) : (
                                                <Wrench
                                                  className={`h-3.5 w-3.5 shrink-0 ${
                                                    isCalling
                                                      ? "text-accent"
                                                      : step.status === "error" ||
                                                          step.status === "blocked"
                                                        ? "text-mismatch"
                                                        : "text-muted"
                                                  }`}
                                                />
                                              )}
                                              <span
                                                className={`font-semibold ${
                                                  isCalling
                                                    ? "ig-shimmer-text"
                                                    : "text-primary/90"
                                                }`}
                                              >
                                                {isCalling
                                                  ? step.verbActive
                                                  : step.verbDone ?? "Ran"}
                                              </span>
                                              <span className="truncate rounded-md border border-subtle/80 bg-panel/70 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                                                {step.toolName}
                                              </span>
                                            </div>
                                            <div className="flex shrink-0 items-center gap-2 font-mono text-[9px] text-muted">
                                              {step.latencyMs !== undefined && (
                                                <span>{step.latencyMs}ms</span>
                                              )}
                                              {tlOpen ? (
                                                <ChevronDown className="h-3 w-3" />
                                              ) : (
                                                <ChevronRight className="h-3 w-3" />
                                              )}
                                            </div>
                                          </button>

                                          {step.subagents.length > 0 && (
                                            <div className="flex flex-wrap gap-1.5 border-t border-subtle/50 bg-panel/45 px-2.5 py-1.5">
                                              {step.subagents.map((sa, idx) => (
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
                                                  {sa.latencyMs !== undefined &&
                                                    ` · ${sa.latencyMs}ms`}
                                                </span>
                                              ))}
                                            </div>
                                          )}

                                          <AnimatePresence initial={false}>
                                            {tlOpen && (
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
                                                      Parameters
                                                    </div>
                                                    <HumanJsonView
                                                      raw={step.argsPreview}
                                                      emptyLabel="No parameters required"
                                                    />
                                                  </div>
                                                  <div className="min-w-0">
                                                    <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                                                      Result
                                                    </div>
                                                    <HumanJsonView
                                                      raw={step.detail}
                                                      emptyLabel={
                                                        isCalling
                                                          ? "Running tool..."
                                                          : "No output returned"
                                                      }
                                                    />
                                                  </div>
                                                </div>
                                              </motion.div>
                                            )}
                                          </AnimatePresence>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* 3. Clean Final Output (ALWAYS visible outside collapsed "Worked for Xs" row!) */}
          {finalAnswerText && (
            <div className="rounded-xl border border-subtle/80 bg-panel/85 px-3.5 py-2.5 text-primary shadow-sm">
              <StreamingMarkdown text={finalAnswerText} />
            </div>
          )}

          {result?.paused_for_hitl && !isRunning && !omegaResumeResult && (
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-blocked/45 bg-blocked/12 px-3 py-2 text-[11px] text-blocked">
              <div className="flex min-w-0 items-start gap-2">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div className="min-w-0 space-y-0.5">
                  <div className="font-semibold">
                    Paused for Human Approval{result.verdict ? ` · ${result.verdict}` : ""}
                  </div>
                  <div className="text-primary/80">
                    {result.provider === "omega"
                      ? "Omega saved this run at its approval checkpoint. Review the draft, then continue or reject it."
                      : "Inspect the Before / Expected / Actual DB diff and decide to continue."}
                  </div>
                </div>
              </div>
              {result.provider === "omega" && result.omega_run_id && onResumeOmega ? (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={omegaResumeBusy}
                    onClick={() => void handleOmegaDecision(false)}
                    className="rounded-lg border border-mismatch/40 bg-panel px-2.5 py-1 text-[10.5px] font-semibold text-mismatch shadow-sm transition hover:bg-mismatch/10 disabled:opacity-50"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={omegaResumeBusy}
                    onClick={() => void handleOmegaDecision(true)}
                    className="rounded-lg border border-verified/40 bg-panel px-2.5 py-1 text-[10.5px] font-semibold text-verified shadow-sm transition hover:bg-verified/10 disabled:opacity-50"
                  >
                    {omegaResumeBusy ? "Continuing..." : "Approve & Continue"}
                  </button>
                </div>
              ) : onOpenApprovalQueue ? (
                <button
                  type="button"
                  onClick={() => onOpenApprovalQueue(result.trace_id)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blocked/50 bg-panel px-2.5 py-1 text-[10.5px] font-semibold text-primary shadow-sm transition hover:border-accent hover:text-accent"
                >
                  Open Approval Queue
                  <ArrowRight className="h-3 w-3" />
                </button>
              ) : null}
            </div>
          )}

          {omegaResumeError && (
            <div className="rounded-xl border border-mismatch/40 bg-mismatch/10 px-3 py-2 text-[11px] text-mismatch">
              Omega resume failed: {omegaResumeError}
            </div>
          )}

          {omegaResumeResult && (
            <div className="space-y-1 rounded-xl border border-verified/35 bg-verified/10 px-3 py-2.5 text-[11px] text-primary">
              <div className="font-semibold text-verified">Omega run {omegaResumeResult.status}</div>
              {omegaResumeResult.text && <StreamingMarkdown text={omegaResumeResult.text} />}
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
