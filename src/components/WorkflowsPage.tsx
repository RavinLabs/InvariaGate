import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Database,
  FileJson,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Workflow
} from "lucide-react";
import { api, type CustomRule, type CustomWorkflowRecord } from "../api";
import { AnimatedSelect } from "./AnimatedSelect";

interface Props {
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

const DOMAIN_PRESETS: Array<{
  label: string;
  domain: string;
  action_name: string;
  target_entity: string;
  params: string;
  rules: CustomRule[];
  requires_human_review: boolean;
}> = [
  {
    label: "Finance Expense",
    domain: "finance",
    action_name: "expense.approve",
    target_entity: "inv_9042",
    params: JSON.stringify({ amount_usd: 320, department: "engineering" }, null, 2),
    rules: [{ field: "amount_usd", op: "lte", value: 500, rule_id: "FIN-CAP-500" }],
    requires_human_review: false
  },
  {
    label: "DevOps Deploy",
    domain: "devops",
    action_name: "service.restart",
    target_entity: "api-gateway-prod",
    params: JSON.stringify({ env: "staging", replicas: 3 }, null, 2),
    rules: [{ field: "env", op: "neq", value: "prod-db", rule_id: "OPS-NO-PROD-DB" }],
    requires_human_review: false
  },
  {
    label: "HR Offer Grant",
    domain: "hr",
    action_name: "offer.approve",
    target_entity: "cand_441",
    params: JSON.stringify({ level: "L4", bonus_usd: 15000 }, null, 2),
    rules: [{ field: "bonus_usd", op: "lte", value: 10000, rule_id: "HR-BONUS-CAP" }],
    requires_human_review: true
  },
  {
    label: "Healthcare Access",
    domain: "healthcare",
    action_name: "record.share",
    target_entity: "patient_778",
    params: JSON.stringify({ role: "nurse", encrypted: true }, null, 2),
    rules: [
      { field: "encrypted", op: "eq", value: true, rule_id: "HIPAA-ENC" },
      { field: "role", op: "not_in", value: ["external", "temp"], rule_id: "HIPAA-RBAC" }
    ],
    requires_human_review: false
  }
];

function parseRuleValue(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const trimmed = raw.trim();
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;
  if (trimmed !== "" && !Number.isNaN(Number(trimmed))) return Number(trimmed);
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  return raw;
}

function previewRule(params: Record<string, unknown> | null, rule: CustomRule): boolean | null {
  if (!params || !rule.field.trim()) return null;
  const actual = params[rule.field.trim()];
  const expected = parseRuleValue(rule.value);
  switch (rule.op) {
    case "lte":
      return typeof actual === "number" && typeof expected === "number" ? actual <= expected : false;
    case "gte":
      return typeof actual === "number" && typeof expected === "number" ? actual >= expected : false;
    case "eq":
      return JSON.stringify(actual) === JSON.stringify(expected);
    case "neq":
      return JSON.stringify(actual) !== JSON.stringify(expected);
    case "not_in":
      return Array.isArray(expected) ? !expected.some((v) => JSON.stringify(v) === JSON.stringify(actual)) : true;
    default:
      return null;
  }
}

export function WorkflowsPage({ onToast }: Props) {
  const [domain, setDomain] = useState("finance");
  const [actionName, setActionName] = useState("expense.approve");
  const [targetEntity, setTargetEntity] = useState("inv_9042");
  const [paramsText, setParamsText] = useState(
    JSON.stringify({ amount_usd: 320, department: "engineering" }, null, 2)
  );
  const [rules, setRules] = useState<CustomRule[]>([
    { field: "amount_usd", op: "lte", value: 500, rule_id: "FIN-CAP-500" }
  ]);
  const [requireReview, setRequireReview] = useState(false);
  const [running, setRunning] = useState(false);
  const [lastVerdict, setLastVerdict] = useState<string | null>(null);
  const [records, setRecords] = useState<CustomWorkflowRecord[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadHistory = async () => {
    try {
      const list = await api.listCustomWorkflows(50);
      setRecords(list);
    } catch (e) {
      onToast("error", "Failed to load workflows", String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const parsedParams = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(paramsText || "{}") as Record<string, unknown> };
    } catch {
      return { ok: false as const, value: null };
    }
  }, [paramsText]);

  const rulePreviews = useMemo(
    () => rules.map((r) => previewRule(parsedParams.value, r)),
    [parsedParams.value, rules]
  );

  const allPreviewPass = rulePreviews.every((p) => p !== false);

  const verifiedCount = records.filter((r) => r.verdict === "VERIFIED").length;
  const blockedCount = records.filter((r) => r.verdict === "POLICY_BLOCKED").length;
  const heldCount = records.filter((r) => r.verdict === "NEEDS_APPROVAL").length;

  const applyPreset = (p: (typeof DOMAIN_PRESETS)[number]) => {
    setDomain(p.domain);
    setActionName(p.action_name);
    setTargetEntity(p.target_entity);
    setParamsText(p.params);
    setRules(p.rules);
    setRequireReview(p.requires_human_review);
    setLastVerdict(null);
  };

  const reloadRecord = (rec: CustomWorkflowRecord) => {
    setDomain(rec.domain);
    setActionName(rec.action_name);
    setTargetEntity(rec.target_entity);
    try {
      setParamsText(JSON.stringify(JSON.parse(rec.params_json), null, 2));
    } catch {
      setParamsText(rec.params_json);
    }
    setLastVerdict(rec.verdict);
    onToast("info", `Loaded ${rec.action_name} into builder`);
  };

  const addRule = () => {
    setRules((prev) => [
      ...prev,
      { field: "amount_usd", op: "lte", value: 100, rule_id: `RULE-${prev.length + 1}` }
    ]);
  };

  const updateRule = (idx: number, patch: Partial<CustomRule>) => {
    setRules((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeRule = (idx: number) => {
    setRules((prev) => prev.filter((_, i) => i !== idx));
  };

  const runWorkflow = async () => {
    if (!parsedParams.ok || !parsedParams.value) {
      onToast("error", "Invalid Params JSON", "Fix JSON syntax before running.");
      return;
    }
    setRunning(true);
    try {
      const normalizedRules = rules.map((r) => ({ ...r, value: parseRuleValue(r.value) }));
      const rec = await api.runCustomWorkflow({
        domain: domain.trim() || "custom",
        action_name: actionName.trim() || "action.run",
        target_entity: targetEntity.trim() || "entity_1",
        params: parsedParams.value,
        rules: normalizedRules,
        requires_human_review: requireReview
      });
      setLastVerdict(rec.verdict);
      setExpandedId(rec.id);
      onToast(
        rec.verdict === "VERIFIED" ? "success" : "error",
        `${rec.verdict} (${rec.domain})`,
        `${rec.reason} · #${rec.receipt_sha256.slice(0, 8)}`
      );
      await loadHistory();
    } catch (e) {
      onToast("error", "Workflow execution failed", String(e));
    } finally {
      setRunning(false);
    }
  };

  const verdictTone = (v: string | null) =>
    v === "VERIFIED"
      ? "border-verified/40 bg-verified/10 text-verified"
      : v === "POLICY_BLOCKED"
        ? "border-blocked/40 bg-blocked/10 text-blocked"
        : v === "NEEDS_APPROVAL"
          ? "border-accent/40 bg-accent/10 text-accent"
          : "border-subtle bg-canvas text-muted";

  return (
    <motion.div
      key="workflows-page"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Header + Presets */}
      <div className="rounded-2xl border border-subtle/80 bg-panel/75 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-subtle bg-elevated">
              <Workflow className="h-4 w-4 text-primary" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-primary">
                Multi-Domain Workflow Engine
              </h2>
              <div className="text-[10px] text-muted">
                Build, dry-run, and execute deterministic rule pipelines for any business domain (persisted in <code className="font-mono">workflows.db</code>).
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {DOMAIN_PRESETS.map((p) => {
              const active = domain === p.domain && actionName === p.action_name;
              return (
                <motion.button
                  key={p.label}
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={() => applyPreset(p)}
                  className={`relative rounded-lg border px-2.5 py-1 text-[10px] font-medium transition ${
                    active
                      ? "border-accent/50 text-accent"
                      : "border-subtle bg-canvas text-muted hover:text-primary"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="wfPresetPill"
                      transition={{ type: "spring", stiffness: 460, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-accent/12"
                    />
                  )}
                  <span className="relative z-10">{p.label}</span>
                </motion.button>
              );
            })}
          </div>
        </div>

        {/* Live Visual 4-Stage Pipeline Graph */}
        <div className="mt-4 grid grid-cols-1 items-center gap-2 md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]">
          <div className="rounded-xl border border-subtle bg-canvas/70 px-3 py-2">
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-muted">
              <FileJson className="h-3 w-3 text-primary" /> 1. Trigger & Payload
            </div>
            <div className="mt-0.5 truncate font-mono text-[11px] font-semibold text-primary">
              {domain || "domain"} · {actionName || "action"}
            </div>
            <div className="truncate font-mono text-[9px] text-muted">
              target: {targetEntity || "entity"}
            </div>
          </div>
          <ArrowRight className="mx-auto hidden h-3.5 w-3.5 text-muted md:block" />

          <motion.div
            layout
            key={`rules-${allPreviewPass}-${parsedParams.ok}`}
            initial={{ scale: 0.97, opacity: 0.8 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
            className={`rounded-xl border px-3 py-2 transition-colors duration-200 ${
              !parsedParams.ok
                ? "border-blocked/40 bg-blocked/10"
                : allPreviewPass
                  ? "border-verified/40 bg-verified/10"
                  : "border-blocked/40 bg-blocked/10"
            }`}
          >
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-muted">
              <ShieldCheck className="h-3 w-3" /> 2. Rules Gate ({rules.length})
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-primary">
              {!parsedParams.ok
                ? "Invalid JSON"
                : allPreviewPass
                  ? "Dry-run: PASS"
                  : "Dry-run: BLOCK"}
            </div>
            <div className="font-mono text-[9px] text-muted">Rust-enforced outside LLM</div>
          </motion.div>
          <ArrowRight className="mx-auto hidden h-3.5 w-3.5 text-muted md:block" />

          <motion.div
            layout
            animate={{ scale: 1 }}
            transition={{ duration: 0.2 }}
            className={`rounded-xl border px-3 py-2 transition-colors duration-200 ${
              requireReview
                ? "border-accent/40 bg-accent/10"
                : "border-subtle bg-canvas/70"
            }`}
          >
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-muted">
              <UserCheck className="h-3 w-3" /> 3. Review Gate
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-primary">
              {requireReview ? "Human Hold" : "Auto-Proceed"}
            </div>
            <div className="font-mono text-[9px] text-muted">
              {requireReview ? "Routes to approval" : "Instant when rules pass"}
            </div>
          </motion.div>
          <ArrowRight className="mx-auto hidden h-3.5 w-3.5 text-muted md:block" />

          <motion.div
            key={`verdict-${lastVerdict ?? "idle"}`}
            initial={{ scale: 0.96, opacity: 0.7 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
            className={`rounded-xl border px-3 py-2 transition-colors duration-200 ${verdictTone(lastVerdict)}`}
          >
            <div className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider opacity-80">
              <Database className="h-3 w-3" /> 4. Persist Receipt
            </div>
            <div className="mt-0.5 font-mono text-[11px] font-bold">
              {lastVerdict || "Ready to Run"}
            </div>
            <div className="font-mono text-[9px] opacity-80">SQLite + SHA-256</div>
          </motion.div>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid min-h-0 gap-4 xl:grid-cols-12">
        {/* Left: Spacious Workflow Builder */}
        <div className="space-y-4 rounded-2xl border border-subtle/80 bg-panel/75 p-4 xl:col-span-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Domain
              </label>
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Action Name
              </label>
              <input
                value={actionName}
                onChange={(e) => setActionName(e.target.value)}
                className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Target Entity
              </label>
              <input
                value={targetEntity}
                onChange={(e) => setTargetEntity(e.target.value)}
                className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Payload Params (JSON)
              </label>
              <span
                className={`font-mono text-[9px] font-semibold ${
                  parsedParams.ok ? "text-verified" : "text-blocked"
                }`}
              >
                {parsedParams.ok ? "Valid JSON" : "Syntax error"}
              </span>
            </div>
            <textarea
              value={paramsText}
              onChange={(e) => setParamsText(e.target.value)}
              rows={5}
              className="w-full rounded-xl border border-subtle bg-canvas p-3 font-mono text-[11px] leading-relaxed text-primary focus:border-accent focus:outline-none"
            />
          </div>

          {/* Spacious Rule Cards (Zero Clipping!) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                Deterministic Rules ({rules.length})
              </span>
              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={addRule}
                className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2.5 py-1 text-[10px] font-semibold text-primary hover:border-accent/50"
              >
                <Plus className="h-3 w-3" /> Add Rule
              </motion.button>
            </div>

            <AnimatePresence initial={false} mode="popLayout">
            {rules.map((r, i) => {
              const preview = rulePreviews[i];
              return (
                <motion.div
                  layout
                  key={`${r.rule_id || "rule"}-${i}`}
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.97 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-2 rounded-xl border border-subtle/80 bg-canvas/60 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold text-primary">
                      Rule #{i + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      {preview !== null && (
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-[9px] font-bold ${
                            preview
                              ? "border-verified/40 bg-verified/10 text-verified"
                              : "border-blocked/40 bg-blocked/10 text-blocked"
                          }`}
                        >
                          {preview ? "PASS" : "FAIL"}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeRule(i)}
                        className="rounded-md p-1 text-muted hover:bg-elevated hover:text-blocked"
                        aria-label="Remove rule"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-0.5 block font-mono text-[9px] text-muted">
                        Field Name
                      </label>
                      <input
                        value={r.field}
                        onChange={(e) => updateRule(i, { field: e.target.value })}
                        placeholder="amount_usd"
                        className="w-full rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block font-mono text-[9px] text-muted">
                        Operator
                      </label>
                      <AnimatedSelect
                        value={r.op}
                        direction="down"
                        onChange={(val) => updateRule(i, { op: val })}
                        className="w-full [&>button]:w-full [&>button]:justify-between [&>div]:w-full"
                        options={[
                          { value: "lte", label: "lte (<=)" },
                          { value: "gte", label: "gte (>=)" },
                          { value: "eq", label: "eq (==)" },
                          { value: "neq", label: "neq (!=)" },
                          { value: "not_in", label: "not_in (list)" }
                        ]}
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block font-mono text-[9px] text-muted">
                        Expected / Cap Value
                      </label>
                      <input
                        value={typeof r.value === "string" ? r.value : JSON.stringify(r.value)}
                        onChange={(e) => updateRule(i, { value: e.target.value })}
                        placeholder="500"
                        className="w-full rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-0.5 block font-mono text-[9px] text-muted">
                        Rule ID
                      </label>
                      <input
                        value={r.rule_id || ""}
                        onChange={(e) => updateRule(i, { rule_id: e.target.value })}
                        placeholder="FIN-CAP-500"
                        className="w-full rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-muted focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>
                </motion.div>
              );
            })}
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              role="switch"
              aria-checked={requireReview}
              onClick={() => setRequireReview((v) => !v)}
              className="flex items-center gap-2.5 text-[11px] text-primary"
            >
              <span
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition ${
                  requireReview ? "border-accent bg-accent/25" : "border-subtle bg-canvas"
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: "spring", stiffness: 520, damping: 32 }}
                  className={`inline-block h-3.5 w-3.5 rounded-full ${
                    requireReview ? "translate-x-4 bg-accent" : "translate-x-1 bg-muted"
                  }`}
                />
              </span>
              <span>Hold for Human Review</span>
            </button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              disabled={running || !parsedParams.ok}
              onClick={() => void runWorkflow()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:opacity-40"
            >
              <Play className={`h-3.5 w-3.5 ${running ? "animate-pulse" : ""}`} />
              {running ? "Running Pipeline..." : "Run Workflow"}
            </motion.button>
          </div>
        </div>

        {/* Right: Rich Execution Ledger */}
        <div className="flex min-h-0 flex-col gap-3 rounded-2xl border border-subtle/80 bg-panel/75 p-4 xl:col-span-6">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-primary">
              Execution Ledger (workflows.db)
            </span>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2.5 py-1 text-[10px] font-medium text-primary hover:border-accent/50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2 font-mono text-[10px]">
            <div className="rounded-xl border border-subtle bg-canvas/60 px-2.5 py-2">
              <div className="text-[9px] text-muted">TOTAL</div>
              <div className="text-base font-bold text-primary">{records.length}</div>
            </div>
            <div className="rounded-xl border border-verified/30 bg-verified/10 px-2.5 py-2">
              <div className="text-[9px] text-muted">VERIFIED</div>
              <div className="text-base font-bold text-verified">{verifiedCount}</div>
            </div>
            <div className="rounded-xl border border-blocked/30 bg-blocked/10 px-2.5 py-2">
              <div className="text-[9px] text-muted">BLOCKED</div>
              <div className="text-base font-bold text-blocked">{blockedCount}</div>
            </div>
            <div className="rounded-xl border border-accent/30 bg-accent/10 px-2.5 py-2">
              <div className="text-[9px] text-muted">HELD</div>
              <div className="text-base font-bold text-accent">{heldCount}</div>
            </div>
          </div>

          {records.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-subtle py-12 text-center text-muted">
              <Workflow className="mb-2 h-6 w-6 opacity-40" />
              <div className="text-xs font-medium text-primary">No workflow runs persisted yet</div>
              <div className="mt-1 max-w-xs text-[10px]">
                Select a domain preset, verify the live Dry-Run badges on the left, and click Run Workflow.
              </div>
            </div>
          ) : (
            <div className="max-h-[460px] space-y-2 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <AnimatePresence initial={false} mode="popLayout">
              {records.map((rec) => {
                const ok = rec.verdict === "VERIFIED";
                const isOpen = expandedId === rec.id;
                return (
                  <motion.div
                    layout
                    key={rec.id}
                    initial={{ opacity: 0, y: -10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                    className="rounded-xl border border-subtle/80 bg-canvas/55 transition hover:border-accent/40"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : rec.id)}
                      className="flex w-full items-center justify-between gap-2 p-3 text-left"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {isOpen ? (
                          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-accent" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                        )}
                        {ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-blocked" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold uppercase text-accent">
                              {rec.domain}
                            </span>
                            <span className="truncate font-mono text-[11px] font-semibold text-primary">
                              {rec.action_name}
                            </span>
                          </div>
                          <div className="truncate font-mono text-[9px] text-muted">
                            {rec.target_entity} · #{rec.receipt_sha256.slice(0, 12)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md border px-2 py-0.5 font-mono text-[9px] font-bold ${verdictTone(rec.verdict)}`}
                      >
                        {rec.verdict}
                      </span>
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.18 }}
                          className="overflow-hidden border-t border-subtle/60"
                        >
                          <div className="space-y-2 p-3">
                            <div className="text-[11px] text-primary">{rec.reason}</div>
                            {rec.triggered_rule && (
                              <div className="font-mono text-[10px] text-blocked">
                                triggered_rule: {rec.triggered_rule}
                              </div>
                            )}
                            <pre className="max-h-36 overflow-auto rounded-lg border border-slate-700 bg-slate-900 p-2 font-mono text-[10px] text-slate-100">
                              {rec.params_json}
                            </pre>
                            <div className="flex items-center justify-between font-mono text-[9px] text-muted">
                              <span>sha256: {rec.receipt_sha256.slice(0, 24)}...</span>
                              <button
                                type="button"
                                onClick={() => reloadRecord(rec)}
                                className="inline-flex items-center gap-1 rounded-md border border-subtle bg-elevated px-2 py-0.5 text-[10px] font-medium text-primary hover:border-accent/50"
                              >
                                <RotateCcw className="h-2.5 w-2.5" /> Load into Builder
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
