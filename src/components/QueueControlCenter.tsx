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
  Sparkles,
  Square,
  XCircle
} from "lucide-react";
import { api, type OmegaResumeResult, type WorkerCheckpoint } from "../api";
import { invariaGateLibrary } from "../lib/openui-invariagate";
import { HitlInspectorCard } from "./HitlInspectorCard";
import { WorkerConversationPanel } from "./WorkerConversationPanel";
import type { AgentRunResult } from "../api";
import type { HitlItem, LedgerVerifyResult, RunResult, Scenario } from "../types";

export interface QueuedJob {
  id: string;
  title: string;
  chaosMode: string;
  userRequest: string;
  priority?: number; // 0 = P0 (highest), 1 = P1, 2 = P2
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
  prompt?: string;
  agentResult?: AgentRunResult;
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
  onSelectWorker?: (slot: number, traceId?: string) => void;
  onOpenApprovalQueue?: (traceId?: string | null) => void;
  onResumeOmega?: (runId: string, approved: boolean) => Promise<OmegaResumeResult>;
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
  onSelectWorker,
  onOpenApprovalQueue,
  onResumeOmega,
  onResolveHitl
}: QueueControlCenterProps) {
  const [checkpoints, setCheckpoints] = useState<WorkerCheckpoint[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);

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
  // Show inline approval ONLY for the active/selected run — never a permanent stale fallback!
  const currentHold =
    activeRun &&
    (activeRun.verdict === "S0_BLOCKED" ||
      activeRun.verdict === "SILENT_SUCCESS_BLOCKED" ||
      activeRun.verdict === "GUARD_BLOCKED")
      ? activeRun.hitl_item ??
        pendingHitl.find((h) => h.trace_id === activeRun.trace_id) ??
        null
      : null;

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
    <div className="mx-auto flex min-h-full w-full max-w-4xl flex-col gap-3">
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

      {/* 2. Slim Unified Telemetry Strip (no duplicate DONE/BLOCKED or empty QUEUE cards) */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 font-mono text-[11px]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5 text-muted">
            RUNNING
            <span className="font-bold text-accent">
              {activeWorkers.length}/{maxWorkers}
            </span>
          </span>
          {waitingJobs.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-accent/12 px-2 py-0.5 text-accent">
              WAITING <span className="font-bold">{waitingJobs.length}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1.5 text-muted">
            VERIFIED <span className="font-bold text-verified">{doneCount}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted">
            BLOCKED <span className="font-bold text-mismatch">{failedCount}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted">
            PENDING HITL <span className="font-bold text-blocked">{pendingHitl.length}</span>
          </span>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 text-[10px] font-semibold ${
            ledgerStatus?.valid !== false ? "text-verified" : "text-mismatch"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              ledgerStatus?.valid !== false ? "bg-verified" : "bg-mismatch"
            }`}
          />
          {ledgerStatus?.valid !== false ? "LEDGER OK" : "LEDGER TAMPERED"}
        </span>
      </div>

      {/* 3. Live Overflow Queue (only shown when jobs are actually waiting) */}
      <AnimatePresence initial={false}>
        {waitingJobs.length > 0 && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="glass-card overflow-hidden rounded-2xl p-2.5"
          >
            <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
              <span>Waiting Queue</span>
              <span className="font-mono text-primary">{waitingJobs.length}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {waitingJobs.map((job) => (
                <div
                  key={job.id}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-subtle bg-canvas/70 px-2.5 py-1 text-[11px]"
                >
                  <span className="truncate font-medium text-primary">{job.title}</span>
                  <span
                    className={`rounded px-1 py-0.5 font-mono text-[8.5px] font-bold ${
                      (job.priority ?? 2) === 0
                        ? "bg-mismatch/15 text-mismatch"
                        : (job.priority ?? 2) === 1
                          ? "bg-blocked/15 text-blocked"
                          : "bg-elevated text-muted"
                    }`}
                  >
                    P{job.priority ?? 2}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4. Engineering Agent Pool Grid (4-across: 1 row for 4, 2 compact rows for 8) */}
      <div className="glass-card flex flex-col gap-2.5 rounded-2xl p-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
            <Cpu className="h-3.5 w-3.5 text-accent" />
            <span>Agent Pool</span>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-subtle/50 sm:block">
              <div
                className="h-full rounded-full bg-accent transition-all duration-300"
                style={{
                  width: `${Math.min(100, (activeWorkers.length / Math.max(1, maxWorkers)) * 100)}%`
                }}
              />
            </div>
            <span className="font-mono text-[10px] text-primary">
              <span className={activeWorkers.length > 0 ? "font-bold text-accent" : "text-muted"}>
                {activeWorkers.length}
              </span>
              <span className="text-muted">/{maxWorkers} active</span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {Array.from({ length: maxWorkers }, (_, idx) => {
            const slotNum = idx + 1;
            const active = activeWorkers.find((w) => w.slot === slotNum);
            const last = slotHistory[slotNum];
            const isSelected = selectedSlot === slotNum;
            const statusCode = active
              ? "RUN"
              : last
                ? last.verdict === "VERIFIED"
                  ? "OK"
                  : last.verdict === "ERROR"
                    ? "ERR"
                    : "HELD"
                : "IDLE";
            const statusClass = active
              ? "bg-accent/15 text-accent border-accent/40"
              : last
                ? last.verdict === "VERIFIED"
                  ? "bg-verified/15 text-verified border-verified/40"
                  : last.verdict === "ERROR"
                    ? "bg-mismatch/15 text-mismatch border-mismatch/40"
                    : "bg-blocked/15 text-blocked border-blocked/40"
                : "bg-elevated/60 text-muted/80 border-subtle";
            const topBarClass = active
              ? "bg-accent"
              : last
                ? last.verdict === "VERIFIED"
                  ? "bg-verified"
                  : last.verdict === "ERROR"
                    ? "bg-mismatch"
                    : "bg-blocked"
                : "bg-transparent";

            return (
              <motion.div
                key={slotNum}
                layout
                role="button"
                tabIndex={0}
                onClick={() => {
                  setSelectedSlot(isSelected ? null : slotNum);
                  onSelectWorker?.(slotNum, last?.traceId);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelectedSlot(isSelected ? null : slotNum);
                    onSelectWorker?.(slotNum, last?.traceId);
                  }
                }}
                title={`Inspect Agent #${slotNum} tool chain & graph`}
                className={`relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-xl border p-2.5 text-left transition ${
                  isSelected ? "ring-2 ring-accent/55 " : ""
                }${
                  active
                    ? "border-accent/50 bg-accent/8"
                    : last
                      ? last.verdict === "VERIFIED"
                        ? "border-verified/35 bg-verified/5 hover:border-verified/60"
                        : last.verdict === "ERROR"
                          ? "border-mismatch/35 bg-mismatch/5 hover:border-mismatch/60"
                          : "border-blocked/40 bg-blocked/6 hover:border-blocked/65"
                      : "border-subtle/70 bg-canvas/35 hover:border-accent/35 hover:bg-canvas/60"
                }`}
              >
                <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-0.5 ${topBarClass}`} />

                {/* Top row: permanent Slot ID + Status Badge */}
                <div className="flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-primary">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        active
                          ? "ig-live-dot bg-accent"
                          : last
                            ? last.verdict === "VERIFIED"
                              ? "bg-verified"
                              : last.verdict === "ERROR"
                                ? "bg-mismatch"
                                : "bg-blocked"
                            : "bg-muted/35"
                      }`}
                    />
                    A{slotNum}
                  </span>
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-bold ${statusClass}`}>
                    {statusCode}
                  </span>
                </div>

                {/* Middle row: task title or quiet idle state */}
                <div
                  className={`mt-1.5 truncate text-[10.5px] leading-tight ${
                    active || last ? "font-medium text-primary" : "text-muted/70"
                  }`}
                >
                  {active ? active.job.title : last ? last.title : "Ready for job"}
                </div>

                {/* Bottom row: elapsed / latency + stop control */}
                <div className="mt-2 flex items-center justify-between gap-1 font-mono text-[9px] text-muted">
                  <span>
                    {active
                      ? `${(Math.max(0, nowTs - active.startedAt) / 1000).toFixed(1)}s`
                      : last
                        ? `${last.latencyMs}ms`
                        : "standby"}
                  </span>
                  {active && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void interruptSlot(active.job.id, active.job.title);
                      }}
                      title="Interrupt this agent job & record checkpoint"
                      className="flex h-4 w-4 items-center justify-center rounded border border-blocked/40 bg-blocked/15 text-blocked transition hover:bg-blocked/25"
                    >
                      <Square className="h-2 w-2 fill-current" />
                    </button>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* 5. Live Queue Depth Sparkline (shown only when activity has occurred) */}
      {depthHistory.some((v) => v > 0) && (
        <div className="glass-card rounded-2xl px-4 pb-2.5 pt-3">
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span>Queue Depth (Real-Time)</span>
            <span className="font-mono text-primary">
              now: {waitingJobs.length} waiting · {activeWorkers.length} active
            </span>
          </div>
          <Sparkline data={depthHistory} />
        </div>
      )}

      {/* 5. Live Worker Conversation Stream (Coding-agent style: prompt -> thinking -> tools -> answer) */}
      {(() => {
        const displaySlot = selectedSlot ?? activeWorkers[0]?.slot ?? 1;
        const slotActive = activeWorkers.find((w) => w.slot === displaySlot);
        const slotLast = slotHistory[displaySlot];
        return (
          <WorkerConversationPanel
            slot={displaySlot}
            jobId={slotActive?.job.id ?? slotLast?.agentResult?.job_id ?? null}
            prompt={slotActive?.job.userRequest ?? slotLast?.prompt ?? null}
            provider={slotActive?.provider ?? slotLast?.agentResult?.provider ?? activeProvider}
            isRunning={Boolean(slotActive)}
            result={slotActive ? null : slotLast?.agentResult ?? null}
            onOpenApprovalQueue={onOpenApprovalQueue}
            onResumeOmega={onResumeOmega}
          />
        );
      })()}

      {/* 6. Inline Approval Inspector (ONLY when the current run is actually held) */}
      {(activeRun?.openui_lang || currentHold) && (
        <div className="space-y-3">
          {activeRun?.openui_lang && (
            <div className="glass-card space-y-2 rounded-2xl border border-accent/35 p-3">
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
            <HitlInspectorCard
              item={currentHold}
              defaultExpanded
              showRetry
              onResolve={onResolveHitl}
            />
          )}
        </div>
      )}
      {/* 6. Worker Checkpoints & Interrupt History (SQLite) */}
      {checkpoints.length > 0 && (
        <div className="glass-card rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted">
            <span>Agent Checkpoints &amp; Interrupt Log</span>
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
