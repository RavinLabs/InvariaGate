import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Renderer } from "@openuidev/react-lang";
import {
  CheckCircle2,
  Cpu,
  Layers,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  XCircle
} from "lucide-react";
import { api, type WorkerCheckpoint } from "../api";
import { invariaGateLibrary } from "../lib/openui-invariagate";
import { AgenticExecutionView } from "./AgenticExecutionView";
import { LiveAgentRunner } from "./LiveAgentRunner";
import type { HitlItem, LedgerVerifyResult, RunResult, Scenario, TraceDetail } from "../types";

export interface QueuedJob {
  id: string;
  title: string;
  chaosMode: string;
  userRequest: string;
  scenario?: Scenario;
  enqueuedAt: number;
}

export interface ActiveWorkerJob {
  slot: number;
  job: QueuedJob;
  provider: string;
  startedAt: number;
}

export interface SlotLastRun {
  title: string;
  verdict: string;
  latencyMs: number;
  traceId: string;
}

interface QueueControlCenterProps {
  waitingJobs: QueuedJob[];
  activeWorkers: ActiveWorkerJob[];
  slotHistory: Record<number, SlotLastRun>;
  maxWorkers: number;
  paused: boolean;
  depthHistory: number[];
  doneCount: number;
  failedCount: number;
  pendingHitl: HitlItem[];
  ledgerStatus: LedgerVerifyResult | null;
  activeRun: RunResult | null;
  activeProvider: string;
  onTogglePause: () => void;
  onChangeMaxWorkers: (next: number) => void;
  onEnqueueSample: () => void;
  onEnqueueBatch?: (count: number) => void;
  onResolveHitl: (
    id: string,
    decision: "approve" | "reject" | "retry",
    reviewerNote?: string
  ) => void;
}

function Sparkline({ data }: { data: number[] }) {
  const w = 640;
  const h = 92;
  const padY = 10;
  const points = data.length > 1 ? data : [0, 0];
  const maxVal = Math.max(4, ...points);
  const stepX = w / Math.max(1, points.length - 1);

  const coords = points.map((v, i) => ({
    x: i * stepX,
    y: h - padY - (v / maxVal) * (h - padY * 2)
  }));

  const linePath = coords
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="h-24 w-full overflow-visible"
    >
      <defs>
        <linearGradient id="igQueueGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F97316" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#F97316" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {/* Subtle dashed midpoint */}
      <line
        x1="0"
        y1={h / 2}
        x2={w}
        y2={h / 2}
        stroke="currentColor"
        strokeOpacity="0.12"
        strokeDasharray="4 4"
      />
      <path d={areaPath} fill="url(#igQueueGrad)" />
      <path
        d={linePath}
        fill="none"
        stroke="#F97316"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {last && (
        <circle
          cx={last.x}
          cy={last.y}
          r="4"
          fill="#F97316"
          className="drop-shadow-[0_0_6px_rgba(249,115,22,0.85)]"
        />
      )}
    </svg>
  );
}

