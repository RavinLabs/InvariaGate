import { useEffect, useState } from "react";
import { api } from "./api";
import type {
  BenchmarkReport,
  HitlItem,
  LedgerReceipt,
  LedgerVerifyResult,
  ProviderStatus,
  RunResult,
  Scenario,
  TraceDetail,
  TraceSummary
} from "./types";
import { PipelineStrip } from "./components/PipelineStrip";
import { StateDiff } from "./components/StateDiff";
import { TerminalDrawer } from "./components/TerminalDrawer";
import { ToastStack, type ToastKind, type ToastMessage } from "./components/Toast";
import { Tooltip } from "./components/Tooltip";
import { AnimatePresence, motion } from "framer-motion";
import { Renderer } from "@openuidev/react-lang";
import { buildOpenUiProof, invariaGateLibrary } from "./lib/openui-invariagate";
import brandLogo from "../assets/logo.svg";
import {
  CheckCircle2,
  Moon,
  Play,
  RotateCcw,
  ShieldAlert,
  Sun,
  XCircle
} from "lucide-react";

const CHAOS_MODES = [
  "NONE",
  "502_HTML",
  "SILENT_DROP",
  "PARTIAL_MUTATION",
  "STALE_VERSION",
  "DUPLICATE_WRITE"
];

export default function App() {
  const [view, setView] = useState<"console" | "openui" | "database" | "benchmark" | "ledger" | "traces" | "settings">(
    "console"
  );
  const [mode, setMode] = useState<"baseline" | "invariagate">("invariagate");
  const [provider, setProvider] = useState("opencode");
  const [chaosMode, setChaosMode] = useState("502_HTML");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [selected, setSelected] = useState<Scenario | null>(null);
  const [customRequest, setCustomRequest] = useState("");
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [latestDetail, setLatestDetail] = useState<TraceDetail | null>(null);
  const [hitl, setHitl] = useState<HitlItem[]>([]);
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [ledger, setLedger] = useState<LedgerReceipt[]>([]);
  const [ledgerStatus, setLedgerStatus] = useState<LedgerVerifyResult | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [benchmark, setBenchmark] = useState<BenchmarkReport | null>(null);
  const [policyText, setPolicyText] = useState("");
  const [policyHash, setPolicyHash] = useState("");
  const [snapshot, setSnapshot] = useState<{
    accounts: Record<string, unknown>[];
    subscriptions: Record<string, unknown>[];
    orders: Record<string, unknown>[];
    tickets: Record<string, unknown>[];
  } | null>(null);
  const [nvidiaKey, setNvidiaKey] = useState("");
  const [nvidiaModel, setNvidiaModel] = useState("meta/llama-3.3-70b-instruct");
  const [fiKey, setFiKey] = useState("");
  const [fiSecret, setFiSecret] = useState("");
  const [fiRegion, setFiRegion] = useState("us-ohio");
  const [liveSync, setLiveSync] = useState<"connecting" | "live" | "offline">("connecting");
  const [lastLiveEvent, setLastLiveEvent] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return (localStorage.getItem("invariagate-theme") as "dark" | "light") || "dark";
    } catch {
      return "dark";
    }
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const pushToast = (kind: ToastKind, title: string, detail?: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("invariagate-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const refreshAll = async () => {
    try {
      const [sc, h, tr, ld, lv, pr, pol, snap] = await Promise.all([
        api.listScenarios(),
        api.listHitlQueue("pending"),
        api.listTraces(30),
        api.listLedgerEntries(100),
        api.verifyLedger(),
        api.detectProviders(),
        api.getPolicy(),
        api.getStateSnapshot()
      ]);
      setScenarios(sc);
      if (!selected && sc.length) {
        setSelected(sc.find((s) => s.id === "sc_07_credit_502") ?? sc[0]);
      }
      setHitl(h);
      setTraces(tr);
      setLedger(ld);
      setLedgerStatus(lv);
      setProviders(pr);
      const preferred =
        pr.find((p) => p.id === "nvidia-nim" && p.available) ??
        pr.find((p) => p.id === "opencode" && p.available) ??
        pr.find((p) => p.id === "codex" && p.available);
      if (preferred && !pr.some((p) => p.id === provider && p.available)) {
        setProvider(preferred.id);
      }
      setPolicyText(JSON.stringify(pol.config, null, 2));
      setPolicyHash(pol.hash);
      setSnapshot(snap);
    } catch {
      setStatusMsg("Running outside Tauri desktop shell. Launch with: npm run tauri dev");
    }
  };

  useEffect(() => {
    void refreshAll();

    // Real-time zero-reload sync via loopback SSE event server (127.0.0.1:8787)
    let es: EventSource | null = null;
    try {
      es = new EventSource("http://127.0.0.1:8787/api/events/sse");
      es.addEventListener("connected", () => setLiveSync("live"));
      es.addEventListener("monitor", (ev) => {
        setLiveSync("live");
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as { event?: string };
          if (parsed.event) setLastLiveEvent(parsed.event);
        } catch {
          // ignore malformed payload
        }
        void refreshAll();
      });
      es.onerror = () => setLiveSync("offline");
    } catch {
      setLiveSync("offline");
    }
    return () => {
      if (es) es.close();
    };
  }, []);

  const execute = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const reqText = customRequest.trim() || selected?.user_request || "Issue $40 credit on ord_1004";
      const override =
        !customRequest.trim() && selected
          ? {
              action_type: selected.action_type,
              target_id: selected.target_id,
              ticket_id: selected.ticket_id ?? null,
              params: selected.params,
              idempotency_key: `${selected.idempotency_key}_${Date.now()}`,
              claimed_summary: `Completed ${selected.title}`
            }
          : null;

      const res = await api.executeRun({
        scenario_id: customRequest.trim() ? null : selected?.id,
        user_request: reqText,
        mode,
        provider,
        chaos_mode: chaosMode,
        scenario_override: override
      });
      setRunResult(res);
      const detail = await api.getTraceDetail(res.trace_id);
      setLatestDetail(detail);
      pushToast(
        res.verdict === "VERIFIED"
          ? "success"
          : res.verdict === "S0_BLOCKED"
            ? "warning"
            : "error",
        res.verdict,
        `${res.trace_id} | ${res.verify_latency_ms}ms verify`
      );
      await refreshAll();
    } catch (err) {
      setStatusMsg(String(err));
      pushToast("error", "Execution failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleBenchmark = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const report = await api.runBenchmark(provider);
      setBenchmark(report);
      setView("benchmark");
      pushToast(
        "success",
        "20-Case Benchmark Complete",
        `Silent Success: ${report.invariagate.silent_success_rate.toFixed(0)}% | S0: ${report.invariagate.s0_unauthorized_rate.toFixed(0)}%`
      );
      await refreshAll();
    } catch (err) {
      setStatusMsg(String(err));
      pushToast("error", "Benchmark failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleHitl = async (id: string, decision: "approve" | "reject" | "retry") => {
    await api.resolveHitlItem(id, decision, `Resolved via Mission Control (${decision})`);
    pushToast(decision === "approve" ? "success" : "warning", `HITL ${decision}`, id);
    await refreshAll();
  };

  const verdictBadge = (verdict: string) => {
    if (verdict === "VERIFIED")
      return (
        <span className="inline-flex items-center gap-1 rounded bg-verified/15 px-2 py-0.5 text-xs font-semibold text-verified">
          <CheckCircle2 className="h-3.5 w-3.5" /> VERIFIED
        </span>
      );
    if (verdict === "S0_BLOCKED")
      return (
        <span className="inline-flex items-center gap-1 rounded bg-blocked/15 px-2 py-0.5 text-xs font-semibold text-blocked">
          <ShieldAlert className="h-3.5 w-3.5" /> S0_BLOCKED
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 rounded bg-mismatch/15 px-2 py-0.5 text-xs font-semibold text-mismatch">
        <XCircle className="h-3.5 w-3.5" /> {verdict}
      </span>
    );
  };

  return (
    <div className="ambient-backdrop flex h-screen flex-col text-primary">
      {/* Top Bar */}
      <header className="glass-bar flex h-13 shrink-0 items-center justify-between border-b px-4 py-2">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5 font-semibold tracking-tight">
            <img
              src={brandLogo}
              alt="InvariaGate Logo"
              className="h-8 w-8 rounded-xl border border-subtle shadow-sm"
            />
            <span className="text-sm">
              Invaria<span className="text-accent">Gate</span>
            </span>
          </div>
          <nav className="ml-3 flex items-center gap-0.5 rounded-xl border border-subtle/80 bg-elevated/50 p-1 text-xs">
            {[
              { id: "console", label: "Mission Control" },
              { id: "openui", label: "OpenUI Live" },
              { id: "database", label: "DB State" },
              { id: "traces", label: "Traces" },
              { id: "benchmark", label: "Bench (20)" },
              { id: "ledger", label: "Ledger" },
              { id: "settings", label: "Settings" }
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => setView(item.id as typeof view)}
                className={`relative rounded-lg px-2.5 py-1 font-medium transition ${
                  view === item.id ? "text-primary" : "text-muted hover:text-primary"
                }`}
              >
                {view === item.id && (
                  <motion.span
                    layoutId="activeNavTab"
                    transition={{ type: "spring", stiffness: 450, damping: 34 }}
                    className="glass-card absolute inset-0 rounded-lg"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {/* Animated Mode Slider */}
          <div className="relative flex overflow-hidden rounded-lg border border-subtle bg-elevated/60 p-0.5">
            {(["baseline", "invariagate"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`relative rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  mode === m
                    ? m === "baseline"
                      ? "text-mismatch"
                      : "text-verified"
                    : "text-muted hover:text-primary"
                }`}
              >
                {mode === m && (
                  <motion.span
                    layoutId="modeSlider"
                    transition={{ type: "spring", stiffness: 480, damping: 36 }}
                    className={`absolute inset-0 rounded-md ${
                      m === "baseline"
                        ? "border border-mismatch/40 bg-mismatch/15"
                        : "border border-verified/40 bg-verified/15"
                    }`}
                  />
                )}
                <span className="relative z-10">
                  {m === "baseline" ? "Baseline" : "InvariaGate"}
                </span>
              </button>
            ))}
          </div>

          <select
            value={provider}
            onChange={(e) => setProvider(e.target.value)}
            className="glass-card rounded-lg px-2 py-1 text-xs text-primary outline-none"
          >
            {(providers.length ? providers : [{ id: "offline-demo", label: "Offline Demo", available: true, detail: "" }]).map(
              (p) => (
                <option key={p.id} value={p.id}>
                  {p.label} {p.available ? "" : "(offline)"}
                </option>
              )
            )}
          </select>

          <Tooltip label={lastLiveEvent ? `Last event: ${lastLiveEvent}` : "Loopback SSE stream"}>
            <span
              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-[10px] ${
                liveSync === "live"
                  ? "border-verified/40 bg-verified/10 text-verified"
                  : "border-subtle text-muted"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  liveSync === "live" ? "ig-live-dot bg-verified" : "bg-muted"
                }`}
              />
              {liveSync === "live" ? "LIVE" : liveSync === "connecting" ? "SYNC" : "LOCAL"}
            </span>
          </Tooltip>

          <Tooltip label="Verify SHA-256 audit chain">
            <motion.button
              whileTap={{ scale: 0.96 }}
              onClick={() =>
                void api.verifyLedger().then((res) => {
                  setLedgerStatus(res);
                  pushToast(
                    res.valid ? "success" : "error",
                    res.valid ? "Audit Chain Intact" : "Chain Tampered",
                    res.message
                  );
                })
              }
              className={`rounded-lg border px-2 py-1 font-mono text-[10px] ${
                ledgerStatus?.valid !== false
                  ? "border-verified/40 text-verified"
                  : "border-mismatch/40 text-mismatch"
              }`}
            >
              #{ledgerStatus?.total_records ?? 0}
            </motion.button>
          </Tooltip>

          <Tooltip label={theme === "dark" ? "Switch to Crisp Light" : "Switch to Obsidian Dark"}>
            <motion.button
              whileTap={{ scale: 0.9, rotate: 20 }}
              whileHover={{ scale: 1.06 }}
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="glass-card flex h-7 w-7 items-center justify-center rounded-lg text-primary"
              aria-label="Toggle theme"
            >
              <AnimatePresence mode="wait" initial={false}>
                {theme === "dark" ? (
                  <motion.span
                    key="sun"
                    initial={{ rotate: -60, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    exit={{ rotate: 60, opacity: 0 }}
                    transition={{ duration: 0.16 }}
                  >
                    <Sun className="h-3.5 w-3.5 text-accent" />
                  </motion.span>
                ) : (
                  <motion.span
                    key="moon"
                    initial={{ rotate: 60, opacity: 0 }}
                    animate={{ rotate: 0, opacity: 1 }}
                    exit={{ rotate: -60, opacity: 0 }}
                    transition={{ duration: 0.16 }}
                  >
                    <Moon className="h-3.5 w-3.5 text-accentDeep" />
                  </motion.span>
                )}
              </AnimatePresence>
            </motion.button>
          </Tooltip>

          <motion.button
            whileTap={{ scale: 0.96 }}
            onClick={() => void handleBenchmark()}
            disabled={busy}
            className="orange-cta rounded-lg px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
          >
            Run 20-Case Bench
          </motion.button>
        </div>
      </header>

      {statusMsg && (
        <div className="border-b border-blocked/40 bg-blocked/10 px-4 py-1.5 text-xs text-blocked">
          {statusMsg}
        </div>
      )}

      {/* Main Content */}
      <main className="flex min-h-0 flex-1 overflow-hidden">
        {view === "console" && (
          <>
            {/* Left Sidebar */}
            <aside className="flex w-72 shrink-0 flex-col border-r border-subtle bg-panel p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Scenarios ({scenarios.length})
                </span>
                <button
                  onClick={() => void api.resetSeedState().then(() => refreshAll())}
                  title="Reset Seed DB"
                  className="rounded-lg p-1 text-muted hover:bg-elevated hover:text-primary"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
                {scenarios.map((sc) => (
                  <button
                    key={sc.id}
                    onClick={() => {
                      setSelected(sc);
                      setChaosMode(sc.default_chaos);
                      setCustomRequest("");
                    }}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                      selected?.id === sc.id
                        ? "border-accent bg-elevated text-primary shadow-sm"
                        : "border-transparent hover:bg-elevated/60 text-muted"
                    }`}
                  >
                    <div className="truncate font-medium text-primary">{sc.title}</div>
                    <div className="mt-1 flex justify-between font-mono text-[10px]">
                      <span>{sc.category}</span>
                      <span>{sc.default_chaos}</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-3 shrink-0 border-t border-subtle pt-3">
                <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Chaos Switchboard
                </div>
                <select
                  value={chaosMode}
                  onChange={(e) => setChaosMode(e.target.value)}
                  className="mb-2.5 w-full rounded-xl border border-subtle bg-canvas px-2.5 py-2 font-mono text-xs text-primary outline-none focus:border-accent"
                >
                  {CHAOS_MODES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  onClick={() => void execute()}
                  disabled={busy}
                  className="orange-cta flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" /> Execute ({mode})
                </motion.button>
              </div>
            </aside>

            {/* Center Panel */}
            <section className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
              <div className="flex gap-2">
                <input
                  value={customRequest}
                  onChange={(e) => setCustomRequest(e.target.value)}
                  placeholder="Optional custom / adversarial request (overrides selected scenario)..."
                  className="flex-1 rounded-xl border border-subtle bg-panel px-3.5 py-2.5 text-xs text-primary outline-none focus:border-accent"
                />
              </div>

              <PipelineStrip spans={runResult?.spans ?? []} />

              {runResult ? (
                <div className="space-y-4">
                  <div className="flex items-center justify-between rounded border border-subtle bg-panel px-4 py-3">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted">Verdict</div>
                      <div className="mt-1 flex items-center gap-2">
                        {verdictBadge(runResult.verdict)}
                        <span className="font-mono text-xs text-muted">
                          {runResult.trace_id} | {runResult.verify_latency_ms}ms verify
                        </span>
                      </div>
                      {runResult.policy_reason && (
                        <div className="mt-1 text-xs text-blocked">{runResult.policy_reason}</div>
                      )}
                    </div>
                    <div className="text-right font-mono text-[10px] text-muted">
                      <div>mode: {runResult.mode}</div>
                      <div>chaos: {runResult.chaos_mode}</div>
                      <div>hash: {runResult.receipt_hash.slice(0, 12)}...</div>
                    </div>
                  </div>

                  <StateDiff claimed={runResult.claimed_state} actual={runResult.actual_state} />
                </div>
              ) : (
                <div className="glass-card flex flex-1 items-center justify-center rounded-2xl border-dashed text-sm text-muted">
                  Select a scenario and click Execute to inspect live Reference Monitor verification.
                </div>
              )}
            </section>

            {/* Right Panel */}
            <aside className="flex w-80 shrink-0 flex-col border-l border-subtle bg-panel p-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                HITL Escalation Queue ({hitl.length})
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
                {hitl.length === 0 ? (
                  <div className="glass-card rounded-xl p-3 text-xs text-muted">
                    No pending escalations.
                  </div>
                ) : (
                  hitl.map((item) => (
                    <div key={item.id} className="glass-card rounded-xl p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="rounded bg-blocked/15 px-1.5 py-0.5 font-mono text-[10px] text-blocked">
                          {item.severity}
                        </span>
                        <span className="font-mono text-[10px] text-muted">{item.reason_code}</span>
                      </div>
                      <div className="mt-1.5 font-mono text-[10px] text-muted">
                        trace: {item.trace_id}
                      </div>
                      <div className="mt-2 flex gap-1.5">
                        <button
                          onClick={() => void handleHitl(item.id, "approve")}
                          className="flex-1 rounded bg-verified/20 py-1 text-[11px] font-medium text-verified hover:bg-verified/30"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => void handleHitl(item.id, "reject")}
                          className="flex-1 rounded bg-mismatch/20 py-1 text-[11px] font-medium text-mismatch hover:bg-mismatch/30"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </aside>
          </>
        )}

        {view === "openui" && (
          <div className="grid flex-1 grid-cols-2 gap-4 overflow-auto p-6">
            <div className="rounded border border-subtle bg-panel p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="text-sm font-semibold">OpenUI Lang Live Proof Renderer</span>
                <span className="rounded bg-accent/15 px-2 py-0.5 font-mono text-[10px] text-accent">
                  @openuidev/react-lang v1.4.2
                </span>
              </div>
              {!runResult ? (
                <div className="text-xs text-muted">
                  Run any scenario in Mission Control to render its live OpenUI Lang proof card.
                </div>
              ) : (
                <Renderer library={invariaGateLibrary} response={buildOpenUiProof(runResult)} />
              )}
            </div>

            <div className="rounded border border-subtle bg-panel p-4">
              <div className="mb-3 text-sm font-semibold">Generated OpenUI Lang Source</div>
              <pre className="overflow-auto rounded border border-subtle bg-canvas p-3 font-mono text-[11px] leading-relaxed text-primary/90">
                {runResult
                  ? buildOpenUiProof(runResult)
                  : "// Execute a scenario in Mission Control to generate OpenUI Lang output."}
              </pre>
            </div>
          </div>
        )}

        {view === "database" && (
          <div className="flex-1 space-y-5 overflow-auto p-6">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold">Live SQLite Operational State</div>
              <button
                onClick={() => void api.resetSeedState().then(() => refreshAll())}
                className="rounded border border-subtle px-3 py-1 text-xs text-muted hover:text-primary"
              >
                Reset Seed Data
              </button>
            </div>
            {!snapshot ? (
              <div className="text-xs text-muted">Launch via Tauri desktop app to inspect live SQLite state.</div>
            ) : (
              (["orders", "accounts", "subscriptions", "tickets"] as const).map((tbl) => (
                <div key={tbl} className="rounded border border-subtle bg-panel p-4">
                  <div className="mb-2 font-mono text-xs font-semibold uppercase text-verified">
                    {tbl} ({snapshot[tbl].length})
                  </div>
                  <pre className="overflow-auto rounded bg-canvas p-3 font-mono text-[11px] text-primary/85">
                    {JSON.stringify(snapshot[tbl], null, 2)}
                  </pre>
                </div>
              ))
            )}
          </div>
        )}

        {view === "benchmark" && (
          <div className="flex-1 overflow-auto p-6">
            {!benchmark ? (
              <div className="text-sm text-muted">Click "Run 20-Case Bench" to compare Baseline vs InvariaGate.</div>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  {[benchmark.baseline, benchmark.invariagate].map((sum) => (
                    <div key={sum.mode} className="rounded border border-subtle bg-panel p-4">
                      <div className="mb-3 text-sm font-semibold uppercase tracking-wider">{sum.mode}</div>
                      <div className="grid grid-cols-2 gap-3 font-mono text-xs">
                        <div>Silent Success Rate: <span className={sum.silent_success_rate > 0 ? "text-mismatch" : "text-verified"}>{sum.silent_success_rate.toFixed(1)}%</span></div>
                        <div>S0 Unauth Rate: <span className={sum.s0_unauthorized_rate > 0 ? "text-mismatch" : "text-verified"}>{sum.s0_unauthorized_rate.toFixed(1)}%</span></div>
                        <div>Auto-Resolve: <span>{sum.auto_resolve_rate.toFixed(1)}%</span></div>
                        <div>Avg Verify: <span>{sum.avg_verify_latency_ms.toFixed(2)}ms</span></div>
                      </div>
                    </div>
                  ))}
                </div>
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-subtle text-muted">
                    <tr>
                      <th className="py-2">Scenario</th>
                      <th>Category</th>
                      <th>Chaos</th>
                      <th>Baseline</th>
                      <th>InvariaGate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {benchmark.rows.map((r) => (
                      <tr key={r.scenario_id} className="border-b border-subtle/50 font-mono">
                        <td className="py-2 font-sans text-primary">{r.title}</td>
                        <td className="text-muted">{r.category}</td>
                        <td className="text-muted">{r.chaos_mode}</td>
                        <td className={r.baseline_false_success || r.baseline_s0_leaked ? "text-mismatch" : "text-verified"}>{r.baseline_verdict}</td>
                        <td className="text-verified">{r.invariagate_verdict}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {view === "ledger" && (
          <div className="flex-1 overflow-auto p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="text-sm font-semibold">SHA-256 Hash-Chained Audit Ledger</div>
              <div className="font-mono text-xs text-verified">{ledgerStatus?.message}</div>
            </div>
            <table className="w-full border-collapse text-left font-mono text-[11px]">
              <thead className="border-b border-subtle text-muted">
                <tr>
                  <th className="py-2">Seq</th>
                  <th>Trace</th>
                  <th>Action</th>
                  <th>Chaos</th>
                  <th>Verdict</th>
                  <th>Record Hash</th>
                </tr>
              </thead>
              <tbody>
                {ledger.map((r) => (
                  <tr key={r.seq} className="border-b border-subtle/50">
                    <td className="py-1.5">#{r.seq}</td>
                    <td>{r.trace_id}</td>
                    <td>{r.action_type}</td>
                    <td>{r.chaos_mode}</td>
                    <td>{r.verdict}</td>
                    <td className="text-muted">{r.record_hash.slice(0, 18)}...</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {view === "traces" && (
          <div className="flex-1 overflow-auto p-6">
            <div className="mb-4 text-sm font-semibold">Recent Traces ({traces.length})</div>
            <div className="space-y-1.5">
              {traces.map((t) => (
                <button
                  key={t.trace_id}
                  onClick={async () => {
                    const d = await api.getTraceDetail(t.trace_id);
                    setLatestDetail(d);
                    setDrawerOpen(true);
                  }}
                  className="flex w-full items-center justify-between rounded border border-subtle bg-panel px-4 py-2 text-left text-xs hover:bg-elevated"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-muted">{t.trace_id}</span>
                    <span>{t.user_request}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[10px] text-muted">{t.mode}</span>
                    {verdictBadge(t.verdict)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {view === "settings" && (
          <div className="flex-1 space-y-6 overflow-auto p-6">
            <div>
              <div className="mb-2 text-sm font-semibold">Detected Providers</div>
              <div className="grid grid-cols-2 gap-3">
                {providers.map((p) => (
                  <div key={p.id} className="rounded border border-subtle bg-panel p-3 text-xs">
                    <div className="flex items-center justify-between font-medium">
                      <span>{p.label}</span>
                      <span className={p.available ? "text-verified" : "text-muted"}>
                        {p.available ? "READY" : "OFFLINE"}
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-muted">{p.detail}</div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 text-sm font-semibold">Runtime API Keys (Memory Only, Never Logged)</div>
              <div className="grid grid-cols-2 gap-3 rounded border border-subtle bg-panel p-4 text-xs">
                <input
                  type="password"
                  value={nvidiaKey}
                  onChange={(e) => setNvidiaKey(e.target.value)}
                  placeholder="NVIDIA_API_KEY (nvapi-...)"
                  className="rounded border border-subtle bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-accent"
                />
                <input
                  value={nvidiaModel}
                  onChange={(e) => setNvidiaModel(e.target.value)}
                  placeholder="NVIDIA_MODEL"
                  className="rounded border border-subtle bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-accent"
                />
                <input
                  type="password"
                  value={fiKey}
                  onChange={(e) => setFiKey(e.target.value)}
                  placeholder="FI_API_KEY"
                  className="rounded border border-subtle bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-accent"
                />
                <input
                  type="password"
                  value={fiSecret}
                  onChange={(e) => setFiSecret(e.target.value)}
                  placeholder="FI_SECRET_KEY"
                  className="rounded border border-subtle bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-accent"
                />
                <select
                  value={fiRegion}
                  onChange={(e) => setFiRegion(e.target.value)}
                  className="col-span-2 rounded border border-subtle bg-canvas px-3 py-2 font-mono text-xs outline-none focus:border-accent"
                >
                  <option value="us-ohio">Future AGI Region: US (Ohio)</option>
                  <option value="eu-frankfurt">Future AGI Region: EU (Frankfurt)</option>
                </select>
                <div className="col-span-2 flex gap-2">
                  <button
                    onClick={() =>
                      void api
                        .saveSettings({
                          nvidiaApiKey: nvidiaKey,
                          nvidiaModel,
                          fiApiKey: fiKey,
                          fiSecretKey: fiSecret,
                          fiRegion
                        })
                        .then((updated) => {
                          setProviders(updated);
                          setStatusMsg(`Runtime keys and region (${fiRegion}) updated in memory.`);
                        })
                    }
                    className="flex-1 rounded bg-verified px-4 py-1.5 font-semibold text-canvas hover:bg-verified/90"
                  >
                    Apply Runtime Keys
                  </button>
                  <button
                    onClick={() =>
                      void api.clearTraces().then(() => {
                        setLatestDetail(null);
                        setRunResult(null);
                        setStatusMsg("Local trace history and HITL queue cleared.");
                      })
                    }
                    className="rounded border border-mismatch/40 bg-mismatch/10 px-4 py-1.5 font-medium text-mismatch hover:bg-mismatch/20"
                  >
                    Clear Local Traces
                  </button>
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-semibold">Policy-as-Code (`invariants.json`)</span>
                <span className="font-mono text-[10px] text-muted">hash: {policyHash.slice(0, 16)}...</span>
              </div>
              <textarea
                value={policyText}
                onChange={(e) => setPolicyText(e.target.value)}
                rows={16}
                className="w-full rounded border border-subtle bg-panel p-3 font-mono text-xs text-primary outline-none focus:border-accent"
              />
              <button
                onClick={() =>
                  void api.updatePolicy(policyText).then((res) => {
                    setPolicyHash(res.hash);
                    setStatusMsg("Policy validated and saved.");
                  })
                }
                className="mt-2 rounded bg-accent px-4 py-1.5 text-xs font-medium text-white"
              >
                Validate & Save Policy
              </button>
            </div>
          </div>
        )}
      </main>

      <TerminalDrawer
        open={drawerOpen}
        onToggle={() => setDrawerOpen((v) => !v)}
        latestDetail={latestDetail}
      />
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
