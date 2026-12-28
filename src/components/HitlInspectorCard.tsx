import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  RotateCcw,
  ShieldAlert,
  Ticket,
  UserCheck,
  XCircle
} from "lucide-react";
import { api } from "../api";
import type { HitlItem, TraceDetail } from "../types";

interface ParsedProposal {
  action_type?: string;
  target_id?: string;
  ticket_id?: string | null;
  claimed_summary?: string;
  idempotency_key?: string;
  params?: Record<string, unknown>;
}

function safeParseJson<T>(raw?: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function explainReason(reasonCode: string, policyRuleId?: string | null): string {
  switch (reasonCode) {
    case "SILENT_SUCCESS_BLOCKED":
      return "Downstream API acknowledged the call, but ground-truth DB read-back did not match the expected state. Ticket closure was automatically halted.";
    case "S0_POLICY_BLOCK":
      return `Blocked before execution by deterministic policy rule${policyRuleId ? ` (${policyRuleId})` : ""}. Human sign-off is required before committing this change.`;
    case "GUARD_KILL_SWITCH":
      return "Halted by the emergency Security Gateway kill switch before any mutation touched the database.";
    default:
      return `Paused by runtime verification gate (${reasonCode}). Review the real state and customer request before deciding.`;
  }
}

function formatCents(val: unknown): string {
  if (typeof val === "number") return `$${(val / 100).toFixed(2)}`;
  return String(val ?? "-");
}

function humanizeKey(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatVal(key: string, val: unknown): string {
  if (val === null || val === undefined) return "-";
  if (key.endsWith("_cents") && typeof val === "number") return formatCents(val);
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

interface HitlInspectorCardProps {
  item: HitlItem;
  compact?: boolean;
  defaultExpanded?: boolean;
  showRetry?: boolean;
  onResolve: (id: string, decision: "approve" | "reject" | "retry", note?: string) => void;
}

export function HitlInspectorCard({
  item,
  compact = false,
  defaultExpanded = false,
  showRetry = false,
  onResolve
}: HitlInspectorCardProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [note, setNote] = useState("");
  const [detail, setDetail] = useState<TraceDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const proposal = safeParseJson<ParsedProposal>(item.proposed_json);
  const preState = safeParseJson<Record<string, unknown>>(item.pre_state_json);
  const actualState = safeParseJson<Record<string, unknown>>(item.actual_state_json);

  const loadDetail = () => {
    if (detail || loadingDetail) return;
    setLoadingDetail(true);
    api
      .getTraceDetail(item.trace_id)
      .then((d) => setDetail(d))
      .catch(() => {})
      .finally(() => setLoadingDetail(false));
  };

  useEffect(() => {
    if (defaultExpanded) {
      loadDetail();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultExpanded, item.trace_id]);

  const toggleExpand = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) loadDetail();
  };

  const diffRows: Array<{
    field: string;
    before: string;
    expected: string;
    actual: string;
    mismatch: boolean;
  }> = [];

  if (preState && actualState) {
    const reqAmount =
      typeof proposal?.params?.amount_cents === "number"
        ? proposal.params.amount_cents
        : null;
    if (proposal?.action_type === "credit.issue" && reqAmount !== null) {
      const prevRef =
        typeof preState.refunded_cents === "number" ? preState.refunded_cents : 0;
      const total =
        typeof preState.amount_cents === "number"
          ? preState.amount_cents
          : prevRef + reqAmount;
      const expRef = Math.min(total, prevRef + reqAmount);
      const actRef =
        typeof actualState.refunded_cents === "number"
          ? actualState.refunded_cents
          : prevRef;
      diffRows.push({
        field: "Refunded",
        before: formatCents(prevRef),
        expected: formatCents(expRef),
        actual: formatCents(actRef),
        mismatch: actRef !== expRef
      });
    }
    const keys = Array.from(
      new Set([...Object.keys(preState), ...Object.keys(actualState)])
    ).filter((k) => k !== "entity_type" && k !== "id" && k !== "refunded_cents");
    for (const k of keys) {
      const bv = formatVal(k, preState[k]);
      const av = formatVal(k, actualState[k]);
      let ev = bv;
      if (
        proposal?.action_type === "subscription.change" &&
        k === "status" &&
        proposal.params?.status
      ) {
        ev = String(proposal.params.status);
      } else if (
        proposal?.action_type === "role.update" &&
        k === "role" &&
        proposal.params?.role
      ) {
        ev = String(proposal.params.role);
      } else if (proposal?.action_type === "account.unlock" && k === "status") {
        ev = "active";
      } else if (proposal?.action_type === "ticket.close" && k === "status") {
        ev = "closed";
      }
      diffRows.push({
        field: humanizeKey(k),
        before: bv,
        expected: ev,
        actual: av,
        mismatch: ev !== av
      });
    }
  }

  return (
    <div className="glass-card overflow-hidden rounded-2xl border border-blocked/35 p-3">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-blocked" />
          <span className="truncate text-[11px] font-bold text-primary">
            {proposal?.action_type ?? item.reason_code}
          </span>
          {proposal?.target_id && (
            <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9px] font-semibold text-primary">
              {proposal.target_id}
            </span>
          )}
        </div>
        <span className="rounded-md bg-blocked/15 px-1.5 py-0.5 font-mono text-[9px] font-bold text-blocked">
          {item.severity} · {item.policy_rule_id ?? item.reason_code}
        </span>
      </div>

      {/* Plain-English Why Held */}
      <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
        {explainReason(item.reason_code, item.policy_rule_id)}
      </p>

      {/* Real Entity Chips */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[9px] text-muted">
        {(item.ticket_id ?? proposal?.ticket_id) && (
          <span className="inline-flex items-center gap-1 rounded-md border border-subtle bg-canvas/70 px-1.5 py-0.5 text-primary/90">
            <Ticket className="h-2.5 w-2.5 text-accent" />
            {item.ticket_id ?? proposal?.ticket_id}
          </span>
        )}
        <span className="rounded-md border border-subtle bg-canvas/70 px-1.5 py-0.5">
          {item.trace_id}
        </span>
      </div>

      {/* Expandable Evidence Toggle */}
      <button
        type="button"
        onClick={toggleExpand}
        className="mt-2 flex w-full items-center justify-between rounded-lg border border-subtle/80 bg-elevated/55 px-2.5 py-1.5 text-[10px] font-semibold text-primary transition hover:border-accent/45"
      >
        <span className="inline-flex items-center gap-1.5">
          <Database className="h-3 w-3 text-accent" />
          Inspect Real Evidence &amp; Expected Diff
        </span>
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-muted" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-muted" />
        )}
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
            <div className="mt-2 space-y-2 rounded-xl border border-subtle/80 bg-canvas/65 p-2.5 text-[10px]">
              {/* Real Customer Request fetched from SQLite */}
              <div>
                <div className="mb-0.5 flex items-center gap-1 font-mono text-[9px] font-semibold uppercase text-muted">
                  <UserCheck className="h-2.5 w-2.5 text-info" /> Customer Request
                </div>
                <div className="rounded-lg border border-subtle/70 bg-panel/80 px-2.5 py-2 text-[11px] font-medium text-primary">
                  {loadingDetail
                    ? "Loading real request from database..."
                    : detail?.trace.user_request ?? "No customer request text recorded."}
                </div>
              </div>

              {/* Clean Field-by-Field Diff Table: Before vs Expected vs Actual */}
              {diffRows.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-subtle/80 bg-panel/80">
                  <div className="grid grid-cols-4 border-b border-subtle/70 bg-elevated/60 px-2.5 py-1.5 font-mono text-[9px] font-semibold uppercase text-muted">
                    <span>Field</span>
                    <span>Before</span>
                    <span>Expected</span>
                    <span>Actual (DB)</span>
                  </div>
                  <div className="divide-y divide-subtle/50">
                    {diffRows.map((row) => (
                      <div
                        key={row.field}
                        className={`grid grid-cols-4 items-center px-2.5 py-1.5 font-mono text-[10px] ${
                          row.mismatch ? "bg-mismatch/8" : ""
                        }`}
                      >
                        <span className="truncate font-sans font-medium text-primary">
                          {row.field}
                        </span>
                        <span className="truncate text-muted">{row.before}</span>
                        <span className="truncate font-semibold text-verified">{row.expected}</span>
                        <span
                          className={`truncate ${
                            row.mismatch ? "font-bold text-mismatch" : "text-primary/85"
                          }`}
                        >
                          {row.actual}
                          {row.mismatch ? " (X)" : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Proposed Action Summary Chips */}
              {proposal?.params && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-subtle/70 bg-panel/70 px-2.5 py-1.5 font-mono text-[10px]">
                  <span className="text-[9px] font-semibold uppercase text-muted">Requested:</span>
                  {Object.entries(proposal.params).map(([k, v]) => (
                    <span
                      key={k}
                      className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-primary"
                    >
                      {humanizeKey(k)}: <strong>{formatVal(k, v)}</strong>
                    </span>
                  ))}
                </div>
              )}

              {detail && (
                <div className="font-mono text-[9px] text-muted">
                  Provider: <strong className="text-primary">{detail.trace.provider}</strong> · Chaos:{" "}
                  <strong className="text-primary">{detail.trace.chaos_mode}</strong> · Steps:{" "}
                  <strong className="text-primary">{detail.spans.length}</strong>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Reviewer Note + Decision Buttons */}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Reviewer note / new instruction (logged with decision)..."
        className="mt-2.5 w-full rounded-xl border border-subtle bg-canvas px-2.5 py-1.5 text-[11px] text-primary outline-none transition focus:border-accent"
      />
      <div className="mt-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            onResolve(item.id, "approve", note.trim() || undefined);
            setNote("");
          }}
          className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-verified/15 py-1.5 text-[11px] font-semibold text-verified transition hover:bg-verified/25"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> {compact ? "Approve" : "Approve & Commit"}
        </button>
        <button
          type="button"
          onClick={() => {
            onResolve(item.id, "reject", note.trim() || undefined);
            setNote("");
          }}
          className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-mismatch/15 py-1.5 text-[11px] font-semibold text-mismatch transition hover:bg-mismatch/25"
        >
          <XCircle className="h-3.5 w-3.5" /> {compact ? "Reject" : "Reject & Block"}
        </button>
        {showRetry && (
          <button
            type="button"
            onClick={() => {
              onResolve(item.id, "retry", note.trim() || undefined);
              setNote("");
            }}
            className="flex items-center justify-center gap-1 rounded-xl border border-subtle bg-elevated px-2.5 py-1.5 text-[11px] font-medium text-primary transition hover:border-accent/50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Retry
          </button>
        )}
      </div>
    </div>
  );
}
