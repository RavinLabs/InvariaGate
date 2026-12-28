import { useState } from "react";
import { Code2 } from "lucide-react";

interface HumanJsonViewProps {
  raw?: string | null;
  emptyLabel?: string;
}

function humanizeKey(key: string): string {
  return key
    .replace(/_hex$/, "")
    .replace(/_utc$/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatScalar(key: string, val: unknown): string {
  if (val === null || val === undefined) return "None";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (typeof val === "number") {
    if (key.endsWith("_cents")) return `$${(val / 100).toFixed(2)}`;
    if (key.endsWith("_us")) return `${val.toLocaleString()} us`;
    if (key.endsWith("_ms")) return `${val.toLocaleString()} ms`;
    return val.toLocaleString();
  }
  const s = String(val);
  if (/^[0-9a-f]{24,}$/i.test(s)) {
    return `${s.slice(0, 10)}…${s.slice(-6)}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d.toLocaleString();
  }
  return s;
}

function toneForValue(key: string, val: unknown): string {
  const s = String(val).toUpperCase();
  if (key === "decision" || key === "verdict" || key === "status") {
    if (s === "ALLOW" || s === "VERIFIED" || s === "OK" || s === "VALID") {
      return "border-verified/40 bg-verified/12 text-verified font-bold";
    }
    if (s === "DENY" || s === "BLOCKED" || s === "ERROR" || s === "MISMATCH") {
      return "border-mismatch/40 bg-mismatch/12 text-mismatch font-bold";
    }
    if (s === "ESCALATE" || s === "WARN" || s === "PAUSED" || s === "HELD") {
      return "border-blocked/40 bg-blocked/12 text-blocked font-bold";
    }
  }
  return "";
}

function renderValue(key: string, val: unknown, depth = 0): React.ReactNode {
  if (val === null || val === undefined) {
    return <span className="text-muted">None</span>;
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return <span className="text-muted">None (0)</span>;
    if (val.every((x) => typeof x === "string" || typeof x === "number" || typeof x === "boolean")) {
      return (
        <div className="flex flex-wrap gap-1">
          {val.map((x, idx) => (
            <span
              key={idx}
              className="rounded border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9.5px] text-primary"
            >
              {String(x)}
            </span>
          ))}
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        {val.map((item, idx) => (
          <div key={idx} className="rounded-lg border border-subtle/70 bg-canvas/70 p-2">
            {renderValue(key, item, depth + 1)}
          </div>
        ))}
      </div>
    );
  }
  if (typeof val === "object") {
    const entries = Object.entries(val as Record<string, unknown>);
    if (entries.length === 0) return <span className="text-muted">None</span>;
    return (
      <div className={depth === 0 ? "space-y-1.5" : "space-y-1 border-l-2 border-subtle/70 pl-2.5"}>
        {entries.map(([k, v]) => {
          const isComplex = typeof v === "object" && v !== null;
          if (isComplex) {
            return (
              <div key={k} className="space-y-1">
                <div className="text-[10px] font-semibold text-primary">{humanizeKey(k)}</div>
                {renderValue(k, v, depth + 1)}
              </div>
            );
          }
          const badgeCls = toneForValue(k, v);
          return (
            <div key={k} className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
              <span className="text-muted">{humanizeKey(k)}</span>
              <span
                className={
                  badgeCls
                    ? `rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${badgeCls}`
                    : "break-all text-right font-medium text-primary"
                }
                title={typeof v === "string" && v.length > 24 ? v : undefined}
              >
                {formatScalar(k, v)}
              </span>
            </div>
          );
        })}
      </div>
    );
  }
  const badgeCls = toneForValue(key, val);
  return (
    <span
      className={
        badgeCls
          ? `rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${badgeCls}`
          : "font-medium text-primary"
      }
    >
      {formatScalar(key, val)}
    </span>
  );
}

export function HumanJsonView({ raw, emptyLabel = "No parameters" }: HumanJsonViewProps) {
  const [showRaw, setShowRaw] = useState(false);

  if (!raw || !raw.trim()) {
    return (
      <div className="rounded-lg border border-subtle/70 bg-canvas/70 px-2.5 py-2 text-[10.5px] text-muted">
        {emptyLabel}
      </div>
    );
  }

  let parsed: unknown = null;
  let isJson = false;
  try {
    parsed = JSON.parse(raw);
    isJson = true;
  } catch {
    isJson = false;
  }

  if (isJson && typeof parsed === "object" && parsed !== null && Object.keys(parsed).length === 0) {
    return (
      <div className="rounded-lg border border-subtle/70 bg-canvas/70 px-2.5 py-2 text-[10.5px] text-muted">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="relative rounded-lg border border-subtle/70 bg-canvas/80 p-2.5">
      {isJson && (
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          title={showRaw ? "Show readable view" : "Show raw JSON"}
          className="absolute right-2 top-2 inline-flex items-center gap-1 rounded border border-subtle bg-panel px-1.5 py-0.5 font-mono text-[9px] text-muted transition hover:border-accent/45 hover:text-primary"
        >
          <Code2 className="h-2.5 w-2.5" />
          {showRaw ? "Pretty" : "Raw"}
        </button>
      )}
      <div className="max-h-40 overflow-auto overscroll-contain pr-12">
        {isJson && !showRaw ? (
          renderValue("root", parsed, 0)
        ) : (
          <pre className="whitespace-pre-wrap break-all font-mono text-[10px] leading-relaxed text-primary/90">
            {isJson ? JSON.stringify(parsed, null, 2) : raw}
          </pre>
        )}
      </div>
    </div>
  );
}
