import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { listen } from "@tauri-apps/api/event";
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  GitBranch,
  Layers,
  ListTree,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wrench,
  XCircle
} from "lucide-react";
import type { AgentStreamEvent } from "../api";
import type { SpanRecord } from "../types";

interface AgenticExecutionViewProps {
  title?: string;
  traceId?: string | null;
  verdict?: string | null;
  verifyLatencyMs?: number | null;
  retriesUsed?: number;
  spans: SpanRecord[];
  selectedSlot?: number | null;
  activeJobId?: string | null;
  isRunning?: boolean;
  runningProvider?: string;
  onClearSlotSelection?: () => void;
}

const SPAN_LABELS: Record<string, string> = {
  context_build: "Context Build",
  llm_propose: "LLM Propose",
  guard_gateway: "Security Gateway",
  policy_guard: "Policy Guard",
  retry: "Retry Loop",
  api_execute: "Action Execute",
  db_readback: "DB Read-Back",
  hitl_enqueue: "Human Approval Gate"
};

function spanLabel(name: string): string {
  return SPAN_LABELS[name] ?? name.replace(/_/g, " ");
}

function SpanIcon({ kind, name }: { kind: string; name: string }) {
  if (name === "retry") return <RotateCcw className="h-3.5 w-3.5" />;
  if (name === "hitl_enqueue") return <ShieldAlert className="h-3.5 w-3.5" />;
  switch (kind) {
    case "LLM":
      return <Brain className="h-3.5 w-3.5" />;
    case "GUARD":
      return <ShieldCheck className="h-3.5 w-3.5" />;
    case "TOOL":
      return <Wrench className="h-3.5 w-3.5" />;
    case "DB":
      return <Database className="h-3.5 w-3.5" />;
    default:
      return <Layers className="h-3.5 w-3.5" />;
  }
}

function statusClasses(status: string): string {
  switch (status) {
    case "OK":
      return "border-verified/45 bg-verified/10 text-verified";
    case "BLOCKED":
    case "WARN":
      return "border-blocked/45 bg-blocked/10 text-blocked";
    case "ERROR":
    case "MISMATCH":
      return "border-mismatch/45 bg-mismatch/10 text-mismatch";
    default:
      return "border-subtle bg-canvas/60 text-muted";
  }
}

function connectorStroke(status: string): string {
  switch (status) {
    case "OK":
      return "text-verified";
    case "BLOCKED":
    case "WARN":
      return "text-blocked";
    case "ERROR":
    case "MISMATCH":
      return "text-mismatch";
    default:
      return "text-muted/50";
  }
}

