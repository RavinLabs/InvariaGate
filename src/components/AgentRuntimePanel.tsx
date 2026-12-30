import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  CheckCircle2,
  Cpu,
  KeyRound,
  Play,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import {
  api,
  type BuiltinOmegaStatus,
  type RuntimeConfigMasked,
  type RuntimeProbeResult,
} from "../api";

interface Props {
  onToast: (message: string, type?: "success" | "error" | "info") => void;
}

export function AgentRuntimePanel({ onToast }: Props) {
  const [config, setConfig] = useState<RuntimeConfigMasked | null>(null);
  const [probe, setProbe] = useState<RuntimeProbeResult | null>(null);
  const [builtin, setBuiltin] = useState<BuiltinOmegaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [startingBuiltin, setStartingBuiltin] = useState(false);

  const [activeRuntime, setActiveRuntime] = useState<"invariagate_native" | "omega">("invariagate_native");
  const [omegaUrl, setOmegaUrl] = useState("");
  const [omegaApiKey, setOmegaApiKey] = useState("");
  const [omegaAgentId, setOmegaAgentId] = useState("invariagate-worker");
  const [omegaChatPath, setOmegaChatPath] = useState("/studio/v1/runs");
  const [omegaHealthPath, setOmegaHealthPath] = useState("/health");
  const [omegaTimeout, setOmegaTimeout] = useState(60);
  const [fallbackToNative, setFallbackToNative] = useState(false);

  const syncFromConfig = (cfg: RuntimeConfigMasked) => {
    setConfig(cfg);
    setActiveRuntime(cfg.active_runtime === "omega" ? "omega" : "invariagate_native");
    setOmegaUrl(cfg.omega_base_url || "");
    setOmegaAgentId(cfg.omega_agent_id || "invariagate-worker");
    setOmegaChatPath(cfg.omega_chat_path || "/studio/v1/runs");
    setOmegaHealthPath(cfg.omega_health_path || "/health");
    setOmegaTimeout(cfg.omega_timeout_secs || 60);
    setFallbackToNative(Boolean(cfg.fallback_to_native));
  };

  useEffect(() => {
    let alive = true;
    Promise.all([
      api.runtimeGetConfig(),
      api.runtimeGetStatus(),
      api.runtimeBuiltinOmegaStatus(),
    ])
      .then(([cfg, st, bi]) => {
        if (!alive) return;
        syncFromConfig(cfg);
        setProbe(st);
        setBuiltin(bi);
      })
      .catch((err) => {
        if (alive) onToast(`Failed to load runtime config: ${err}`, "error");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSave = async (overrideRuntime?: "invariagate_native" | "omega") => {
    setSaving(true);
    try {
      const nextRuntime = overrideRuntime ?? activeRuntime;
      const saved = await api.runtimeSaveConfig({
        active_runtime: nextRuntime,
        omega_base_url: omegaUrl.trim(),
        omega_api_key: omegaApiKey.trim() || undefined,
        omega_agent_id: omegaAgentId.trim() || "invariagate-worker",
        omega_chat_path: omegaChatPath.trim() || "/studio/v1/runs",
        omega_health_path: omegaHealthPath.trim() || "/health",
        omega_timeout_secs: Math.max(5, Math.min(300, Number(omegaTimeout) || 60)),
        fallback_to_native: fallbackToNative,
      });
      syncFromConfig(saved);
      setOmegaApiKey("");
      const st = await api.runtimeGetStatus();
      setProbe(st);
      onToast(
        nextRuntime === "omega"
          ? "Switched agent runtime to Future AGI Omega."
          : "Switched agent runtime to InvariaGate Native (Rust).",
        "success"
      );
    } catch (err) {
      onToast(`Could not save runtime config: ${err}`, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    try {
      const saved = await api.runtimeSaveConfig({ clear_omega_api_key: true });
      syncFromConfig(saved);
      setOmegaApiKey("");
      onToast("Cleared stored OMEGA_API_KEY.", "info");
    } catch (err) {
      onToast(`Could not clear key: ${err}`, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    try {
      // Save URL/paths first so probe tests what is currently typed in the form
      const saved = await api.runtimeSaveConfig({
        omega_base_url: omegaUrl.trim(),
        omega_api_key: omegaApiKey.trim() || undefined,
        omega_agent_id: omegaAgentId.trim() || "invariagate-worker",
        omega_chat_path: omegaChatPath.trim() || "/studio/v1/runs",
        omega_health_path: omegaHealthPath.trim() || "/health",
        omega_timeout_secs: Math.max(5, Math.min(300, Number(omegaTimeout) || 60)),
        fallback_to_native: fallbackToNative,
      });
      syncFromConfig(saved);
      setOmegaApiKey("");
      const res = await api.runtimeTestOmega();
      setProbe(res);
      onToast(res.message, res.status === "online" ? "success" : "error");
    } catch (err) {
      onToast(`Connection test failed: ${err}`, "error");
    } finally {
      setTesting(false);
    }
  };

  const handleStartBuiltin = async () => {
    setStartingBuiltin(true);
    try {
      const res = await api.runtimeStartBuiltinOmega();
      setProbe(res);
      const [cfg, bi] = await Promise.all([
        api.runtimeGetConfig(),
        api.runtimeBuiltinOmegaStatus(),
      ]);
      syncFromConfig(cfg);
      setBuiltin(bi);
      onToast(res.message, res.status === "online" ? "success" : "info");
    } catch (err) {
      onToast(`Could not start built-in Omega: ${err}`, "error");
    } finally {
      setStartingBuiltin(false);
    }
  };

  const handleStopBuiltin = async () => {
    setStartingBuiltin(true);
    try {
      const bi = await api.runtimeStopBuiltinOmega();
      setBuiltin(bi);
      const st = await api.runtimeGetStatus();
      setProbe(st);
      onToast("Stopped built-in Omega server.", "info");
    } catch (err) {
      onToast(`Could not stop built-in Omega: ${err}`, "error");
    } finally {
      setStartingBuiltin(false);
    }
  };

  const statusBadge = () => {
    if (!probe || activeRuntime === "invariagate_native") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-verified/30 bg-verified/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-verified">
          <CheckCircle2 className="h-3 w-3" /> Native Active
        </span>
      );
    }
    if (probe.status === "online") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-verified/30 bg-verified/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-verified">
          <CheckCircle2 className="h-3 w-3" /> Omega Online · {probe.latency_ms ?? 0} ms
        </span>
      );
    }
    if (probe.status === "offline") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blocked/30 bg-blocked/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blocked">
          <AlertTriangle className="h-3 w-3" /> Omega Offline
        </span>
      );
    }
    if (probe.status === "not_configured") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-mismatch/30 bg-mismatch/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-mismatch">
          <AlertTriangle className="h-3 w-3" /> Not Configured
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-info">
        <Activity className="h-3 w-3" /> Configured
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-subtle bg-panel p-6 text-xs text-muted">
        <RefreshCw className="h-4 w-4 animate-spin text-accent" />
        Loading agent runtime configuration...
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      {/* Header + Segmented Switch */}
      <div className="rounded-2xl border border-subtle bg-panel p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-primary">
                Agent Execution Runtime
              </h3>
              {statusBadge()}
            </div>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
              Choose which agent framework powers both autonomous Workers and
              the OpenUI Case Copilot. The frontend UI stays identical.
            </p>
          </div>
        </div>

        {/* Framer Motion Sliding Switcher */}
        <div
          role="tablist"
          aria-label="Agent execution framework"
          className="relative mt-4 grid grid-cols-1 gap-1 rounded-2xl border border-subtle bg-elevated/70 p-1 sm:grid-cols-2"
        >
          {(
            [
              {
                id: "invariagate_native",
                title: "InvariaGate Native (Rust)",
                desc: "Local zero-trust Worker loop, MCP stdio/Composio, direct NVIDIA NIM streaming.",
                icon: Cpu,
              },
              {
                id: "omega",
                title: "Future AGI Omega",
                desc: "Routes Workers & OpenUI Copilot to your live Omega server over HTTP.",
                icon: Sparkles,
              },
            ] as const
          ).map((opt) => {
            const active = activeRuntime === opt.id;
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveRuntime(opt.id);
                  void handleSave(opt.id);
                }}
                className={`relative z-10 flex items-start gap-3 rounded-xl px-4 py-3 text-left transition-colors ${
                  active ? "text-primary" : "text-muted hover:text-primary"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="agentRuntimeSlide"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-xl border border-accent/40 bg-panel shadow-sm"
                  />
                )}
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    active ? "text-accent" : "text-muted"
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-muted">
                    {opt.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Zero-Trust Safety Guarantee */}
      <div className="flex items-start gap-3 rounded-2xl border border-verified/25 bg-verified/5 p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-verified" />
        <div className="text-[11px] leading-relaxed text-primary/90">
          <span className="font-semibold text-verified">
            Zero-Trust Layer Always Active:
          </span>{" "}
          Switching between <strong>InvariaGate Native</strong> and{" "}
          <strong>Future AGI Omega</strong> changes only the agent reasoning
          runtime. InvariaGate&apos;s Rust{" "}
          <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[10px]">
            guard_gateway
          </code>
          , HITL approvals, SHA-256 audit ledger, DB read-back verification, and
          Future AGI tracing remain enforced underneath.
        </div>
      </div>

      {/* Omega Server Configuration */}
      <div className="rounded-2xl border border-subtle bg-panel p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Future AGI Omega Server Connection
            </h4>
            <p className="mt-0.5 text-[11px] text-muted">
              Connects to your live Omega REST endpoint (no mocked responses —
              reports honest offline errors if unreachable).
            </p>
          </div>
          <button
            type="button"
            onClick={handleTestConnection}
            disabled={testing || saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-1.5 text-[11px] font-semibold text-primary transition hover:border-accent/50 hover:text-accent disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`} />
            {testing ? "Testing..." : "Test Connection"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-[11px] font-medium text-primary">
              Omega Server URL
            </span>
            <input
              type="text"
              value={omegaUrl}
              onChange={(e) => setOmegaUrl(e.target.value)}
              placeholder="http://127.0.0.1:4100"
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary placeholder:text-muted/60 focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-1 flex items-center justify-between text-[11px] font-medium text-primary">
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="h-3 w-3 text-muted" />
                OMEGA_API_KEY (optional)
              </span>
              {config?.omega_api_key_configured && (
                <span className="inline-flex items-center gap-2 font-mono text-[10px] text-verified">
                  Stored: {config.omega_api_key_masked}
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="inline-flex items-center gap-0.5 text-blocked hover:underline"
                    title="Clear stored key"
                  >
                    <Trash2 className="h-3 w-3" /> Clear
                  </button>
                </span>
              )}
            </span>
            <input
              type="password"
              value={omegaApiKey}
              onChange={(e) => setOmegaApiKey(e.target.value)}
              placeholder={
                config?.omega_api_key_configured
                  ? "Leave blank to keep existing key"
                  : "Paste bearer token if your Omega server requires auth"
              }
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary placeholder:text-muted/60 focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-primary">
              Agent ID
            </span>
            <input
              type="text"
              value={omegaAgentId}
              onChange={(e) => setOmegaAgentId(e.target.value)}
              placeholder="invariagate-worker"
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-primary">
              Timeout (seconds)
            </span>
            <input
              type="number"
              min={5}
              max={300}
              value={omegaTimeout}
              onChange={(e) => setOmegaTimeout(Number(e.target.value))}
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-primary">
              Run Endpoint Path
            </span>
            <input
              type="text"
              value={omegaChatPath}
              onChange={(e) => setOmegaChatPath(e.target.value)}
              placeholder="/studio/v1/runs"
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-[11px] font-medium text-primary">
              Health Check Path
            </span>
            <input
              type="text"
              value={omegaHealthPath}
              onChange={(e) => setOmegaHealthPath(e.target.value)}
              placeholder="/health"
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        {/* Fallback Toggle */}
        <div className="mt-4 flex items-center justify-between rounded-xl border border-subtle bg-elevated/50 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-medium text-primary">
              Explicit Fallback to Native on Error
            </div>
            <div className="text-[11px] text-muted">
              Default OFF so Omega failures fail loudly and honestly. Enable to
              automatically fall back to InvariaGate Native if Omega is down.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={fallbackToNative}
            onClick={() => setFallbackToNative((v) => !v)}
            className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
              fallbackToNative ? "bg-accent" : "bg-subtle"
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                fallbackToNative ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        {/* Live Probe Result */}
        {probe && (
          <div className="mt-4 rounded-xl border border-subtle bg-canvas/70 px-3.5 py-2.5 font-mono text-[11px] text-muted">
            <span className="font-semibold text-primary">Status:</span>{" "}
            {probe.message}
            {probe.endpoint && (
              <div className="mt-0.5 truncate text-[10px]">
                Endpoint: {probe.endpoint}
              </div>
            )}
          </div>
        )}

        {/* Built-In Bundled Omega Launcher (@future-agi/omega) */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent/5 px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <span>Built-In Omega (`@future-agi/omega`)</span>
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                  builtin?.running
                    ? "bg-verified/15 text-verified"
                    : builtin?.binary_found
                      ? "bg-info/15 text-info"
                      : "bg-mismatch/15 text-mismatch"
                }`}
              >
                {builtin?.running
                  ? `Running · PID ${builtin.pid}`
                  : builtin?.binary_found
                    ? `Ready (${builtin.source === "bundled_npm" ? "bundled npm" : "PATH"})`
                    : "Not Installed"}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] text-muted">
              {builtin?.message ?? "Checking bundled Omega CLI..."}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {builtin?.running ? (
              <button
                type="button"
                onClick={handleStopBuiltin}
                disabled={startingBuiltin}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blocked/40 bg-blocked/10 px-3 py-1.5 text-[11px] font-semibold text-blocked transition hover:bg-blocked/20 disabled:opacity-50"
              >
                <Square className="h-3 w-3" />
                Stop Omega
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartBuiltin}
                disabled={startingBuiltin || !builtin?.binary_found}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-semibold text-canvas transition hover:opacity-90 disabled:opacity-50"
              >
                {startingBuiltin ? (
                  <RefreshCw className="h-3 w-3 animate-spin" />
                ) : (
                  <Play className="h-3 w-3" />
                )}
                {startingBuiltin ? "Starting..." : "Start Built-In Omega"}
              </button>
            )}
          </div>
        </div>

        {/* Real Omega 1.17.1 Quick Start */}
        <div className="mt-3 rounded-xl border border-subtle bg-elevated/40 px-3.5 py-2.5 text-[11px] text-muted">
          <span className="font-semibold text-primary">Start local Omega server:</span>{" "}
          <code className="rounded bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-primary">
            omega serve --project ../omega-agent --port 4100 --token-file ../omega-agent/serve-token --create-token-file
          </code>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-canvas transition hover:opacity-90 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Runtime Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
