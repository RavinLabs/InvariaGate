import { useState } from "react";
import { Renderer } from "@openuidev/react-lang";
import {
  CheckCircle2,
  FileLock2,
  Play,
  RotateCcw,
  ShieldAlert,
  XCircle
} from "lucide-react";
import { PipelineStrip } from "./PipelineStrip";
import { invariaGateLibrary } from "../lib/openui-invariagate";
import type { HitlItem, LedgerVerifyResult, RunResult } from "../types";

interface ApprovalDeskProps {
  activeRun: RunResult | null;
  pendingHitl: HitlItem[];
  ledgerStatus: LedgerVerifyResult | null;
  traceCount: number;
  verifiedCount: number;
  busy: boolean;
  onResolveHitl: (
    id: string,
    decision: "approve" | "reject" | "retry",
    reviewerNote?: string
  ) => void;
  onTriggerAutoRun: () => void;
}

export function ApprovalDesk({
  activeRun,
  pendingHitl,
  ledgerStatus,
  traceCount,
  verifiedCount,
  busy,
  onResolveHitl,
  onTriggerAutoRun
}: ApprovalDeskProps) {
  const [note, setNote] = useState("");
  const matchingHitl =
    activeRun?.hitl_item ??
    pendingHitl.find((h) => h.trace_id === activeRun?.trace_id) ??
    null;

  if (!activeRun) {
    const firstPending = pendingHitl[0] ?? null;
    return (
      <div className="mx-auto flex h-full max-w-3xl flex-col justify-center gap-4 px-2 py-4">
        {/* Live Ops Status Header (Zero Chat Bubbles) */}
        <div className="grid grid-cols-4 gap-2.5">
          <div className="glass-card rounded-2xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Verified Runs
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-verified">
              {verifiedCount}
            </div>
          </div>
          <div className="glass-card rounded-2xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Awaiting Approval
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-blocked">
              {pendingHitl.length}
            </div>
          </div>
          <div className="glass-card rounded-2xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Total Traces
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-primary">
              {traceCount}
            </div>
          </div>
          <div className="glass-card rounded-2xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Audit Ledger
            </div>
            <div
              className={`mt-1 flex items-center gap-1.5 font-mono text-sm font-bold ${
                ledgerStatus?.valid !== false ? "text-verified" : "text-mismatch"
              }`}
            >
              <FileLock2 className="h-4 w-4" />
              {ledgerStatus?.valid !== false ? "VALID" : "TAMPERED"}
            </div>
          </div>
        </div>

        {/* Immediate Serious Job Review Card (if any pending) */}
        {firstPending ? (
          <div className="glass-card space-y-3 rounded-2xl border border-blocked/40 p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-blocked" />
                <span className="text-xs font-bold uppercase tracking-wider text-blocked">
                  Serious Job Held For Human Approval
                </span>
              </div>
              <span className="rounded-md bg-blocked/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-blocked">
                {firstPending.severity} · {firstPending.policy_rule_id ?? firstPending.reason_code}
              </span>
            </div>
            <div className="font-mono text-[11px] text-primary">
              {firstPending.trace_id}
              {firstPending.ticket_id ? ` · ${firstPending.ticket_id}` : ""}
            </div>
            <div className="rounded-xl border border-subtle bg-canvas/70 p-2.5 font-mono text-[10px] text-muted">
              <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider">
                Proposed Action (Held Before Final Commit)
              </div>
              <pre className="max-h-28 overflow-auto whitespace-pre-wrap text-primary/90">
                {firstPending.proposed_json}
              </pre>
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional reviewer note (logged with approval/rejection)..."
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResolveHitl(firstPending.id, "approve", note.trim() || undefined);
                  setNote("");
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-verified/15 py-2 text-xs font-semibold text-verified transition hover:bg-verified/25"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Commit
              </button>
              <button
                type="button"
                onClick={() => {
                  onResolveHitl(firstPending.id, "reject", note.trim() || undefined);
                  setNote("");
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-mismatch/15 py-2 text-xs font-semibold text-mismatch transition hover:bg-mismatch/25"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject & Block
              </button>
              <button
                type="button"
                onClick={() => {
                  onResolveHitl(firstPending.id, "retry", note.trim() || undefined);
                  setNote("");
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-2 text-xs font-medium text-primary transition hover:border-accent/50"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retry
              </button>
            </div>
          </div>
        ) : (
          <div className="glass-card flex flex-col items-center justify-center rounded-2xl p-8 text-center">
            <CheckCircle2 className="mb-2.5 h-8 w-8 text-verified" />
            <div className="text-sm font-semibold text-primary">
              Runtime Gate Ready — Zero Pending Escalations
            </div>
            <p className="mt-1 max-w-md text-[11px] text-muted">
              Incoming webhook/SDK requests (<code className="font-mono text-primary">POST /api/v1/verify-action</code>) are verified automatically. Safe jobs commit immediately; serious violations pause here for approval.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={onTriggerAutoRun}
              className="orange-cta mt-4 flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> Dispatch Incoming Job
            </button>
          </div>
        )}
      </div>
    );
  }

  const isHeld =
    activeRun.verdict === "S0_BLOCKED" ||
    activeRun.verdict === "SILENT_SUCCESS_BLOCKED";

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      {/* Structured Job Execution Card (NO chat bubbles) */}
      <div className="glass-card space-y-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                activeRun.verdict === "VERIFIED"
                  ? "bg-verified/15 text-verified"
                  : activeRun.verdict === "S0_BLOCKED"
                    ? "bg-blocked/15 text-blocked"
                    : "bg-mismatch/15 text-mismatch"
              }`}
            >
              {activeRun.verdict === "VERIFIED" ? (
                <CheckCircle2 className="h-3.5 w-3.5" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" />
              )}
              {isHeld ? `HELD · ${activeRun.verdict}` : activeRun.verdict}
            </span>
            <span className="font-mono text-[11px] text-muted">
              {activeRun.trace_id} · {activeRun.verify_latency_ms}ms verify
            </span>
          </div>
          <span className="rounded-md border border-subtle bg-elevated/80 px-2 py-0.5 font-mono text-[10px] text-muted">
            {activeRun.provider} · {activeRun.chaos_mode}
          </span>
        </div>

        {/* 5-Stage Pipeline */}
        <PipelineStrip spans={activeRun.spans} />

        {/* Policy / Hold Reason */}
        {activeRun.policy_reason && (
          <div className="rounded-xl border border-blocked/40 bg-blocked/10 px-3 py-2 text-xs text-blocked">
            <span className="font-mono font-bold">
              {activeRun.policy_rule_id ?? "POLICY_HOLD"}:
            </span>{" "}
            {activeRun.policy_reason}
          </div>
        )}

        {/* Real LLM-Generated OpenUI Lang Proof */}
        {activeRun.openui_lang ? (
          <div className="space-y-2 rounded-xl border border-accent/35 bg-canvas/60 p-3">
            <div className="flex items-center justify-between font-mono text-[10px] text-accent">
              <span>LIVE LLM-GENERATED OPENUI LANG</span>
              <span>@openuidev/react-lang</span>
            </div>
            <Renderer
              library={invariaGateLibrary}
              response={activeRun.openui_lang}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-subtle bg-canvas/50 px-3 py-2 text-[11px] text-muted">
            No OpenUI Lang stream returned by <code className="font-mono text-primary">{activeRun.provider}</code>. Configure a live LLM key in Settings → Providers to render live verification UI.
          </div>
        )}

        {/* Human Approval Action Bar (for held/serious jobs) */}
        {isHeld && matchingHitl && (
          <div className="space-y-2 border-t border-subtle pt-3">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Human Reviewer Decision
            </div>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add approval/rejection reason (stored with decision)..."
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResolveHitl(matchingHitl.id, "approve", note.trim() || undefined);
                  setNote("");
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-verified/15 py-2 text-xs font-semibold text-verified transition hover:bg-verified/25"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Approve & Commit
              </button>
              <button
                type="button"
                onClick={() => {
                  onResolveHitl(matchingHitl.id, "reject", note.trim() || undefined);
                  setNote("");
                }}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-mismatch/15 py-2 text-xs font-semibold text-mismatch transition hover:bg-mismatch/25"
              >
                <XCircle className="h-3.5 w-3.5" /> Reject & Block
              </button>
              <button
                type="button"
                onClick={() => {
                  onResolveHitl(matchingHitl.id, "retry", note.trim() || undefined);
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
    </div>
  );
}
