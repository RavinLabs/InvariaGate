import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Link2,
  Search,
  ShieldAlert,
  ShieldCheck,
  X
} from "lucide-react";
import type { LedgerReceipt, LedgerVerifyResult } from "../types";

interface Props {
  ledger: LedgerReceipt[];
  ledgerStatus: LedgerVerifyResult | null;
  onVerify: () => void;
  onCopy?: (label: string) => void;
}

function verdictMeta(verdict: string): {
  label: string;
  chip: string;
  dot: string;
  bar: string;
} {
  if (verdict === "VERIFIED") {
    return {
      label: "VERIFIED",
      chip: "border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400",
      dot: "bg-emerald-500",
      bar: "bg-emerald-500"
    };
  }
  if (verdict === "SILENT_SUCCESS_BLOCKED") {
    return {
      label: "SILENT_SUCCESS",
      chip: "border-amber-500/35 bg-amber-500/12 text-amber-600 dark:text-amber-400",
      dot: "bg-amber-500",
      bar: "bg-amber-500"
    };
  }
  if (verdict === "S0_BLOCKED" || verdict.includes("BLOCKED")) {
    return {
      label: verdict,
      chip: "border-rose-500/35 bg-rose-500/12 text-rose-600 dark:text-rose-400",
      dot: "bg-rose-500",
      bar: "bg-rose-500"
    };
  }
  return {
    label: verdict,
    chip: "border-indigo-500/35 bg-indigo-500/12 text-indigo-600 dark:text-indigo-400",
    dot: "bg-indigo-500",
    bar: "bg-indigo-500"
  };
}

