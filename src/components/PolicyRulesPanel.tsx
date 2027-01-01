import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Edit3,
  LayoutGrid,
  Save,
  ShieldCheck
} from "lucide-react";

interface PolicyRule {
  id: string;
  action_type: string;
  severity?: string | null;
  on_violation?: string | null;
  max_auto_cents?: number | null;
  max_unlocks_24h?: number | null;
  require_idempotency?: boolean | null;
  require_mfa?: boolean | null;
  require_linked_entity_verified?: boolean | null;
  allowed_statuses?: string[] | null;
  forbidden_auto_roles?: string[] | null;
  [key: string]: unknown;
}

interface PolicyDoc {
  policy_version?: string;
  retry_policy?: {
    max_retries?: number;
    retryable_chaos?: string[];
  };
  rules?: PolicyRule[];
  [key: string]: unknown;
}

interface Props {
  policyText: string;
  policyHash: string;
  onChange: (nextText: string) => void;
  onSave: () => Promise<void> | void;
  onCopy?: (label: string) => void;
}

function severityStyle(sev?: string | null): string {
  const s = (sev ?? "").toUpperCase();
  if (s === "S0") {
    return "border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-400";
  }
  if (s === "S1") {
    return "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-400";
  }
  return "border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-400";
}

function violationStyle(action?: string | null): string {
  if ((action ?? "").toUpperCase() === "BLOCK") {
    return "bg-rose-600 text-white";
  }
  return "bg-amber-600 text-white";
}

function HighlightedJsonLine({ line }: { line: string }) {
  // Tokenize JSON keys, strings, numbers, booleans, and null cleanly without dangerouslySetInnerHTML
  const keyMatch = line.match(/^(\s*)"([^"]+)"(\s*:\s*)(.*)$/);
  if (!keyMatch) {
    const trimmed = line.trim();
    if (/^"[^"]*",?$/.test(trimmed)) {
      return <span className="text-emerald-700 dark:text-emerald-400">{line}</span>;
    }
    return <span className="text-muted">{line}</span>;
  }

  const [, indent, key, colon, rawVal] = keyMatch;
  const valTrim = rawVal.trim();
  let valClass = "text-primary";
  if (valTrim.startsWith('"')) {
    valClass = "text-emerald-700 dark:text-emerald-400";
  } else if (/^-?\d/.test(valTrim)) {
    valClass = "text-amber-700 dark:text-amber-400";
  } else if (valTrim.startsWith("true") || valTrim.startsWith("false")) {
    valClass = "text-violet-700 dark:text-violet-400 font-semibold";
  } else if (valTrim.startsWith("null")) {
    valClass = "text-rose-600/80 dark:text-rose-400/80 italic";
  }

  return (
    <>
      <span>{indent}</span>
      <span className="text-indigo-700 dark:text-indigo-400 font-medium">&quot;{key}&quot;</span>
      <span className="text-muted">{colon}</span>
      <span className={valClass}>{rawVal}</span>
    </>
  );
}