export function QueueControlCenter({
  waitingJobs,
  activeWorkers,
  slotHistory,
  maxWorkers,
  paused,
  depthHistory,
  doneCount,
  failedCount,
  pendingHitl,
  ledgerStatus,
  activeRun,
  activeProvider,
  onTogglePause,
  onChangeMaxWorkers,
  onEnqueueSample,
  onEnqueueBatch,
  onResolveHitl
}: QueueControlCenterProps) {
  const [note, setNote] = useState("");
  const [checkpoints, setCheckpoints] = useState<WorkerCheckpoint[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [slotDetail, setSlotDetail] = useState<TraceDetail | null>(null);

  useEffect(() => {
    if (selectedSlot === null) {
      setSlotDetail(null);
      return;
    }
    const last = slotHistory[selectedSlot];
    if (!last?.traceId) {
      setSlotDetail(null);
      return;
    }
    let cancelled = false;
    api
      .getTraceDetail(last.traceId)
      .then((detail) => {
        if (!cancelled) setSlotDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setSlotDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSlot, slotHistory]);

  const loadCheckpoints = () => {
    api
      .listWorkerCheckpoints(12)
      .then((list) => setCheckpoints(list))
      .catch(() => {});
  };

  useEffect(() => {
    loadCheckpoints();
  }, [doneCount, failedCount, activeWorkers.length]);

  const interruptSlot = async (jobId: string, title: string) => {
    try {
      await api.interruptWorkerJob(jobId, `Interrupted from Worker Board: ${title}`);
      loadCheckpoints();
    } catch {
      // ignore if offline
    }
  };
  const [nowTs, setNowTs] = useState(() => Date.now());

  useEffect(() => {
    if (activeWorkers.length === 0) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 100);
    return () => window.clearInterval(id);
  }, [activeWorkers.length]);
  const currentHold =
    activeRun &&
    (activeRun.verdict === "S0_BLOCKED" ||
      activeRun.verdict === "SILENT_SUCCESS_BLOCKED")
      ? activeRun.hitl_item ??
        pendingHitl.find((h) => h.trace_id === activeRun.trace_id) ??
        null
      : pendingHitl[0] ?? null;

  const statusText = paused
    ? "Paused"
    : activeWorkers.length > 0
      ? `Running · ${activeWorkers.length}/${maxWorkers}`
      : "Idle · Ready";

  const statusTone = paused
    ? "border-blocked/40 bg-blocked/12 text-blocked"
    : activeWorkers.length > 0
      ? "border-accent/40 bg-accent/12 text-accent"
      : "border-verified/40 bg-verified/12 text-verified";

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-3">
      {/* 1. Queue Control Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <Layers className="h-3.5 w-3.5" />
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs font-bold text-primary">Queue</span>
            <span className="font-mono text-[10px] text-muted">agent-jobs</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold ${statusTone}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  paused
                    ? "bg-blocked"
                    : activeWorkers.length > 0
                      ? "ig-live-dot bg-accent"
                      : "bg-verified"
                }`}
              />
              {statusText}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={onEnqueueSample}
            className="flex h-7 items-center gap-1.5 rounded-xl border border-subtle bg-elevated/80 px-2.5 text-[11px] font-medium text-primary transition hover:border-accent/50"
          >
            <Plus className="h-3 w-3 text-accent" /> Enqueue Job
          </motion.button>

          {onEnqueueBatch && (
            <motion.button
              whileTap={{ scale: 0.94 }}
              type="button"
              onClick={() => onEnqueueBatch(maxWorkers)}
              className="flex h-7 items-center gap-1 rounded-xl border border-accent/40 bg-accent/12 px-2.5 text-[11px] font-semibold text-accent transition hover:bg-accent/20"
            >
              Queue {maxWorkers}
            </motion.button>
          )}

          <motion.button
            whileTap={{ scale: 0.94 }}
            type="button"
            onClick={onTogglePause}
            className={`flex h-7 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition ${
              paused
                ? "border-verified/40 bg-verified/15 text-verified hover:bg-verified/25"
                : "border-subtle bg-panel text-primary hover:border-accent/50"
            }`}
          >
            {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
            {paused ? "Resume" : "Pause"}
          </motion.button>

          {/* Concurrency Stepper */}
          <div className="flex h-7 items-center overflow-hidden rounded-xl border border-subtle bg-canvas/80">
            <button
              type="button"
              onClick={() => onChangeMaxWorkers(Math.max(1, maxWorkers - 1))}
              aria-label="Decrease worker slots"
              className="flex h-full w-6 items-center justify-center text-muted transition hover:bg-elevated hover:text-primary"
            >
              <Minus className="h-3 w-3" />
            </button>
            <span className="min-w-[24px] text-center font-mono text-[11px] font-bold text-primary">
              {maxWorkers}
            </span>
            <button
              type="button"
              onClick={() => onChangeMaxWorkers(Math.min(8, maxWorkers + 1))}
              aria-label="Increase worker slots"
              className="flex h-full w-6 items-center justify-center text-muted transition hover:bg-elevated hover:text-primary"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. 4 Real-Time KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="glass-card rounded-2xl px-3.5 py-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
            Waiting
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-primary">
            {waitingJobs.length}
          </div>
        </div>
        <div className="glass-card rounded-2xl px-3.5 py-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
            Running
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-accent">
            {activeWorkers.length}
            <span className="text-sm font-medium text-muted">/{maxWorkers}</span>
          </div>
        </div>
        <div className="glass-card rounded-2xl px-3.5 py-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
            Verified Done
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-verified">
            {doneCount}
          </div>
        </div>
        <div className="glass-card rounded-2xl px-3.5 py-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
            Held / Blocked
          </div>
          <div className="mt-0.5 font-mono text-xl font-bold text-blocked">
            {pendingHitl.length}
          </div>
        </div>
      </div>

      {/* 3. 3-Column Live Board: Waiting Queue | Parallel Workers | Done & Held */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12">
        {/* Left: Waiting Queue */}
        <div className="glass-card flex flex-col gap-2 rounded-2xl p-3 lg:col-span-4">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span>Queue</span>
            <span className="font-mono text-primary">{waitingJobs.length}</span>
          </div>
          <div className="max-h-40 min-h-[112px] space-y-1.5 overflow-y-auto pr-0.5">
            <AnimatePresence initial={false}>
              {waitingJobs.length === 0 ? (
                <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-subtle/80 text-[11px] text-muted">
                  Queue empty
                </div>
              ) : (
                waitingJobs.map((job) => (
                  <motion.div
                    key={job.id}
                    layout
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 8 }}
                    transition={{ duration: 0.16 }}
                    className="rounded-xl border border-subtle bg-canvas/70 px-2.5 py-1.5"
                  >
                    <div className="truncate text-[11px] font-medium text-primary">
                      {job.title}
                    </div>
                    <div className="mt-0.5 font-mono text-[9px] uppercase text-muted">
                      {job.chaosMode}
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Center: Live Parallel Workers */}
        <div className="glass-card flex flex-col gap-2 rounded-2xl p-3 lg:col-span-5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span className="flex items-center gap-1.5">
              <Cpu className="h-3 w-3 text-accent" /> Workers
            </span>
            <span className="font-mono text-primary">
              {activeWorkers.length}/{maxWorkers}
            </span>
          </div>
          <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5">
            {Array.from({ length: maxWorkers }, (_, idx) => {
              const slotNum = idx + 1;
              const active = activeWorkers.find((w) => w.slot === slotNum);
              const last = slotHistory[slotNum];
              const isSelected = selectedSlot === slotNum;
              return (
                <motion.div
                  key={slotNum}
                  layout
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedSlot(isSelected ? null : slotNum)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedSlot(isSelected ? null : slotNum);
                    }
                  }}
                  title={`Inspect Worker #${slotNum} tool chain & graph`}
                  className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] transition ${
                    isSelected ? "ring-2 ring-accent/55 " : ""
                  }${
                    active
                      ? "border-accent/50 bg-accent/10"
                      : last
                        ? last.verdict === "VERIFIED"
                          ? "border-verified/35 bg-verified/5 hover:border-verified/60"
                          : "border-blocked/35 bg-blocked/5 hover:border-blocked/60"
                        : "border-subtle/70 bg-canvas/45 text-muted hover:border-accent/40"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        active
                          ? "ig-live-dot bg-accent"
                          : last
                            ? last.verdict === "VERIFIED"
                              ? "bg-verified"
                              : "bg-blocked"
                            : "bg-muted/35"
                      }`}
                    />
                    <span className="truncate font-medium text-primary">
                      {active
                        ? active.job.title
                        : last
                          ? last.title
                          : `Worker #${slotNum} · Idle`}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono text-[9px] text-muted">
                      {active
                        ? `${((Math.max(0, nowTs - active.startedAt)) / 1000).toFixed(1)}s · ${active.provider}`
                        : last
                          ? `${last.verdict === "VERIFIED" ? "OK" : last.verdict === "ERROR" ? "ERR" : "HELD"} · ${last.latencyMs}ms`
                          : activeProvider || "ready"}
                    </span>
                    {active && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void interruptSlot(active.job.id, active.job.title);
                        }}
                        title="Interrupt this worker job & record checkpoint"
                        className="flex h-5 w-5 items-center justify-center rounded-md border border-blocked/40 bg-blocked/15 text-blocked transition hover:bg-blocked/25"
                      >
                        <Square className="h-2.5 w-2.5 fill-current" />
                      </button>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* Right: Done & Held Tallies */}
        <div className="flex flex-col gap-2.5 lg:col-span-3">
          <div className="glass-card flex flex-1 flex-col justify-between rounded-2xl p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-verified">
              <CheckCircle2 className="h-3.5 w-3.5" /> Done
            </div>
            <div className="font-mono text-2xl font-bold text-primary">
              {doneCount}
            </div>
          </div>
          <div className="glass-card flex flex-1 flex-col justify-between rounded-2xl p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-mismatch">
              <XCircle className="h-3.5 w-3.5" /> Blocked / Failed
            </div>
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-2xl font-bold text-mismatch">
                {failedCount}
              </span>
              <span
                className={`font-mono text-[9px] font-semibold ${
                  ledgerStatus?.valid !== false ? "text-verified" : "text-mismatch"
                }`}
              >
                {ledgerStatus?.valid !== false ? "LEDGER OK" : "TAMPERED"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Live Queue Depth Sparkline */}
      <div className="glass-card rounded-2xl px-4 pb-2.5 pt-3">
        <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
          <span>Queue Depth (Real-Time)</span>
          <span className="font-mono text-primary">
            now: {waitingJobs.length} waiting · {activeWorkers.length} active
          </span>
        </div>
        <Sparkline data={depthHistory} />
      </div>

      {/* 4.5. Live Autonomous Streaming Agent (LLM chooses tools + parallel subagents) */}
      <LiveAgentRunner />

      {/* 5. Agentic Execution View (Dynamic Graph + Expandable Tool Chain per Worker) */}
      {(() => {
        const slotActive = selectedSlot ? activeWorkers.find((w) => w.slot === selectedSlot) : null;
        const slotLast = selectedSlot ? slotHistory[selectedSlot] : null;
        if (selectedSlot !== null) {
          return (
            <AgenticExecutionView
              selectedSlot={selectedSlot}
              activeJobId={slotActive?.job.id ?? null}
              title={slotActive?.job.title ?? slotLast?.title}
              traceId={slotDetail?.trace.trace_id ?? (slotActive ? null : slotLast?.traceId)}
              verdict={slotActive ? null : slotDetail?.trace.verdict ?? slotLast?.verdict}
              verifyLatencyMs={slotDetail?.trace.verify_latency_ms}
              spans={slotActive ? [] : slotDetail?.spans ?? []}
              isRunning={Boolean(slotActive)}
              runningProvider={slotActive?.provider ?? activeProvider}
              onClearSlotSelection={() => setSelectedSlot(null)}
            />
          );
        }
        return (
          <AgenticExecutionView
            activeJobId={activeWorkers[0]?.job.id ?? null}
            traceId={activeRun?.trace_id}
            verdict={activeRun?.verdict}
            verifyLatencyMs={activeRun?.verify_latency_ms}
            retriesUsed={activeRun?.retries_used ?? 0}
            spans={activeRun?.spans ?? []}
            isRunning={activeWorkers.length > 0 && !activeRun}
            runningProvider={activeProvider}
          />
        );
      })()}

      {/* 6. Active Serious Job Approval Desk (with real OpenUI Lang proof if returned) */}
      {(activeRun?.openui_lang || currentHold) && (
        <div className="glass-card space-y-3 rounded-2xl border border-blocked/35 p-4">
          {activeRun?.openui_lang && (
            <div className="space-y-2 rounded-xl border border-accent/35 bg-canvas/60 p-3">
              <div className="flex items-center justify-between font-mono text-[10px] text-accent">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3 w-3" /> LIVE LLM-GENERATED OPENUI LANG
                </span>
                <span>@openuidev/react-lang</span>
              </div>
              <Renderer
                library={invariaGateLibrary}
                response={activeRun.openui_lang}
              />
            </div>
          )}

          {currentHold && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-blocked" />
                  <span className="text-xs font-bold uppercase tracking-wider text-blocked">
                    Held For Human Approval
                  </span>
                </div>
                <span className="rounded-md bg-blocked/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-blocked">
                  {currentHold.severity} · {currentHold.policy_rule_id ?? currentHold.reason_code}
                </span>
              </div>
              <div className="rounded-xl border border-subtle bg-canvas/70 p-2.5 font-mono text-[10px] text-muted">
                <pre className="max-h-24 overflow-auto whitespace-pre-wrap text-primary/90">
                  {currentHold.proposed_json}
                </pre>
              </div>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reviewer note (logged with approval/rejection)..."
                className="w-full rounded-xl border border-subtle bg-canvas px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onResolveHitl(currentHold.id, "approve", note.trim() || undefined);
                    setNote("");
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-verified/15 py-2 text-xs font-semibold text-verified transition hover:bg-verified/25"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Commit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResolveHitl(currentHold.id, "reject", note.trim() || undefined);
                    setNote("");
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-mismatch/15 py-2 text-xs font-semibold text-mismatch transition hover:bg-mismatch/25"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject & Block
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResolveHitl(currentHold.id, "retry", note.trim() || undefined);
                    setNote("");
                  }}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-2 text-xs font-medium text-primary transition hover:border-accent/50"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {/* 6. Worker Checkpoints & Interrupt History (SQLite) */}
      {checkpoints.length > 0 && (
        <div className="glass-card rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span>Worker Checkpoints & Interrupt Log</span>
            <span className="font-mono text-primary">{checkpoints.length}</span>
          </div>
          <div className="max-h-32 space-y-1.5 overflow-y-auto pr-0.5">
            {checkpoints.slice(0, 6).map((cp) => (
              <div
                key={cp.job_id}
                className="flex items-center justify-between gap-2 rounded-xl border border-subtle/70 bg-canvas/55 px-2.5 py-1.5 font-mono text-[10px]"
              >
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-primary">{cp.job_id.slice(0, 12)}</span>
                  <span className="mx-1.5 text-muted">·</span>
                  <span className="text-muted">{cp.stage}</span>
                  {cp.note && <span className="ml-1.5 text-muted">({cp.note})</span>}
                </div>
                <span
                  className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-bold ${
                    cp.status === "INTERRUPTED"
                      ? "bg-blocked/15 text-blocked"
                      : "bg-verified/15 text-verified"
                  }`}
                >
                  {cp.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