function shortHash(hash: string | null | undefined, n = 10): string {
  if (!hash) return "none";
  if (hash.length <= n * 2 + 2) return hash;
  return `${hash.slice(0, n)}...${hash.slice(-6)}`;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function AuditLedgerInspector({ ledger, ledgerStatus, onVerify, onCopy }: Props) {
  const [query, setQuery] = useState("");
  const [verdictFilter, setVerdictFilter] = useState<string>("ALL");
  const [expandedSeq, setExpandedSeq] = useState<number | null>(
    ledger.length > 0 ? ledger[0].seq : null
  );
  const [copiedHash, setCopiedHash] = useState<string | null>(null);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of ledger) {
      map.set(r.verdict, (map.get(r.verdict) ?? 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [ledger]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ledger.filter((r) => {
      if (verdictFilter !== "ALL" && r.verdict !== verdictFilter) return false;
      if (!q) return true;
      return (
        String(r.seq).includes(q) ||
        r.verdict.toLowerCase().includes(q) ||
        r.trace_id.toLowerCase().includes(q) ||
        r.action_type.toLowerCase().includes(q) ||
        r.target_id.toLowerCase().includes(q) ||
        (r.policy_rule_id ?? "").toLowerCase().includes(q) ||
        r.chaos_mode.toLowerCase().includes(q) ||
        r.record_hash.toLowerCase().includes(q) ||
        r.prev_hash.toLowerCase().includes(q)
      );
    });
  }, [ledger, query, verdictFilter]);

  const handleCopy = async (hash: string, label: string) => {
    try {
      await navigator.clipboard.writeText(hash);
      setCopiedHash(hash);
      onCopy?.(label);
      window.setTimeout(() => {
        setCopiedHash((cur) => (cur === hash ? null : cur));
      }, 1400);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-ledger-${verdictFilter.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isValid = ledgerStatus?.valid !== false;
  const total = ledger.length || 1;

  return (
    <div className="space-y-2.5">
      {/* Integrity Hero Card */}
      <div
        className={`rounded-xl border p-2.5 ${
          isValid
            ? "border-emerald-500/30 bg-emerald-500/8"
            : "border-rose-500/40 bg-rose-500/10"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            {isValid ? (
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-primary">
                {ledgerStatus?.message ?? `${ledger.length} SHA-256 receipts loaded`}
              </div>
              <div className="mt-0.5 font-mono text-[9px] text-muted">
                Append-only hash chain · Click any block to inspect state proof
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleExport}
              disabled={filtered.length === 0}
              title="Export filtered receipts as JSON"
              className="rounded-lg border border-subtle bg-panel px-1.5 py-1 text-muted transition hover:border-accent hover:text-primary disabled:opacity-40"
            >
              <Download className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={onVerify}
              className="rounded-lg border border-subtle bg-panel px-2 py-1 text-[10px] font-semibold text-primary transition hover:border-accent"
            >
              Verify
            </button>
          </div>
        </div>

        {/* Verdict Distribution Bar */}
        {ledger.length > 0 && (
          <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-subtle/40">
            {counts.map(([verdict, count]) => (
              <div
                key={verdict}
                title={`${verdict}: ${count}`}
                style={{ width: `${(count / total) * 100}%` }}
                className={verdictMeta(verdict).bar}
              />
            ))}
          </div>
        )}
      </div>

      {/* Filter Chips */}
      {counts.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setVerdictFilter("ALL")}
            className={`rounded-md border px-2 py-0.5 font-mono text-[9px] font-semibold transition ${
              verdictFilter === "ALL"
                ? "border-accent/50 bg-accent/15 text-accent"
                : "border-subtle bg-canvas text-muted hover:text-primary"
            }`}
          >
            ALL ({ledger.length})
          </button>
          {counts.map(([verdict, count]) => {
            const meta = verdictMeta(verdict);
            const active = verdictFilter === verdict;
            return (
              <button
                key={verdict}
                type="button"
                onClick={() => setVerdictFilter(active ? "ALL" : verdict)}
                className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold transition ${
                  active ? meta.chip : "border-subtle bg-canvas text-muted hover:text-primary"
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                {meta.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search #seq, action, target, policy, or hash..."
          className="w-full rounded-lg border border-subtle bg-canvas py-1.5 pl-7 pr-7 font-mono text-[10px] text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
            title="Clear search"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Connected Hash-Chain Receipts */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-subtle bg-canvas/50 px-3 py-6 text-center text-[11px] text-muted">
          No receipts match the current filter.
        </div>
      ) : (
        <div className="relative space-y-2 pl-3.5">
          {/* Vertical cryptographic chain rail */}
          <div
            aria-hidden="true"
            className="absolute bottom-3 left-[5px] top-3 w-px bg-subtle/80"
          />
          {filtered.map((r) => {
            const meta = verdictMeta(r.verdict);
            const isOpen = expandedSeq === r.seq;
            const postMatch = r.expected_post_hash === r.actual_post_hash;
            return (
              <div key={r.seq} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-3.5 top-3 h-2.5 w-2.5 rounded-full ring-2 ring-panel ${meta.dot}`}
                />
                <div
                  className={`overflow-hidden rounded-xl border bg-panel transition ${
                    isOpen ? "border-accent/45 shadow-sm" : "border-subtle hover:border-accent/30"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSeq(isOpen ? null : r.seq)}
                    className="w-full p-2 text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isOpen ? (
                          <ChevronDown className="h-3 w-3 shrink-0 text-muted" />
                        ) : (
                          <ChevronRight className="h-3 w-3 shrink-0 text-muted" />
                        )}
                        <span className="font-mono text-[10px] font-bold text-accent">
                          #{r.seq}
                        </span>
                        <span className="truncate text-[10px] font-semibold text-primary">
                          {r.action_type}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[8.5px] font-semibold ${meta.chip}`}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 pl-4 font-mono text-[9.5px] text-muted">
                      <span className="truncate">
                        {r.target_id}
                        {r.chaos_mode && r.chaos_mode !== "NONE" ? ` · ${r.chaos_mode}` : ""}
                      </span>
                      <span className="shrink-0">{formatTime(r.timestamp_utc)}</span>
                    </div>

                    <div className="mt-1 flex items-center justify-between gap-2 pl-4 font-mono text-[9px] text-muted/85">
                      <span className="truncate">{shortHash(r.record_hash, 11)}</span>
                      {!postMatch && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="h-2.5 w-2.5" />
                          State drift
                        </span>
                      )}
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        className="overflow-hidden border-t border-subtle/80 bg-canvas/70"
                      >
                        <div className="space-y-2 p-2.5 font-mono text-[9.5px]">
                          {/* Metadata Grid */}
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="rounded-lg border border-subtle bg-panel p-1.5">
                              <div className="text-[8px] uppercase tracking-wider text-muted">
                                Trace ID
                              </div>
                              <div className="mt-0.5 truncate text-primary">{r.trace_id}</div>
                            </div>
                            <div className="rounded-lg border border-subtle bg-panel p-1.5">
                              <div className="text-[8px] uppercase tracking-wider text-muted">
                                Policy Rule
                              </div>
                              <div className="mt-0.5 truncate text-primary">
                                {r.policy_rule_id || "none"}
                              </div>
                            </div>
                          </div>

                          {/* State Read-Back Proof */}
                          <div className="rounded-lg border border-subtle bg-panel p-2">
                            <div className="mb-1 flex items-center justify-between">
                              <span className="text-[8.5px] font-semibold uppercase tracking-wider text-muted">
                                DB Read-Back Proof
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[8px] font-bold ${
                                  postMatch
                                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                    : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                }`}
                              >
                                {postMatch ? "MATCH" : "MISMATCH"}
                              </span>
                            </div>
                            <div className="space-y-0.5 text-[9px]">
                              <div className="flex justify-between gap-2">
                                <span className="text-muted">pre:</span>
                                <span className="truncate text-primary/85">
                                  {shortHash(r.pre_state_hash, 9)}
                                </span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-muted">expected:</span>
                                <span className="truncate text-primary/85">
                                  {shortHash(r.expected_post_hash, 9)}
                                </span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-muted">actual:</span>
                                <span
                                  className={`truncate ${
                                    postMatch
                                      ? "text-emerald-600 dark:text-emerald-400"
                                      : "text-amber-600 dark:text-amber-400"
                                  }`}
                                >
                                  {shortHash(r.actual_post_hash, 9)}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Hash Chain Linkage */}
                          <div className="rounded-lg border border-subtle bg-panel p-2">
                            <div className="mb-1 flex items-center gap-1 text-[8.5px] font-semibold uppercase tracking-wider text-muted">
                              <Link2 className="h-2.5 w-2.5 text-accent" />
                              Hash Chain Link
                            </div>
                            <div className="space-y-1 text-[9px]">
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-muted">prev:</span>
                                <span className="min-w-0 flex-1 truncate text-right text-primary/80">
                                  {shortHash(r.prev_hash, 9)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-muted">hash:</span>
                                <span className="min-w-0 flex-1 truncate text-right text-accent">
                                  {shortHash(r.record_hash, 9)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(r.record_hash, `Receipt #${r.seq} hash`)
                                  }
                                  className="shrink-0 rounded border border-subtle p-0.5 text-muted transition hover:border-accent hover:text-primary"
                                  title="Copy full SHA-256 hash"
                                >
                                  {copiedHash === r.record_hash ? (
                                    <Check className="h-2.5 w-2.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="h-2.5 w-2.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
