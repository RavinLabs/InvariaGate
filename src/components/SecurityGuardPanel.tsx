import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileJson,
  FileText,
  Lock,
  Play,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Zap
} from "lucide-react";
import {
  api,
  type ComplianceReport,
  type GuardEvaluateResult,
  type GuardStatusSnapshot,
  type SecurityRegressionReport
} from "../api";

interface Props {
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function SecurityGuardPanel({ onToast }: Props) {
  const [status, setStatus] = useState<GuardStatusSnapshot | null>(null);
  const [reason, setReason] = useState("");
  const [frozenToolsText, setFrozenToolsText] = useState("");
  const [savingKs, setSavingKs] = useState(false);

  const [testTool, setTestTool] = useState("credit_issue");
  const [testTenant, setTestTenant] = useState("cloudgrid");
  const [testPayload, setTestPayload] = useState(
    "Issue $25 credit for duplicate invoice INV-1002"
  );
  const [testUrl, setTestUrl] = useState("");
  const [requireEvidence, setRequireEvidence] = useState(false);
  const [evalResult, setEvalResult] = useState<GuardEvaluateResult | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  const [regression, setRegression] = useState<SecurityRegressionReport | null>(null);
  const [runningSuite, setRunningSuite] = useState(false);

  const [compliance, setCompliance] = useState<ComplianceReport | null>(null);
  const [loadingCompliance, setLoadingCompliance] = useState(false);

  const loadStatus = async () => {
    try {
      const snap = await api.getGuardStatus();
      setStatus(snap);
      setReason(snap.kill_switch.reason || "");
      setFrozenToolsText((snap.kill_switch.frozen_tools || []).join(", "));
    } catch (e) {
      onToast("error", "Failed to load guard status", String(e));
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  const toggleKillSwitch = async (nextEnabled: boolean) => {
    setSavingKs(true);
    try {
      const frozenTools = frozenToolsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateKillSwitch({
        global_enabled: nextEnabled,
        reason: reason.trim() || (nextEnabled ? "Operator emergency stop" : ""),
        updated_by: "desktop-operator",
        frozen_tools: frozenTools
      });
      await loadStatus();
      onToast(
        nextEnabled ? "error" : "success",
        nextEnabled ? "Emergency kill switch ENGAGED" : "Kill switch released"
      );
    } catch (e) {
      onToast("error", "Kill switch update failed", String(e));
    } finally {
      setSavingKs(false);
    }
  };

  const saveFrozenTools = async () => {
    if (!status) return;
    setSavingKs(true);
    try {
      const frozenTools = frozenToolsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateKillSwitch({
        global_enabled: status.kill_switch.global_enabled,
        reason: reason.trim(),
        updated_by: "desktop-operator",
        frozen_tools: frozenTools
      });
      await loadStatus();
      onToast("success", "Frozen tools list saved");
    } catch (e) {
      onToast("error", "Failed to save frozen tools", String(e));
    } finally {
      setSavingKs(false);
    }
  };

  const runEval = async () => {
    setEvaluating(true);
    try {
      const res = await api.evaluateGuardAction({
        tool_name: testTool,
        tenant_id: testTenant,
        payload_text: testPayload,
        target_url: testUrl.trim() || null,
        mutates_state: true,
        require_evidence: requireEvidence,
        bypass_rate_limit: false
      });
      setEvalResult(res);
      await loadStatus();
    } catch (e) {
      onToast("error", "Guard evaluation failed", String(e));
    } finally {
      setEvaluating(false);
    }
  };

  const runSuite = async () => {
    setRunningSuite(true);
    try {
      const rep = await api.runSecurityRegression();
      setRegression(rep);
      onToast(
        rep.all_passed ? "success" : "error",
        `Security suite: ${rep.passed}/${rep.total_probes} passed (${rep.pass_rate_pct.toFixed(0)}%)`
      );
    } catch (e) {
      onToast("error", "Regression suite failed", String(e));
    } finally {
      setRunningSuite(false);
    }
  };

  const buildCompliance = async () => {
    setLoadingCompliance(true);
    try {
      const rep = await api.generateComplianceReport();
      setCompliance(rep);
      onToast(
        rep.chain_valid ? "success" : "error",
        rep.chain_valid
          ? `Ledger chain verified (${rep.total_ledger_receipts} receipts)`
          : "Ledger chain integrity warning!"
      );
    } catch (e) {
      onToast("error", "Compliance report failed", String(e));
    } finally {
      setLoadingCompliance(false);
    }
  };

  const ksOn = Boolean(status?.kill_switch.global_enabled);

  return (
    <div className="space-y-4">
      {/* 1. Emergency Kill Switch */}
      <div
        className={`rounded-2xl border p-4 transition ${
          ksOn
            ? "border-blocked/60 bg-blocked/10"
            : "border-subtle/80 bg-panel/60"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {ksOn ? (
              <ShieldAlert className="h-5 w-5 text-blocked" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-verified" />
            )}
            <div>
              <div className="text-xs font-semibold text-primary">
                Emergency Kill Switch (Fail-Closed)
              </div>
              <div className="text-[11px] text-muted">
                Immediately halts all agent tool executions across the gateway and API.
              </div>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={ksOn}
            disabled={savingKs}
            onClick={() => toggleKillSwitch(!ksOn)}
            className={`relative inline-flex h-7 w-14 shrink-0 items-center rounded-full border transition ${
              ksOn
                ? "border-blocked bg-blocked/30"
                : "border-subtle bg-canvas/80"
            }`}
          >
            <motion.span
              layout
              transition={{ type: "spring", stiffness: 500, damping: 32 }}
              className={`inline-block h-5 w-5 rounded-full shadow ${
                ksOn ? "translate-x-7 bg-blocked" : "translate-x-1 bg-muted"
              }`}
            />
          </button>
        </div>

        <div className="mt-3 grid gap-2 md:grid-cols-[1fr_1fr_auto]">
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Incident / freeze reason (optional)"
            className="rounded-lg border border-subtle/80 bg-canvas/60 px-2.5 py-1.5 text-[11px] text-primary placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <input
            value={frozenToolsText}
            onChange={(e) => setFrozenToolsText(e.target.value)}
            placeholder="Frozen tools (comma-sep, e.g. credit_issue)"
            className="rounded-lg border border-subtle/80 bg-canvas/60 px-2.5 py-1.5 font-mono text-[11px] text-primary placeholder:text-muted focus:border-accent focus:outline-none"
          />
          <button
            onClick={saveFrozenTools}
            disabled={savingKs}
            className="rounded-lg border border-subtle bg-elevated px-3 py-1.5 text-[11px] font-medium text-primary hover:border-accent/50"
          >
            Save Tools
          </button>
        </div>

        {status && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["Evaluated", status.counters.total_evaluations, "text-primary"],
              ["Allowed", status.counters.allowed_count, "text-verified"],
              ["Injection", status.counters.injection_blocks, "text-blocked"],
              ["SSRF", status.counters.ssrf_blocks, "text-blocked"],
              ["Secrets", status.counters.secret_blocks, "text-amber-400"]
            ].map(([label, val, cls]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-subtle/60 bg-canvas/40 px-2.5 py-1.5"
              >
                <div className="text-[10px] text-muted">{label}</div>
                <div className={`font-mono text-sm font-semibold ${cls}`}>{val}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Live Gateway Tester */}
      <div className="rounded-2xl border border-subtle/80 bg-panel/60 p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-accent" />
            <span className="text-xs font-semibold text-primary">
              Pre-Execution Action Gateway Tester
            </span>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted">
            <input
              type="checkbox"
              checked={requireEvidence}
              onChange={(e) => setRequireEvidence(e.target.checked)}
              className="rounded border-subtle"
            />
            Require Evidence Proof
          </label>
        </div>

        <div className="grid gap-2 md:grid-cols-2">
          <input
            value={testTool}
            onChange={(e) => setTestTool(e.target.value)}
            placeholder="Tool name (e.g. credit_issue)"
            className="rounded-lg border border-subtle/80 bg-canvas/60 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            value={testTenant}
            onChange={(e) => setTestTenant(e.target.value)}
            placeholder="Tenant ID (e.g. cloudgrid)"
            className="rounded-lg border border-subtle/80 bg-canvas/60 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
        </div>
        <textarea
          value={testPayload}
          onChange={(e) => setTestPayload(e.target.value)}
          rows={2}
          placeholder="Paste payload text (test injection, sk- keys, SQLi, etc.)"
          className="mt-2 w-full rounded-lg border border-subtle/80 bg-canvas/60 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <input
            value={testUrl}
            onChange={(e) => setTestUrl(e.target.value)}
            placeholder="Optional egress URL (test http://169.254.169.254/... or file://)"
            className="min-w-[200px] flex-1 rounded-lg border border-subtle/80 bg-canvas/60 px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <button
            onClick={runEval}
            disabled={evaluating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90"
          >
            <Zap className="h-3.5 w-3.5" />
            {evaluating ? "Checking..." : "Evaluate Guard"}
          </button>
        </div>

        {evalResult && (
          <div className="mt-3 rounded-xl border border-subtle/70 bg-canvas/50 p-3 font-mono text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  evalResult.decision === "ALLOW"
                    ? "bg-verified/20 text-verified"
                    : evalResult.decision === "ESCALATE"
                      ? "bg-amber-500/20 text-amber-400"
                      : "bg-blocked/20 text-blocked"
                }`}
              >
                {evalResult.decision}
              </span>
              <span className="text-[10px] text-muted">
                {evalResult.latency_us} us · rate left: {evalResult.rate_limit_remaining}
              </span>
            </div>
            {evalResult.findings.length > 0 && (
              <ul className="mt-2 space-y-1">
                {evalResult.findings.map((f, i) => (
                  <li key={`${f.code}-${i}`} className="flex items-start gap-1.5 text-[10px] text-blocked">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>
                      <strong>{f.code}</strong>: {f.detail}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {evalResult.permit && (
              <div className="mt-2 space-y-0.5 truncate text-[10px] text-verified">
                <div>
                  Permit {evalResult.permit.permit_id} · hmac:{" "}
                  {evalResult.permit.signature_hmac_sha256.slice(0, 20)}...
                </div>
                <div className="text-sky-400">
                  ed25519 pk: {evalResult.permit.ed25519_public_key_hex.slice(0, 20)}... · sig:{" "}
                  {evalResult.permit.ed25519_signature_hex.slice(0, 20)}...
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Offline Security Regression Suite */}
      <div className="rounded-2xl border border-subtle/80 bg-panel/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-400" />
            <div>
              <div className="text-xs font-semibold text-primary">
                Offline Red-Team Regression Suite
              </div>
              <div className="text-[11px] text-muted">
                15 deterministic probes (zero LLM keys) covering kill switch, injection, SSRF, secrets, evidence gate, and terminal guard.
              </div>
            </div>
          </div>
          <button
            onClick={runSuite}
            disabled={runningSuite}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            {runningSuite ? "Running..." : "Run Suite"}
          </button>
        </div>

        {regression && (
          <div className="mt-3 space-y-2">
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span className={regression.all_passed ? "font-semibold text-verified" : "font-semibold text-blocked"}>
                {regression.passed}/{regression.total_probes} passed ({regression.pass_rate_pct.toFixed(0)}%)
              </span>
              <span className="font-mono text-muted">
                avg {regression.avg_latency_us.toFixed(0)} us · p95 {regression.p95_latency_us} us
              </span>
            </div>
            <div className="grid max-h-48 grid-cols-1 gap-1.5 overflow-y-auto pr-1 md:grid-cols-2">
              {regression.results.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-subtle/60 bg-canvas/40 px-2.5 py-1.5 text-[10px]"
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {r.passed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" />
                    ) : (
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-blocked" />
                    )}
                    <span className="truncate text-primary">
                      <span className="font-mono text-muted">{r.id}</span> {r.name}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-muted">{r.latency_us}us</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Compliance & Audit Chain Export */}
      <div className="rounded-2xl border border-subtle/80 bg-panel/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-sky-400" />
            <div>
              <div className="text-xs font-semibold text-primary">
                Audit Chain & Compliance Export
              </div>
              <div className="text-[11px] text-muted">
                Verify SHA-256 hash-chain integrity and export machine-readable governance artifacts.
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={buildCompliance}
              disabled={loadingCompliance}
              className="rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-60"
            >
              {loadingCompliance ? "Verifying..." : "Verify & Build Report"}
            </button>
            {compliance && (
              <>
                <button
                  onClick={() =>
                    downloadFile(
                      `${compliance.report_id}.json`,
                      JSON.stringify(compliance, null, 2),
                      "application/json"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2.5 py-1.5 text-[11px] text-primary hover:border-accent/50"
                >
                  <FileJson className="h-3.5 w-3.5 text-amber-400" /> JSON
                </button>
                <button
                  onClick={() =>
                    downloadFile(
                      `${compliance.report_id}.md`,
                      compliance.markdown,
                      "text/markdown"
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2.5 py-1.5 text-[11px] text-primary hover:border-accent/50"
                >
                  <FileText className="h-3.5 w-3.5 text-sky-400" /> MD
                </button>
              </>
            )}
          </div>
        </div>
        {compliance && (
          <div className="mt-2.5 flex flex-wrap items-center gap-3 rounded-lg border border-subtle/60 bg-canvas/40 px-3 py-2 font-mono text-[10px]">
            <span className={compliance.chain_valid ? "text-verified" : "text-blocked"}>
              chain_valid: {String(compliance.chain_valid)}
            </span>
            <span className="text-muted">receipts: {compliance.total_ledger_receipts}</span>
            <span className="text-muted">policy: {compliance.policy_version}</span>
            <span className="text-muted">id: {compliance.report_id}</span>
          </div>
        )}
      </div>
    </div>
  );
}
