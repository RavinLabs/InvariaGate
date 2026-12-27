import { useMemo } from "react";
import { ShieldCheck, TrendingUp } from "lucide-react";
import type { TraceDetail, TraceSummary } from "../types";

interface CaseAnalyticsStripProps {
  traces: TraceSummary[];
  detail: TraceDetail | null;
}

const VERDICT_COLS = ["VERIFIED", "S0_BLOCKED", "SILENT_SUCCESS_BLOCKED"] as const;

export function CaseAnalyticsStrip({ traces, detail }: CaseAnalyticsStripProps) {
  const stats = useMemo(() => {
    const total = traces.length;
    const verified = traces.filter((t) => t.verdict === "VERIFIED").length;
    const blocked = traces.filter((t) => t.verdict === "S0_BLOCKED").length;
    const silent = traces.filter((t) => t.verdict === "SILENT_SUCCESS_BLOCKED").length;
    const avgVerify =
      total > 0
        ? (traces.reduce((acc, t) => acc + (t.verify_latency_ms ?? 0), 0) / total).toFixed(2)
        : "0.00";
    const guardedPct = total > 0 ? Math.round(((verified + blocked + silent) / total) * 100) : 0;

    // Build Risk Heatmap: Chaos Mode x Verdict
    const chaosModes = Array.from(new Set(traces.map((t) => t.chaos_mode || "NONE"))).slice(0, 6);
    let maxCell = 1;
    const matrix: Record<string, Record<string, number>> = {};
    for (const cm of chaosModes) {
      matrix[cm] = { VERIFIED: 0, S0_BLOCKED: 0, SILENT_SUCCESS_BLOCKED: 0 };
    }
    for (const t of traces) {
      const cm = t.chaos_mode || "NONE";
      if (!matrix[cm]) continue;
      if (t.verdict === "VERIFIED") matrix[cm].VERIFIED += 1;
      else if (t.verdict === "S0_BLOCKED") matrix[cm].S0_BLOCKED += 1;
      else if (t.verdict === "SILENT_SUCCESS_BLOCKED") matrix[cm].SILENT_SUCCESS_BLOCKED += 1;
      maxCell = Math.max(
        maxCell,
        matrix[cm].VERIFIED,
        matrix[cm].S0_BLOCKED,
        matrix[cm].SILENT_SUCCESS_BLOCKED
      );
    }

    // Build Area Trend Chart from last 20 traces (verify_latency_ms)
    const recent = [...traces].slice(0, 20).reverse();
    const maxLat = Math.max(1, ...recent.map((t) => Math.max(0.5, t.verify_latency_ms ?? 0)));

    return {
      total,
      verified,
      blocked,
      silent,
      avgVerify,
      guardedPct,
      chaosModes,
      matrix,
      maxCell,
      recent,
      maxLat
    };
  }, [traces]);

  const w = 320;
  const h = 76;
  const padY = 8;
  const pts =
    stats.recent.length > 1
      ? stats.recent.map((t, i) => ({
          x: (i / (stats.recent.length - 1)) * w,
          y: h - padY - (Math.max(0, t.verify_latency_ms ?? 0) / stats.maxLat) * (h - padY * 2)
        }))
      : [
          { x: 0, y: h - padY },
          { x: w, y: h - padY }
        ];
  const linePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${w},${h} L0,${h} Z`;

  return (
    <div className="space-y-3">
      {/* Row 1: Trend Area Chart + Risk Heatmap Matrix */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {/* Verify Latency & Zero-Drift Trend Area Chart */}
        <div className="rounded-2xl border border-subtle bg-canvas/75 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[10px]">
            <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted">
              <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
              Verify Latency Trend ({stats.recent.length} runs)
            </span>
            <span className="font-mono text-primary">avg {stats.avgVerify}ms</span>
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-18 w-full">
            <defs>
              <linearGradient id="igHistGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={areaPath} fill="url(#igHistGrad)" />
            <path
              d={linePath}
              fill="none"
              stroke="#38BDF8"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <div className="mt-1.5 flex items-center justify-between font-mono text-[9px] text-muted">
            <span>OK: {stats.verified}</span>
            <span>BLK: {stats.blocked}</span>
            <span>SILENT_CATCH: {stats.silent}</span>
            <span className="text-verified">GROUNDED {stats.guardedPct}%</span>
          </div>
        </div>

        {/* Case Risk Heatmap Matrix (Chaos x Verdict) */}
        <div className="rounded-2xl border border-subtle bg-canvas/75 p-3">
          <div className="mb-1.5 flex items-center justify-between text-[10px]">
            <span className="font-semibold uppercase tracking-wider text-muted">
              Risk Heatmap (Chaos x Verdict)
            </span>
            <span className="font-mono text-muted">n={stats.total}</span>
          </div>
          {stats.chaosModes.length === 0 ? (
            <div className="flex h-16 items-center justify-center text-[10px] text-muted">
              Run scenarios to populate heatmap.
            </div>
          ) : (
            <div className="space-y-1 text-[9px] font-mono">
              <div className="grid grid-cols-12 gap-1 text-muted/80">
                <span className="col-span-4 truncate">CHAOS</span>
                <span className="col-span-3 text-center text-verified">OK</span>
                <span className="col-span-2 text-center text-blocked">BLK</span>
                <span className="col-span-3 text-center text-mismatch">DROP</span>
              </div>
              {stats.chaosModes.map((cm) => {
                const row = stats.matrix[cm];
                const cellStyle = (val: number, rgb: string) => ({
                  backgroundColor:
                    val === 0
                      ? "transparent"
                      : `rgba(${rgb}, ${Math.max(0.18, val / stats.maxCell).toFixed(2)})`
                });
                return (
                  <div key={cm} className="grid grid-cols-12 items-center gap-1">
                    <span className="col-span-4 truncate text-primary">{cm}</span>
                    <span
                      style={cellStyle(row[VERDICT_COLS[0]], "16,185,129")}
                      className="col-span-3 rounded border border-subtle/60 py-0.5 text-center text-primary"
                    >
                      {row[VERDICT_COLS[0]]}
                    </span>
                    <span
                      style={cellStyle(row[VERDICT_COLS[1]], "245,158,11")}
                      className="col-span-2 rounded border border-subtle/60 py-0.5 text-center text-primary"
                    >
                      {row[VERDICT_COLS[1]]}
                    </span>
                    <span
                      style={cellStyle(row[VERDICT_COLS[2]], "239,68,68")}
                      className="col-span-3 rounded border border-subtle/60 py-0.5 text-center text-primary"
                    >
                      {row[VERDICT_COLS[2]]}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Selected Case Grounded Agent Pipeline & Citations */}
      {detail && (
        <div className="rounded-2xl border border-subtle bg-canvas/75 p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
            <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              Zero-Drift Agent Pipeline &amp; Citations
            </span>
            <span className="font-mono text-[9px] text-verified">
              cite: {detail.trace.trace_id} · spans={detail.spans.length}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {detail.spans.map((s, idx) => {
              const ok = s.status.toUpperCase() === "OK";
              return (
                <div key={s.span_id} className="flex items-center gap-1.5">
                  <div
                    className={`rounded-xl border px-2.5 py-1.5 font-mono text-[10px] ${
                      ok
                        ? "border-verified/35 bg-verified/10 text-primary"
                        : "border-mismatch/40 bg-mismatch/10 text-mismatch"
                    }`}
                  >
                    <div className="font-semibold">{s.span_name}</div>
                    <div className="text-[9px] text-muted">
                      {s.span_kind} · {s.latency_ms}ms
                    </div>
                  </div>
                  {idx < detail.spans.length - 1 && (
                    <span className="font-mono text-xs text-muted/60">-&gt;</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