function formatJsonPreview(raw?: string | null): string {
  if (!raw) return "null";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AgenticExecutionView({
  title,
  traceId,
  verdict,
  verifyLatencyMs,
  retriesUsed = 0,
  spans,
  selectedSlot,
  activeJobId,
  isRunning = false,
  runningProvider,
  onClearSlotSelection
}: AgenticExecutionViewProps) {
  const [viewMode, setViewMode] = useState<"timeline" | "graph">("graph");
  const [expandedSpanId, setExpandedSpanId] = useState<string | null>(null);
  const [selectedGraphSpanId, setSelectedGraphSpanId] = useState<string | null>(null);
  const [liveThinking, setLiveThinking] = useState("");
  const [liveNarration, setLiveNarration] = useState("");
  const [liveTools, setLiveTools] = useState<
    Array<{ name: string; status: string; latencyMs?: number; detail?: string }>
  >([]);

  useEffect(() => {
    setLiveThinking("");
    setLiveNarration("");
    setLiveTools([]);
  }, [activeJobId]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<AgentStreamEvent>("agent:stream", (ev) => {
      const p = ev.payload;
      if (activeJobId && p.job_id !== activeJobId) return;
      if (!activeJobId && selectedSlot && p.slot !== selectedSlot) return;

      if (p.event === "turn.start") {
        setLiveThinking("");
        setLiveNarration("");
        setLiveTools([]);
      } else if (p.event === "thinking.delta" && p.delta) {
        setLiveThinking((prev) => prev + p.delta);
      } else if (p.event === "narration" && p.delta) {
        setLiveNarration((prev) => prev + p.delta);
      } else if (p.event === "tool.call" && p.tool_name) {
        setLiveTools((prev) => [...prev, { name: p.tool_name!, status: "calling" }]);
      } else if (p.event === "tool.result" && p.tool_name) {
        setLiveTools((prev) =>
          prev.map((t) =>
            t.name === p.tool_name && t.status === "calling"
              ? {
                  ...t,
                  status: p.status ?? "ok",
                  latencyMs: p.latency_ms ?? undefined,
                  detail: p.detail ?? undefined
                }
              : t
          )
        );
      }
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [activeJobId, selectedSlot]);

  const orderedSpans = useMemo(
    () => [...spans].sort((a, b) => a.step_order - b.step_order),
    [spans]
  );

  const activeGraphSpan =
    orderedSpans.find((s) => s.span_id === selectedGraphSpanId) ??
    orderedSpans[orderedSpans.length - 1] ??
    null;

  const isHeld =
    verdict === "S0_BLOCKED" ||
    verdict === "SILENT_SUCCESS_BLOCKED" ||
    verdict === "GUARD_BLOCKED";

  const isVerified = verdict === "VERIFIED";

  return (
    <div className="glass-card rounded-2xl p-3.5">
      {/* Header Bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            {selectedSlot ? `Worker #${selectedSlot} Agent Trace` : "Agentic Execution"}
          </span>
          {selectedSlot && onClearSlotSelection && (
            <button
              type="button"
              onClick={onClearSlotSelection}
              className="rounded-lg border border-subtle bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted transition hover:border-accent/45 hover:text-primary"
            >
              Show latest
            </button>
          )}
          {title && (
            <span className="truncate rounded-md border border-subtle/80 bg-canvas/70 px-2 py-0.5 text-[10px] font-medium text-primary">
              {title}
            </span>
          )}
          {verdict && (
            <span
              className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                isVerified
                  ? "border-verified/40 bg-verified/12 text-verified"
                  : isHeld
                    ? "border-blocked/40 bg-blocked/12 text-blocked"
                    : "border-mismatch/40 bg-mismatch/12 text-mismatch"
              }`}
            >
              {verdict}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden font-mono text-[10px] text-muted sm:inline">
            {traceId
              ? `${traceId} · ${verifyLatencyMs ?? 0}ms verify · ${orderedSpans.length} steps · retries: ${retriesUsed}`
              : isRunning
                ? `Executing via ${runningProvider ?? "agent"}...`
                : "Click a worker or run a scenario"}
          </span>

          {/* Timeline | Graph Toggle */}
          <div className="relative flex rounded-xl border border-subtle bg-elevated/60 p-0.5 text-[10px]">
            {(
              [
                { id: "graph", label: "Graph", icon: GitBranch },
                { id: "timeline", label: "Tool Chain", icon: ListTree }
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = viewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setViewMode(opt.id)}
                  className={`relative flex items-center gap-1 rounded-lg px-2 py-1 font-semibold transition ${
                    active ? "text-primary" : "text-muted hover:text-primary"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="execViewMode"
                      transition={{ type: "spring", stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-lg border border-accent/40 bg-accent/15"
                    />
                  )}
                  <Icon className="relative z-10 h-3 w-3" />
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Empty / Live Streaming State */}
      {orderedSpans.length === 0 ? (
        isRunning ? (
          <div className="space-y-2 rounded-xl border border-accent/35 bg-canvas/55 p-3">
            <div className="flex items-center justify-between text-[10px] font-semibold text-accent">
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 animate-ping rounded-full bg-accent" />
                <span>
                  Streaming live from{" "}
                  <strong className="font-mono text-primary">{runningProvider ?? "llm"}</strong>
                  {selectedSlot ? ` (Worker #${selectedSlot})` : ""}...
                </span>
              </span>
              {activeJobId && (
                <span className="font-mono text-[9px] text-muted">{activeJobId}</span>
              )}
            </div>

            {liveThinking && (
              <div className="rounded-lg border border-subtle/80 bg-panel/75 p-2">
                <div className="mb-1 inline-flex items-center gap-1.5 font-mono text-[9px] font-semibold uppercase text-muted">
                  <Brain className="h-3 w-3 animate-pulse text-accent" /> Thinking (live tokens)
                </div>
                <pre className="max-h-36 overflow-y-auto whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-primary/85">
                  {liveThinking}
                </pre>
              </div>
            )}

            {liveTools.length > 0 && (
              <div className="space-y-1">
                {liveTools.map((lt, idx) => (
                  <div
                    key={`${lt.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg border border-subtle/80 bg-panel/70 px-2.5 py-1.5 font-mono text-[10px]"
                  >
                    <span className="inline-flex items-center gap-1.5 text-primary">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          lt.status === "calling"
                            ? "animate-pulse bg-accent"
                            : lt.status === "ok"
                              ? "bg-verified"
                              : "bg-mismatch"
                        }`}
                      />
                      <strong>{lt.status === "calling" ? "Calling" : "Called"}</strong>{" "}
                      <span>{lt.name}</span>
                    </span>
                    <span className="text-muted">
                      {lt.latencyMs !== undefined ? `${lt.latencyMs}ms` : "streaming..."}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {liveNarration && (
              <pre className="max-h-28 overflow-y-auto whitespace-pre-wrap rounded-lg border border-subtle/70 bg-panel/60 p-2 font-mono text-[10px] text-primary/90">
                {liveNarration}
              </pre>
            )}

            {!liveThinking && liveTools.length === 0 && !liveNarration && (
              <div className="font-mono text-[10px] text-muted">
                Waiting for first token from model...
              </div>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-subtle/80 bg-canvas/40 py-7 text-xs text-muted">
            <span>No execution steps yet. Click any Worker slot above or run a scenario.</span>
          </div>
        )
      ) : (
        <AnimatePresence mode="wait">
          {viewMode === "graph" ? (
            <motion.div
              key="graph-view"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-3"
            >
              {/* Dynamic Connected Node Graph built from real spans */}
              <div className="overflow-x-auto rounded-xl border border-subtle/70 bg-canvas/45 p-3">
                <div className="flex min-w-max items-center gap-1.5">
                  {orderedSpans.map((sp, idx) => {
                    const isSelected = activeGraphSpan?.span_id === sp.span_id;
                    return (
                      <div key={sp.span_id} className="flex items-center gap-1.5">
                        <motion.button
                          type="button"
                          whileHover={{ y: -2 }}
                          whileTap={{ scale: 0.96 }}
                          onClick={() => setSelectedGraphSpanId(sp.span_id)}
                          className={`group flex min-w-[132px] flex-col rounded-xl border px-2.5 py-2 text-left transition ${statusClasses(sp.status)} ${
                            isSelected ? "ring-2 ring-accent/50 shadow-md" : "hover:shadow-sm"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold">
                              <SpanIcon kind={sp.span_kind} name={sp.span_name} />
                              <span className="truncate">{idx + 1}. {spanLabel(sp.span_name)}</span>
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] opacity-85">
                            <span>{sp.span_kind}</span>
                            <span>{sp.latency_ms}ms</span>
                          </div>
                          <div className="mt-1 font-mono text-[9px] font-bold uppercase tracking-wide">
                            {sp.status}
                          </div>
                        </motion.button>

                        {/* Connector Edge */}
                        <ArrowRight
                          className={`h-3.5 w-3.5 shrink-0 ${connectorStroke(sp.status)}`}
                        />
                      </div>
                    );
                  })}

                  {/* Real Outcome Terminal Node */}
                  <div
                    className={`flex min-w-[138px] flex-col rounded-xl border px-3 py-2 ${
                      isVerified
                        ? "border-verified/50 bg-verified/12 text-verified"
                        : isHeld
                          ? "border-blocked/50 bg-blocked/12 text-blocked"
                          : verdict
                            ? "border-mismatch/50 bg-mismatch/12 text-mismatch"
                            : "border-subtle bg-elevated/60 text-muted"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-bold">
                      {isVerified ? (
                        <Send className="h-3.5 w-3.5" />
                      ) : isHeld ? (
                        <ShieldAlert className="h-3.5 w-3.5" />
                      ) : verdict ? (
                        <XCircle className="h-3.5 w-3.5" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {isVerified
                          ? "Reply & Receipt"
                          : isHeld
                            ? "Human Review"
                            : verdict ?? "Outcome"}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-[9px] opacity-85">
                      {isVerified
                        ? "Auto-dispatched"
                        : isHeld
                          ? "Paused for staff"
                          : "Final state"}
                    </div>
                  </div>
                </div>
              </div>

              {/* Selected Graph Node Inspector */}
              {activeGraphSpan && (
                <div className="rounded-xl border border-subtle bg-canvas/65 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-primary">
                      <SpanIcon kind={activeGraphSpan.span_kind} name={activeGraphSpan.span_name} />
                      <span>
                        Step {activeGraphSpan.step_order}: {spanLabel(activeGraphSpan.span_name)}
                      </span>
                      <span className="rounded-md border border-subtle bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted">
                        {activeGraphSpan.span_kind}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-muted">
                      {activeGraphSpan.span_id} · {activeGraphSpan.latency_ms}ms ·{" "}
                      <strong className={connectorStroke(activeGraphSpan.status)}>
                        {activeGraphSpan.status}
                      </strong>
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                        Input Payload
                      </div>
                      <pre className="max-h-36 overflow-auto rounded-lg border border-subtle/70 bg-panel/80 p-2 font-mono text-[10px] text-primary/90">
                        {formatJsonPreview(activeGraphSpan.input_json)}
                      </pre>
                    </div>
                    <div>
                      <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                        Output / Verification Evidence
                      </div>
                      <pre className="max-h-36 overflow-auto rounded-lg border border-subtle/70 bg-panel/80 p-2 font-mono text-[10px] text-primary/90">
                        {formatJsonPreview(activeGraphSpan.output_json)}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          ) : (
            <motion.div
              key="timeline-view"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="relative space-y-1.5 pl-4"
            >
              {/* Vertical rail */}
              <div className="absolute bottom-3 left-[7px] top-3 w-px bg-subtle" />

              {orderedSpans.map((sp) => {
                const expanded = expandedSpanId === sp.span_id;
                return (
                  <div key={sp.span_id} className="relative">
                    {/* Rail dot */}
                    <span
                      className={`absolute -left-[12px] top-3 h-2 w-2 rounded-full ${
                        sp.status === "OK"
                          ? "bg-verified"
                          : sp.status === "BLOCKED" || sp.status === "WARN"
                            ? "bg-blocked"
                            : "bg-mismatch"
                      }`}
                    />

                    <div className="overflow-hidden rounded-xl border border-subtle/80 bg-canvas/55 transition hover:border-accent/40">
                      <button
                        type="button"
                        onClick={() => setExpandedSpanId(expanded ? null : sp.span_id)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className={`shrink-0 ${connectorStroke(sp.status)}`}>
                            <SpanIcon kind={sp.span_kind} name={sp.span_name} />
                          </span>
                          <span className="truncate font-semibold text-primary">
                            {sp.step_order}. {spanLabel(sp.span_name)}
                          </span>
                          <span className="rounded-md border border-subtle bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted">
                            {sp.span_kind}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2 font-mono text-[9px]">
                          <span className="text-muted">{sp.latency_ms}ms</span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 font-bold uppercase ${statusClasses(sp.status)}`}
                          >
                            {sp.status}
                          </span>
                          {expanded ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted" />
                          )}
                        </div>
                      </button>

                      <AnimatePresence initial={false}>
                        {expanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: "auto", opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="overflow-hidden border-t border-subtle/60 bg-panel/70"
                          >
                            <div className="grid gap-2 p-2.5 sm:grid-cols-2">
                              <div>
                                <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                                  Input
                                </div>
                                <pre className="max-h-36 overflow-auto rounded-lg border border-subtle/70 bg-canvas/70 p-2 font-mono text-[10px] text-primary/90">
                                  {formatJsonPreview(sp.input_json)}
                                </pre>
                              </div>
                              <div>
                                <div className="mb-1 font-mono text-[9px] font-semibold uppercase text-muted">
                                  Output
                                </div>
                                <pre className="max-h-36 overflow-auto rounded-lg border border-subtle/70 bg-canvas/70 p-2 font-mono text-[10px] text-primary/90">
                                  {formatJsonPreview(sp.output_json)}
                                </pre>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}
