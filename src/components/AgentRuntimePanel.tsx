import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Globe,
  KeyRound,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from "lucide-react";
import {
  api,
  type BuiltinOmegaStatus,
  type RuntimeConfigMasked,
  type RuntimeProbeResult,
} from "../api";
import { isTauriRuntime } from "../lib/sse";

const DESKTOP_ONLY_MSG =
  "Built-in Omega requires the InvariaGate desktop app (Tauri). Open the desktop window instead of a plain browser tab.";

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
  const [omegaMode, setOmegaMode] = useState<"builtin" | "remote">("builtin");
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
    if (
      cfg.omega_base_url &&
      !cfg.omega_base_url.includes("127.0.0.1:4100") &&
      !cfg.omega_base_url.includes("localhost:4100")
    ) {
      setOmegaMode("remote");
    }
  };

  useEffect(() => {
    if (!isTauriRuntime()) {
      setLoading(false);
      return;
    }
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
    if (!isTauriRuntime()) {
      onToast(DESKTOP_ONLY_MSG, "info");
      return;
    }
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
    if (!isTauriRuntime()) {
      onToast(DESKTOP_ONLY_MSG, "info");
      return;
    }
    setTesting(true);
    try {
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

  const handleStopBuiltin = async () => {
    if (!isTauriRuntime()) {
      onToast(DESKTOP_ONLY_MSG, "info");
      return;
    }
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

  const handleStartBuiltin = async (): Promise<boolean> => {
    if (!isTauriRuntime()) {
      onToast(DESKTOP_ONLY_MSG, "info");
      return false;
    }
    setStartingBuiltin(true);
    try {
      const res = await api.runtimeStartBuiltinOmega();
      setProbe(res);
      const [bi, saved] = await Promise.all([
        api.runtimeBuiltinOmegaStatus(),
        api.runtimeGetConfig(),
      ]);
      setBuiltin(bi);
      syncFromConfig(saved);
      const online = res.status === "online";
      onToast(res.message, online ? "success" : "error");
      return online;
    } catch (err) {
      onToast(`Could not start built-in Omega: ${err}`, "error");
      return false;
    } finally {
      setStartingBuiltin(false);
    }
  };

  const handleSelectRuntime = async (next: "invariagate_native" | "omega") => {
    if (next === "omega" && omegaMode === "builtin" && !builtin?.running) {
      const ready = await handleStartBuiltin();
      if (!ready) return;
    }
    setActiveRuntime(next);
    await handleSave(next);
  };

  const statusBadge = () => {
    if (activeRuntime === "invariagate_native") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-verified/30 bg-verified/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-verified">
          <CheckCircle2 className="h-3 w-3" /> Native Active
        </span>
      );
    }
    if (probe?.status === "online") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-verified/30 bg-verified/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-verified">
          <CheckCircle2 className="h-3 w-3" /> Omega Online · {probe.latency_ms ?? 0} ms
        </span>
      );
    }
    if (startingBuiltin) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-info">
          <RefreshCw className="h-3 w-3 animate-spin" /> Starting Omega…
        </span>
      );
    }
    if (probe?.status === "offline") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blocked/30 bg-blocked/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blocked">
          <AlertTriangle className="h-3 w-3" /> Omega Offline
        </span>
      );
    }
    if (builtin?.binary_found && !omegaUrl.trim()) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-info/30 bg-info/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-info">
          <Activity className="h-3 w-3" /> Ready To Start
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-mismatch/30 bg-mismatch/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-mismatch">
        <AlertTriangle className="h-3 w-3" /> Not Configured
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
    <div className="w-full max-w-4xl space-y-4">
      {/* Primary Runtime Switcher */}
      <div className="rounded-2xl border border-subtle bg-panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-primary">
                Agent Execution Runtime
              </h3>
              {statusBadge()}
            </div>
            <p className="mt-1 text-xs text-muted">
              Switch which agent engine runs autonomous Workers and OpenUI Case
              Copilot. The entire UI stays unchanged.
            </p>
          </div>
        </div>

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
                desc: "Runs 100% locally inside InvariaGate. Zero extra server needed.",
                icon: Cpu,
              },
              {
                id: "omega",
                title: "Future AGI Omega",
                desc: "Runs bundled @future-agi/omega locally or connects to a remote VPS.",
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
                disabled={saving || startingBuiltin}
                onClick={() => void handleSelectRuntime(opt.id)}
                className={`relative z-10 flex items-start gap-3 rounded-xl px-4 py-3 text-left transition-colors disabled:opacity-60 ${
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

      {/* Runtime boundary */}
      <div className="flex items-start gap-3 rounded-2xl border border-info/25 bg-info/5 px-4 py-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-info" />
        <div className="text-[11px] leading-relaxed text-primary/90">
          <span className="font-semibold text-info">
            Runtime boundary:
          </span>{" "}
          Native jobs run through InvariaGate&apos;s Rust{" "}
          <code className="rounded bg-elevated px-1 py-0.5 font-mono text-[10px]">
            guard_gateway
          </code>
          . Omega runs as its own sidecar. InvariaGate records the Omega result,
          but does not intercept Omega&apos;s internal tool calls. Each job uses
          the selected runtime; the current app does not run both engines as a
          hybrid verifier for one job.
        </div>
      </div>

      {/* Native Mode — Clean, Minimal Summary (No Omega Form Clutter) */}
      {activeRuntime === "invariagate_native" ? (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-subtle bg-panel p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <Cpu className="h-4 w-4 text-accent" />
              InvariaGate Native (Rust) is running locally
            </div>
            <p className="text-[11px] text-muted">
              Autonomous Workers, durable SQLite checkpoints, MCP stdio /
              Composio tools, and OpenUI Copilot run directly inside Rust. The
              Omega sidecar can remain running alongside Native; jobs route to
              the runtime selected above.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="mr-1 text-[10px] text-muted">
              Omega sidecar: {builtin?.running ? "running" : "stopped"}
              {builtin?.agent_model ? ` · ${builtin.agent_model}` : ""}
            </span>
            {!builtin?.running && builtin?.binary_found && (
              <button
                type="button"
                onClick={() => void handleStartBuiltin()}
                disabled={startingBuiltin || saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-2 text-[11px] font-semibold text-primary transition hover:border-accent/50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${startingBuiltin ? "animate-spin" : ""}`} />
                Start Omega
              </button>
            )}
            {builtin?.running && builtin.pid != null && (
              <button
                type="button"
                onClick={handleStopBuiltin}
                disabled={startingBuiltin || saving}
                className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-2 text-[11px] font-semibold text-muted transition hover:border-blocked/40 hover:text-blocked disabled:opacity-50"
              >
                <Square className="h-3.5 w-3.5" />
                Stop Omega
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSelectRuntime("omega")}
              disabled={startingBuiltin || saving}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3.5 py-2 text-[11px] font-semibold text-primary transition hover:border-accent/50 hover:text-accent disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5 text-accent" />
              Use Omega for jobs
            </button>
          </div>
        </div>
      ) : (
        /* Omega Mode — Built-In First, Remote VPS / PM2 Second */
        <div className="rounded-2xl border border-subtle bg-panel p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Future AGI Omega Connection
              </h4>
              <p className="mt-0.5 text-[11px] text-muted">
                Use the bundled local Omega sidecar or connect a remote VPS /
                PM2 server.
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Omega deployment mode"
              className="inline-flex rounded-xl border border-subtle bg-elevated/70 p-0.5 text-[11px]"
            >
              {(
                [
                  { id: "builtin", label: "Built-In (Local)" },
                  { id: "remote", label: "Remote VPS / PM2" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={omegaMode === m.id}
                  onClick={() => setOmegaMode(m.id)}
                  className={`rounded-lg px-3 py-1 font-semibold transition ${
                    omegaMode === m.id
                      ? "bg-panel text-primary shadow-sm"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {omegaMode === "builtin" ? (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent/5 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-primary">
                    <span>Built-In Omega</span>
                    <code className="rounded bg-panel px-1.5 py-0.5 font-mono text-[10px] text-muted">
                      @future-agi/omega
                    </code>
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
                  <div className="mt-1 text-[11px] text-muted">
                    {builtin?.message ?? "Checking bundled Omega CLI..."}
                  </div>
                  {builtin?.agent_id && (
                    <div className="mt-1 font-mono text-[10px] text-muted">
                      Agent {builtin.agent_id}
                      {builtin.workflow_id ? ` · ${builtin.workflow_id}` : ""}
                      {builtin.agent_model ? ` · model ${builtin.agent_model}` : ""}
                    </div>
                  )}
                  {builtin?.agent_model?.toLowerCase() === "echo" && (
                    <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-2.5 py-2 text-[10px] leading-relaxed text-amber-200">
                      This agent uses Omega&apos;s Echo model. It repeats the
                      request and does not reason or call tools. Configure a
                      real model in the Omega agent before task execution.
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTestConnection}
                    disabled={testing || startingBuiltin}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-panel px-3 py-1.5 text-[11px] font-semibold text-primary transition hover:border-accent/50 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${testing ? "animate-spin" : ""}`}
                    />
                    Ping
                  </button>
                  {!builtin?.running && builtin?.binary_found && (
                    <button
                      type="button"
                      onClick={() => void handleStartBuiltin()}
                      disabled={startingBuiltin || saving}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-semibold text-canvas transition hover:opacity-90 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${startingBuiltin ? "animate-spin" : ""}`} />
                      {startingBuiltin ? "Starting..." : "Start Omega"}
                    </button>
                  )}
                  {builtin?.running && builtin.pid != null && (
                    <button
                      type="button"
                      onClick={handleStopBuiltin}
                      disabled={startingBuiltin}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-1.5 text-[11px] font-semibold text-muted transition hover:border-blocked/40 hover:text-blocked disabled:opacity-50"
                    >
                      <Square className="h-3 w-3" />
                      Stop
                    </button>
                  )}
                </div>
              </div>

              {probe && (
                <div className="rounded-xl border border-subtle bg-canvas/70 px-3.5 py-2.5 font-mono text-[11px] text-muted">
                  <span className="font-semibold text-primary">Status:</span>{" "}
                  {probe.message}
                  {probe.endpoint && (
                    <div className="mt-0.5 truncate text-[10px]">
                      Endpoint: {probe.endpoint}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-primary">
                    <Globe className="h-3 w-3 text-muted" />
                    Omega Server URL
                  </span>
                  <input
                    type="text"
                    value={omegaUrl}
                    onChange={(e) => setOmegaUrl(e.target.value)}
                    placeholder="https://omega.yourdomain.com"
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
                        : "Paste bearer token from serve-token"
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

              {probe && (
                <div className="rounded-xl border border-subtle bg-canvas/70 px-3.5 py-2.5 font-mono text-[11px] text-muted">
                  <span className="font-semibold text-primary">Status:</span>{" "}
                  {probe.message}
                  {probe.endpoint && (
                    <div className="mt-0.5 truncate text-[10px]">
                      Endpoint: {probe.endpoint}
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleTestConnection}
                  disabled={testing || saving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3.5 py-2 text-xs font-semibold text-primary transition hover:border-accent/50 hover:text-accent disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${testing ? "animate-spin" : ""}`}
                  />
                  {testing ? "Testing..." : "Test Connection"}
                </button>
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
          )}

          {/* Fallback Toggle (applies to both Built-In & Remote Omega) */}
          <div className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-subtle bg-elevated/50 px-3.5 py-2.5">
            <div>
              <div className="text-xs font-medium text-primary">
                Explicit Fallback to Native on Error
              </div>
              <div className="text-[11px] text-muted">
                Default OFF so Omega failures fail loudly and honestly. Enable
                to fall back to InvariaGate Native if Omega is unavailable.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={fallbackToNative}
              onClick={() => {
                const next = !fallbackToNative;
                setFallbackToNative(next);
                void api
                  .runtimeSaveConfig({ fallback_to_native: next })
                  .then((saved) => syncFromConfig(saved))
                  .catch((err) =>
                    onToast(`Could not update fallback: ${err}`, "error")
                  );
              }}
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
        </div>
      )}
    </div>
  );
}
