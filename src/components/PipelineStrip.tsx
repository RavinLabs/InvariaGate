import type { SpanRecord } from "../types";
import { CheckCircle2, ShieldAlert, XCircle, Circle } from "lucide-react";

const STAGES = [
  { key: "context_build", label: "1. Context" },
  { key: "llm_propose", label: "2. Propose" },
  { key: "policy_guard", label: "3. Policy Guard" },
  { key: "api_execute", label: "4. Execute" },
  { key: "db_readback", label: "5. DB Read-Back" }
];

export function PipelineStrip({ spans }: { spans: SpanRecord[] }) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {STAGES.map((stage) => {
        const span = spans.find((s) => s.span_name === stage.key);
        const status = span?.status ?? "SKIPPED";
        const cls =
          status === "OK"
            ? "border-verified/40 bg-verified/10 text-verified"
            : status === "BLOCKED"
              ? "border-blocked/40 bg-blocked/10 text-blocked"
              : status === "MISMATCH" || status === "ERROR"
                ? "border-mismatch/40 bg-mismatch/10 text-mismatch"
                : "border-subtle bg-elevated/40 text-muted";

        const Icon =
          status === "OK"
            ? CheckCircle2
            : status === "BLOCKED"
              ? ShieldAlert
              : status === "MISMATCH" || status === "ERROR"
                ? XCircle
                : Circle;

        return (
          <div key={stage.key} className={`rounded-xl border px-3 py-2.5 transition ${cls}`}>
            <div className="flex items-center gap-1.5 text-[11px] font-semibold">
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{stage.label}</span>
            </div>
            <div className="mt-1 flex items-center justify-between font-mono text-[10px] opacity-80">
              <span>{status}</span>
              <span>{span ? `${span.latency_ms}ms` : "-"}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
