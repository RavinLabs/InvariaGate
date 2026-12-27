import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Workflow
} from "lucide-react";
import { api, type CustomRule, type CustomWorkflowRecord } from "../api";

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
  const [records, setRecords] = useState<CustomWorkflowRecord[]>([]);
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

  const applyPreset = (p: (typeof DOMAIN_PRESETS)[number]) => {
    setDomain(p.domain);
    setActionName(p.action_name);
    setTargetEntity(p.target_entity);
    setParamsText(p.params);
    setRules(p.rules);
    setRequireReview(p.requires_human_review);
  };

  const addRule = () => {
    setRules((prev) => [
      ...prev,
      { field: "amount", op: "lte", value: 100, rule_id: `RULE-${prev.length + 1}` }
    ]);
  };

  const updateRule = (idx: number, patch: Partial<CustomRule>) => {
    setRules((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const removeRule = (idx: number) => {
    setRules((prev) => prev.filter((_, i) => i !== idx));
  };

  const runWorkflow = async () => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(paramsText || "{}");
    } catch (err) {
      onToast("error", "Invalid Params JSON", String(err));
      return;
    }
    setRunning(true);
    try {
      const normalizedRules = rules.map((r) => {
        let val = r.value;
        if (typeof val === "string") {
          const trimmed = val.trim();
          if (trimmed === "true") val = true;
          else if (trimmed === "false") val = false;
          else if (trimmed !== "" && !Number.isNaN(Number(trimmed))) val = Number(trimmed);
          else if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
            try {
              val = JSON.parse(trimmed);
            } catch {
              // keep string
            }
          }
        }
        return { ...r, value: val };
      });
      const rec = await api.runCustomWorkflow({
        domain: domain.trim() || "custom",
        action_name: actionName.trim() || "action.run",
        target_entity: targetEntity.trim() || "entity_1",
        params: parsed,
        rules: normalizedRules,
        requires_human_review: requireReview
      });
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

  return (
    <motion.div
      key="workflows-page"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Header + Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-subtle/80 bg-panel/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 dark:border-violet-500/30 dark:bg-violet-500/15">
            <Workflow className="h-4 w-4 text-slate-700 dark:text-violet-300" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-primary">
              Multi-Domain Custom Workflows
            </h2>
            <div className="text-[10px] text-muted">
              Run non-ticket operations (Finance, DevOps, HR, Healthcare, E-Commerce) with deterministic rules stored in <code className="font-mono">workflows.db</code>.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {DOMAIN_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => applyPreset(p)}
              className="rounded-lg border border-subtle bg-elevated/70 px-2.5 py-1 text-[10px] font-medium text-primary hover:border-violet-400/50 hover:text-violet-300"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid min-h-0 gap-4 lg:grid-cols-12">
        {/* Left: Workflow Runner Form */}
        <div className="space-y-3 rounded-2xl border border-subtle/80 bg-panel/70 p-4 lg:col-span-6">
          <div className="grid gap-2 sm:grid-cols-3">
            <div>
              <label className="mb-1 block font-mono text-[10px] text-muted">Domain</label>
              <input
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                className="w-full rounded-lg border border-subtle bg-canvas/70 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] text-muted">Action Name</label>
              <input
                value={actionName}
                onChange={(e) => setActionName(e.target.value)}
                className="w-full rounded-lg border border-subtle bg-canvas/70 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block font-mono text-[10px] text-muted">Target Entity</label>
              <input
                value={targetEntity}
                onChange={(e) => setTargetEntity(e.target.value)}
                className="w-full rounded-lg border border-subtle bg-canvas/70 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-mono text-[10px] text-muted">Params (JSON)</label>
            <textarea
              value={paramsText}
              onChange={(e) => setParamsText(e.target.value)}
              rows={4}
              className="w-full rounded-xl border border-subtle bg-canvas/70 p-2.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
          </div>

          {/* Rules Builder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                Deterministic Rules ({rules.length})
              </span>
              <button
                type="button"
                onClick={addRule}
                className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2 py-0.5 text-[10px] text-primary hover:border-accent/50"
              >
                <Plus className="h-3 w-3" /> Add Rule
              </button>
            </div>
            {rules.map((r, i) => (
              <div key={i} className="grid grid-cols-12 items-center gap-1.5">
                <input
                  value={r.field}
                  onChange={(e) => updateRule(i, { field: e.target.value })}
                  placeholder="field"
                  className="col-span-3 rounded-lg border border-subtle bg-canvas/70 px-2 py-1 font-mono text-[10px] text-primary"
                />
                <select
                  value={r.op}
                  onChange={(e) => updateRule(i, { op: e.target.value })}
                  className="col-span-2 rounded-lg border border-subtle bg-canvas/70 px-1.5 py-1 font-mono text-[10px] text-primary"
                >
                  <option value="lte">lte</option>
                  <option value="gte">gte</option>
                  <option value="eq">eq</option>
                  <option value="neq">neq</option>
                  <option value="not_in">not_in</option>
                </select>
                <input
                  value={typeof r.value === "string" ? r.value : JSON.stringify(r.value)}
                  onChange={(e) => updateRule(i, { value: e.target.value })}
                  placeholder="value"
                  className="col-span-3 rounded-lg border border-subtle bg-canvas/70 px-2 py-1 font-mono text-[10px] text-primary"
                />
                <input
                  value={r.rule_id || ""}
                  onChange={(e) => updateRule(i, { rule_id: e.target.value })}
                  placeholder="rule_id"
                  className="col-span-3 rounded-lg border border-subtle bg-canvas/70 px-2 py-1 font-mono text-[10px] text-muted"
                />
                <button
                  type="button"
                  onClick={() => removeRule(i)}
                  className="col-span-1 flex justify-center text-muted hover:text-blocked"
                  aria-label="Remove rule"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted">
              <input
                type="checkbox"
                checked={requireReview}
                onChange={(e) => setRequireReview(e.target.checked)}
                className="rounded border-subtle"
              />
              Force Human Review (hold even if rules pass)
            </label>
            <button
              type="button"
              disabled={running}
              onClick={() => void runWorkflow()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Executing..." : "Run Workflow"}
            </button>
          </div>
        </div>

        {/* Right: Execution History (workflows.db) */}
        <div className="flex min-h-0 flex-col rounded-2xl border border-subtle/80 bg-panel/70 p-4 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-primary">
              Execution History ({records.length})
            </span>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2 py-1 text-[10px] text-muted hover:text-primary"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>

          {records.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-subtle py-10 text-center text-muted">
              <Workflow className="mb-2 h-6 w-6 opacity-40" />
              <div className="text-xs font-medium">No custom workflows run yet</div>
              <div className="mt-1 text-[10px]">Pick a domain preset on the left and click Run Workflow.</div>
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {records.map((rec) => {
                const ok = rec.verdict === "VERIFIED";
                return (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-subtle/70 bg-canvas/50 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        {ok ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-verified" />
                        ) : (
                          <ShieldAlert className="h-3.5 w-3.5 text-blocked" />
                        )}
                        <span className="font-mono text-[10px] font-bold uppercase text-slate-700 dark:text-violet-300">
                          {rec.domain}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-primary">
                          {rec.action_name}
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
                          ok ? "bg-verified/15 text-verified" : "bg-blocked/15 text-blocked"
                        }`}
                      >
                        {rec.verdict}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-muted">{rec.reason}</div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] text-muted">
                      <span>target: {rec.target_entity}</span>
                      <span>#{rec.receipt_sha256.slice(0, 12)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