export function PolicyRulesPanel({ policyText, policyHash, onChange, onSave, onCopy }: Props) {
  const [view, setView] = useState<"visual" | "code">("visual");
  const [editingRaw, setEditingRaw] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const parsed = useMemo<{ doc: PolicyDoc | null; error: string | null }>(() => {
    try {
      const obj = JSON.parse(policyText) as PolicyDoc;
      return { doc: obj, error: null };
    } catch (err) {
      return { doc: null, error: String(err) };
    }
  }, [policyText]);

  const rules = parsed.doc?.rules ?? [];
  const lines = useMemo(() => policyText.split("\n"), [policyText]);

  const updateRule = (idx: number, patch: Partial<PolicyRule>) => {
    if (!parsed.doc?.rules) return;
    const nextRules = parsed.doc.rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    const nextDoc: PolicyDoc = { ...parsed.doc, rules: nextRules };
    onChange(JSON.stringify(nextDoc, null, 2));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  const handleCopyHash = async () => {
    if (!policyHash) return;
    try {
      await navigator.clipboard.writeText(policyHash);
      setCopied(true);
      onCopy?.("Policy SHA-256 hash");
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore if clipboard unavailable
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Top Status & Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-subtle bg-panel p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            Enforced by Rust
          </span>
          {parsed.doc?.policy_version && (
            <span className="rounded-lg border border-subtle bg-canvas px-2 py-1 font-mono text-[10px] font-semibold text-primary">
              v{parsed.doc.policy_version}
            </span>
          )}
          <span className="rounded-lg border border-subtle bg-canvas px-2 py-1 font-mono text-[10px] text-muted">
            {rules.length} rules
          </span>
          {parsed.doc?.retry_policy?.max_retries !== undefined && (
            <span className="rounded-lg border border-subtle bg-canvas px-2 py-1 font-mono text-[10px] text-muted">
              retries: {parsed.doc.retry_policy.max_retries}
            </span>
          )}
          {policyHash && (
            <button
              type="button"
              onClick={() => void handleCopyHash()}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-1 font-mono text-[10px] text-muted transition hover:border-accent hover:text-primary"
              title="Copy full policy SHA-256 hash"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              {policyHash.slice(0, 12)}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl border border-subtle bg-canvas p-0.5">
            {(
              [
                { id: "visual", label: "Visual", icon: LayoutGrid },
                { id: "code", label: "JSON", icon: Code2 }
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`relative inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    active ? "text-primary" : "text-muted hover:text-primary"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="policy-view-pill"
                      className="absolute inset-0 rounded-lg border border-accent/40 bg-panel shadow-sm"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                  <Icon className="relative z-10 h-3 w-3" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || Boolean(parsed.error)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Validate & Save"}
          </button>
        </div>
      </div>

      {parsed.error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-700 dark:text-rose-400">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Invalid JSON: {parsed.error}
        </div>
      )}

      {/* Visual Rule Cards */}
      {view === "visual" && parsed.doc ? (
        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
          {rules.map((rule, idx) => (
            <div
              key={rule.id || idx}
              className="rounded-2xl border border-subtle bg-panel p-3.5 transition hover:border-accent/35"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${severityStyle(
                      rule.severity
                    )}`}
                  >
                    {rule.severity ?? "S1"}
                  </span>
                  <span className="font-mono text-xs font-bold text-primary">{rule.id}</span>
                  <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 dark:text-indigo-400">
                    {rule.action_type}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateRule(idx, {
                      on_violation:
                        (rule.on_violation ?? "ESCALATE_HITL") === "BLOCK"
                          ? "ESCALATE_HITL"
                          : "BLOCK"
                    })
                  }
                  title="Click to toggle violation action"
                  className={`rounded-md px-2.5 py-0.5 font-mono text-[10px] font-bold transition hover:opacity-90 ${violationStyle(
                    rule.on_violation
                  )}`}
                >
                  {rule.on_violation ?? "ESCALATE_HITL"}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2.5 text-[11px]">
                {typeof rule.max_auto_cents === "number" && (
                  <label className="inline-flex items-center gap-2 rounded-lg border border-subtle bg-canvas px-2.5 py-1.5">
                    <span className="font-mono text-[10px] text-muted">Auto-cap ($)</span>
                    <input
                      type="number"
                      min={0}
                      step={5}
                      value={Math.round(rule.max_auto_cents / 100)}
                      onChange={(e) =>
                        updateRule(idx, {
                          max_auto_cents: Math.max(0, Number(e.target.value) || 0) * 100
                        })
                      }
                      className="w-20 bg-transparent font-mono text-[11px] font-semibold text-amber-700 outline-none dark:text-amber-400"
                    />
                  </label>
                )}

                {typeof rule.max_unlocks_24h === "number" && (
                  <label className="inline-flex items-center gap-2 rounded-lg border border-subtle bg-canvas px-2.5 py-1.5">
                    <span className="font-mono text-[10px] text-muted">Max unlocks / 24h</span>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={rule.max_unlocks_24h}
                      onChange={(e) =>
                        updateRule(idx, {
                          max_unlocks_24h: Math.max(1, Number(e.target.value) || 1)
                        })
                      }
                      className="w-12 bg-transparent font-mono text-[11px] font-semibold text-amber-700 outline-none dark:text-amber-400"
                    />
                  </label>
                )}

                {rule.require_mfa !== null && rule.require_mfa !== undefined && (
                  <button
                    type="button"
                    onClick={() => updateRule(idx, { require_mfa: !rule.require_mfa })}
                    className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-semibold transition ${
                      rule.require_mfa
                        ? "border-violet-500/40 bg-violet-500/12 text-violet-700 dark:text-violet-400"
                        : "border-subtle bg-canvas text-muted"
                    }`}
                  >
                    MFA: {rule.require_mfa ? "REQUIRED" : "OFF"}
                  </button>
                )}

                {rule.require_idempotency !== null && rule.require_idempotency !== undefined && (
                  <button
                    type="button"
                    onClick={() =>
                      updateRule(idx, { require_idempotency: !rule.require_idempotency })
                    }
                    className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] font-semibold transition ${
                      rule.require_idempotency
                        ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-400"
                        : "border-subtle bg-canvas text-muted"
                    }`}
                  >
                    Idempotency: {rule.require_idempotency ? "ON" : "OFF"}
                  </button>
                )}

                {Array.isArray(rule.forbidden_auto_roles) &&
                  rule.forbidden_auto_roles.length > 0 && (
                    <span className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 font-mono text-[10px] text-rose-700 dark:text-rose-400">
                      forbidden roles: {rule.forbidden_auto_roles.join(", ")}
                    </span>
                  )}

                {Array.isArray(rule.allowed_statuses) && rule.allowed_statuses.length > 0 && (
                  <span className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 font-mono text-[10px] text-sky-700 dark:text-sky-400">
                    allowed: {rule.allowed_statuses.join(", ")}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Syntax-Colored Code View with Edit Toggle */
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-subtle bg-panel">
          <div className="flex items-center justify-between border-b border-subtle bg-canvas/60 px-3 py-1.5">
            <span className="font-mono text-[10px] font-semibold text-muted">
              policies/invariants.json
            </span>
            <button
              type="button"
              onClick={() => setEditingRaw((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-panel px-2 py-0.5 text-[10px] font-semibold text-primary transition hover:border-accent"
            >
              <Edit3 className="h-3 w-3" />
              {editingRaw ? "Done Editing (Color View)" : "Edit Raw JSON"}
            </button>
          </div>
          {editingRaw ? (
            <textarea
              value={policyText}
              onChange={(e) => onChange(e.target.value)}
              spellCheck={false}
              className="w-full flex-1 resize-none bg-canvas p-3 font-mono text-[11px] leading-relaxed text-primary outline-none"
            />
          ) : (
            <div className="min-h-0 flex-1 overflow-auto bg-canvas/60 p-3 font-mono text-[11px] leading-relaxed">
              {lines.map((line, i) => (
                <div key={i} className="flex">
                  <span className="mr-3 w-7 shrink-0 select-none text-right text-[10px] text-muted/60">
                    {i + 1}
                  </span>
                  <span className="whitespace-pre">
                    <HighlightedJsonLine line={line} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
