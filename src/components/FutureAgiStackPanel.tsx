import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  Brain,
  CheckCircle2,
  Cpu,
  FlaskConical,
  GitCompare,
  GitFork,
  Layers,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2
} from "lucide-react";
import { api, type BuiltinOmegaStatus, type RuntimeConfigMasked, type TrajectSummary } from "../api";
import { AnimatedSelect } from "./AnimatedSelect";
import { isTauriRuntime } from "../lib/sse";

type StackTab = "trajectdb" | "learning_kit" | "omega" | "memory" | "evals";

interface Props {
  traceCount: number;
  spanCount: number;
  onOpenRuntimeSettings: () => void;
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

const TABS: Array<{ id: StackTab; label: string; icon: typeof Layers }> = [
  { id: "trajectdb", label: "TrajectDB", icon: ShieldCheck },
  { id: "learning_kit", label: "Learning Kit", icon: FlaskConical },
  { id: "omega", label: "Omega Runtime", icon: Sparkles },
  { id: "memory", label: "Omega Memory", icon: Brain },
  { id: "evals", label: "Future AGI Evals", icon: Activity }
];

export function FutureAgiStackPanel({
  traceCount,
  spanCount,
  onOpenRuntimeSettings,
  onToast
}: Props) {
  const [tab, setTab] = useState<StackTab>("trajectdb");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // TrajectDB state
  const [trajectories, setTrajectories] = useState<TrajectSummary[]>([]);
  const [goodId, setGoodId] = useState("");
  const [badId, setBadId] = useState("");
  const [trajectResult, setTrajectResult] = useState<Record<string, unknown> | null>(null);
  const [expandedTrajId, setExpandedTrajId] = useState<string | null>(null);
  const [expandedTrajData, setExpandedTrajData] = useState<Record<string, unknown> | null>(null);
  const [showRawTrajJson, setShowRawTrajJson] = useState(false);

  // Learning Kit state
  const [lkMode, setLkMode] = useState<"trajectory" | "metric">("trajectory");
  const [scoreTrajId, setScoreTrajId] = useState("");
  const [expectedTools, setExpectedTools] = useState("omega.input, omega.agent");
  const [scoreMode, setScoreMode] = useState<"strict" | "unordered" | "subset" | "superset">("subset");
  const [alkMetric, setAlkMetric] = useState("contains");
  const [alkOutput, setAlkOutput] = useState("Order #ORD-9941 damaged - auto-refund approved under policy.");
  const [alkExpected, setAlkExpected] = useState("refund approved");
  const [scoreResult, setScoreResult] = useState<Record<string, unknown> | null>(null);

  // Local Future AGI / Benchmark Reports
  const [localReports, setLocalReports] = useState<{
    benchmark: Record<string, unknown> | null;
    eval: Record<string, unknown> | null;
    project_name: string;
  } | null>(null);

  // Omega Runtime & Memory state
  const [runtimeCfg, setRuntimeCfg] = useState<RuntimeConfigMasked | null>(null);
  const [builtinStatus, setBuiltinStatus] = useState<BuiltinOmegaStatus | null>(null);
  const [threadsData, setThreadsData] = useState<Record<string, unknown> | null>(null);
  const [memoryRecords, setMemoryRecords] = useState<Record<string, unknown> | null>(null);
  const [memoryBlocks, setMemoryBlocks] = useState<Record<string, unknown> | null>(null);
  const [runIdQuery, setRunIdQuery] = useState("");
  const [runMemory, setRunMemory] = useState<Record<string, unknown> | null>(null);
  const [eraseSessionId, setEraseSessionId] = useState("");

  const loadTrajectories = async () => {
    const list = await api.trajectList(50);
    setTrajectories(list);
    if (list.length > 0 && !scoreTrajId) setScoreTrajId(list[0].trajectory_id);
    if (list.length > 0 && !goodId) setGoodId(list[0].trajectory_id);
    if (list.length > 1 && !badId) setBadId(list[1].trajectory_id);
  };

  const loadTab = async (target: StackTab) => {
    if (!isTauriRuntime()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (target === "trajectdb" || target === "learning_kit") {
        await loadTrajectories();
      } else if (target === "omega") {
        const [cfg, built, th] = await Promise.all([
          api.runtimeGetConfig(),
          api.runtimeBuiltinOmegaStatus().catch(() => null),
          api.runtimeOmegaListThreads().catch(() => ({ threads: [] }))
        ]);
        setRuntimeCfg(cfg);
        setBuiltinStatus(built);
        setThreadsData(th);
      } else if (target === "memory") {
        const [rec, blk] = await Promise.all([
          api.runtimeOmegaMemoryRecords(),
          api.runtimeOmegaMemoryBlocks()
        ]);
        setMemoryRecords(rec);
        setMemoryBlocks(blk);
      } else {
        const [cfg, reports] = await Promise.all([
          api.runtimeGetConfig().catch(() => null),
          api.loadLocalEvalReports().catch(() => null)
        ]);
        setRuntimeCfg(cfg);
        setLocalReports(reports);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const handleToggleTrajectory = async (id: string) => {
    if (expandedTrajId === id) {
      setExpandedTrajId(null);
      setExpandedTrajData(null);
      return;
    }
    setExpandedTrajId(id);
    try {
      const rec = await api.trajectGet(id);
      setExpandedTrajData(rec);
    } catch (err) {
      onToast("error", "Could not load steps", String(err));
    }
  };

  const handleVerify = async (id: string) => {
    setLoading(true);
    try {
      const res = await api.trajectVerify(id);
      setTrajectResult({ action: "verify", ...res });
      onToast(
        res.valid ? "success" : "error",
        res.valid ? "Hash Chain Verified" : "Integrity Mismatch",
        `${id.slice(0, 18)}... (${res.steps_checked} steps)`
      );
    } catch (err) {
      onToast("error", "Verify Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleFork = async (id: string) => {
    setLoading(true);
    try {
      const res = await api.trajectForkAtStep(
        id,
        0,
        "Counterfactual fork from Future AGI Stack hub"
      );
      setTrajectResult({ action: "fork", ...res });
      await loadTrajectories();
      onToast("success", "Trajectory Forked", id.slice(0, 18));
    } catch (err) {
      onToast("error", "Fork Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleFindDivergence = async () => {
    if (!goodId || !badId) {
      onToast("error", "Select Both Runs", "Pick a good and a bad trajectory to compare.");
      return;
    }
    setLoading(true);
    try {
      const res = await api.trajectFindDivergence(goodId, badId);
      setTrajectResult({ action: "divergence", ...res });
      onToast("info", "Divergence Computed", `${goodId.slice(0, 12)} vs ${badId.slice(0, 12)}`);
    } catch (err) {
      onToast("error", "Compare Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRunAlkMetric = async () => {
    setLoading(true);
    try {
      const res = await api.trajectRunAlkMetric(alkMetric, alkOutput, alkExpected);
      setScoreResult(res);
      onToast(
        res.passed ? "success" : "info",
        `fi.alk.evals: ${String(res.score ?? 0)}`,
        `${alkMetric} · ${res.passed ? "PASSED" : "FAILED"}`
      );
    } catch (err) {
      onToast("error", "SDK Metric Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleRunScore = async () => {
    if (!scoreTrajId) {
      onToast("error", "No Trajectory Selected", "Record a run first or pick a trajectory.");
      return;
    }
    const expected = expectedTools
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setLoading(true);
    try {
      const res = await api.trajectScoreWithLearningKit(scoreTrajId, expected, scoreMode);
      setScoreResult(res);
      onToast(
        res.matched ? "success" : "info",
        `Score: ${String(res.score ?? 0)}`,
        `mode=${scoreMode} · ${String(res.scorer ?? "scorer")}`
      );
    } catch (err) {
      onToast("error", "Scoring Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleLookupRunMemory = async () => {
    const rid = runIdQuery.trim();
    if (!rid) return;
    setLoading(true);
    try {
      const res = await api.runtimeOmegaRunMemory(rid);
      setRunMemory(res);
      onToast("success", "Run Memory Loaded", rid.slice(0, 20));
    } catch (err) {
      onToast("error", "Run Memory Lookup Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEraseSession = async () => {
    const sid = eraseSessionId.trim();
    if (!sid) {
      onToast("error", "Enter Session ID", "Provide the session ID to forget.");
      return;
    }
    setLoading(true);
    try {
      await api.runtimeOmegaMemoryErase({ sessionIds: [sid] });
      onToast("success", "Session Memory Erased", sid);
      setEraseSessionId("");
      await loadTab("memory");
    } catch (err) {
      onToast("error", "Erase Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    setLoading(true);
    try {
      await api.runtimeOmegaDeleteThread(threadId);
      onToast("success", "Thread Deleted", threadId.slice(0, 20));
      await loadTab("omega");
    } catch (err) {
      onToast("error", "Delete Thread Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const threadsList = ((threadsData?.threads ?? threadsData?.items ?? []) as Array<
    Record<string, unknown>
  >);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-4">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
        {/* Unified 5-Tab Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-subtle bg-canvas/50 p-2">
          <div className="flex flex-wrap items-center gap-1">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition ${
                    active ? "text-primary" : "text-muted hover:text-primary"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="future-agi-stack-tab"
                      className="absolute inset-0 rounded-xl border border-accent/40 bg-accent/12"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    />
                  )}
                  <Icon className={`relative z-10 h-3.5 w-3.5 ${active ? "text-accent" : ""}`} />
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenRuntimeSettings}
              className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated/70 px-2.5 py-1.5 text-[11px] font-medium text-muted hover:text-primary"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Runtime Settings
            </button>
            <button
              type="button"
              onClick={() => void loadTab(tab)}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-xl border border-subtle bg-elevated/70 p-1.5 text-muted hover:text-primary disabled:opacity-50"
              title="Refresh"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-mismatch/35 bg-mismatch/10 px-3 py-2 font-mono text-[11px] text-mismatch">
            {error}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {tab === "trajectdb" && (
            <div className="space-y-3">
              {/* Divergence Compare Card */}
              <div className="glass-card relative z-30 rounded-2xl p-3.5">
                <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary">
                  <GitCompare className="h-4 w-4 text-accent" />
                  Find Failure Divergence (Good vs Bad Run)
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AnimatedSelect
                    value={goodId}
                    onChange={setGoodId}
                    direction="down"
                    className="min-w-[180px] flex-1"
                    options={
                      trajectories.length === 0
                        ? [{ value: "", label: "Select good trajectory...", disabled: true }]
                        : trajectories.map((t) => ({
                            value: t.trajectory_id,
                            label: `${t.trajectory_id} (${t.status})`,
                            badge: `${t.step_count} steps`
                          }))
                    }
                  />
                  <AnimatedSelect
                    value={badId}
                    onChange={setBadId}
                    direction="down"
                    className="min-w-[180px] flex-1"
                    options={
                      trajectories.length === 0
                        ? [{ value: "", label: "Select bad trajectory...", disabled: true }]
                        : trajectories.map((t) => ({
                            value: t.trajectory_id,
                            label: `${t.trajectory_id} (${t.status})`,
                            badge: `${t.step_count} steps`
                          }))
                    }
                  />
                  <button
                    type="button"
                    onClick={() => void handleFindDivergence()}
                    disabled={loading || trajectories.length < 2}
                    className="orange-cta shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                  >
                    Compare Runs
                  </button>
                </div>
              </div>

              {/* Recorded Trajectories */}
              <div className="glass-card relative z-10 rounded-2xl p-3.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-primary">
                      Recorded Agent Runs ({trajectories.length})
                    </div>
                    <div className="text-[10px] text-muted">
                      For engineers &amp; judges debugging failures: click any run to inspect its exact step-by-step timeline.
                    </div>
                  </div>
                  <span className="font-mono text-[10px] text-muted">trajectories.jsonl</span>
                </div>
                {trajectories.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-subtle bg-canvas/50 px-4 py-6 text-center text-xs text-muted">
                    No trajectories recorded yet. Run any Agent job or OpenGround turn to populate TrajectDB.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {trajectories.map((t) => {
                      const isExpanded = expandedTrajId === t.trajectory_id;
                      const steps = isExpanded && Array.isArray(expandedTrajData?.steps)
                        ? (expandedTrajData.steps as Array<Record<string, unknown>>)
                        : [];
                      return (
                        <div
                          key={t.trajectory_id}
                          className={`overflow-hidden rounded-xl border bg-canvas/70 transition ${
                            isExpanded ? "border-accent/45" : "border-subtle"
                          }`}
                        >
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => void handleToggleTrajectory(t.trajectory_id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                void handleToggleTrajectory(t.trajectory_id);
                              }
                            }}
                            className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2.5 hover:bg-elevated/40"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate font-mono text-[11px] font-semibold text-primary">
                                  {t.trajectory_id}
                                </span>
                                <span className="rounded border border-subtle bg-panel px-1.5 py-0.5 font-mono text-[9px] text-muted">
                                  {t.runtime}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                                    t.status === "succeeded" || t.status === "forked"
                                      ? "bg-verified/15 text-verified"
                                      : t.status === "waiting"
                                        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                        : "bg-mismatch/15 text-mismatch"
                                  }`}
                                >
                                  {t.status}
                                </span>
                              </div>
                              <div className="mt-0.5 font-mono text-[9.5px] text-muted">
                                {t.step_count} steps · click to {isExpanded ? "hide" : "inspect"} timeline
                              </div>
                            </div>
                            <div
                              className="flex shrink-0 items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => void handleVerify(t.trajectory_id)}
                                title="Check SHA-256 hash chain was not tampered"
                                className="inline-flex items-center gap-1 rounded-lg border border-verified/35 bg-verified/10 px-2.5 py-1 text-[10px] font-semibold text-verified hover:bg-verified/20"
                              >
                                <CheckCircle2 className="h-3 w-3" />
                                Verify
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleFork(t.trajectory_id)}
                                title="Create a branching copy at step 0 to test a what-if"
                                className="inline-flex items-center gap-1 rounded-lg border border-accent/35 bg-accent/10 px-2.5 py-1 text-[10px] font-semibold text-accent hover:bg-accent/20"
                              >
                                <GitFork className="h-3 w-3" />
                                Fork
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="border-t border-subtle bg-panel/70 px-3 py-2.5">
                              {steps.length === 0 ? (
                                <div className="font-mono text-[10px] text-muted">
                                  Loading steps...
                                </div>
                              ) : (
                                <div className="space-y-1.5 border-l border-subtle/80 pl-3">
                                  {steps.map((s, idx) => (
                                    <div key={idx} className="text-[10.5px]">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-mono font-semibold text-primary">
                                          #{String(s.step_index ?? idx)} ·{" "}
                                          {String(s.tool_name ?? s.kind ?? "step")}
                                        </span>
                                        <span className="font-mono text-[9px] text-muted">
                                          {String(s.status ?? "ok")}
                                          {s.latency_ms ? ` · ${String(s.latency_ms)}ms` : ""}
                                        </span>
                                      </div>
                                      {Boolean(s.output_preview || s.input_preview) && (
                                        <div className="mt-0.5 truncate font-mono text-[9.5px] text-muted">
                                          {String(s.output_preview ?? s.input_preview)}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {trajectResult && (
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                      {trajectResult.action === "verify"
                        ? "Hash-Chain Integrity Check"
                        : trajectResult.action === "fork"
                          ? "Counterfactual Fork Created"
                          : "Good vs Bad Run Comparison"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowRawTrajJson((v) => !v)}
                      className="rounded border border-subtle bg-canvas px-2 py-0.5 font-mono text-[9px] text-muted hover:text-primary"
                    >
                      {showRawTrajJson ? "Visual View" : "Raw JSON"}
                    </button>
                  </div>

                  {showRawTrajJson ? (
                    <pre className="max-h-56 overflow-auto rounded-lg bg-canvas/80 p-2.5 font-mono text-[10px] text-primary/90">
                      {JSON.stringify(trajectResult, null, 2)}
                    </pre>
                  ) : trajectResult.action === "verify" ? (
                    <div
                      className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                        trajectResult.valid
                          ? "border-verified/35 bg-verified/10 text-verified"
                          : "border-mismatch/35 bg-mismatch/10 text-mismatch"
                      }`}
                    >
                      {trajectResult.valid
                        ? `INTACT — All ${String(trajectResult.steps_checked ?? 0)} steps match their SHA-256 chain hash.`
                        : `TAMPER DETECTED — ${String(trajectResult.reason ?? "Hash mismatch")}`}
                    </div>
                  ) : trajectResult.action === "fork" ? (
                    <div className="rounded-xl border border-accent/35 bg-accent/10 px-3 py-2 text-xs text-primary">
                      Created branch <span className="font-mono font-bold">{String(trajectResult.trajectory_id ?? "")}</span> from step 0. Click it above to inspect its forked timeline.
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-medium text-primary">
                        {String(trajectResult.summary ?? "Comparison complete.")}
                      </div>
                      {trajectResult.diverged_at_step !== null &&
                        trajectResult.diverged_at_step !== undefined && (
                          <div className="grid gap-2 pt-1 sm:grid-cols-2">
                            <div className="rounded-lg border border-verified/30 bg-verified/8 p-2 font-mono text-[10px]">
                              <div className="font-bold text-verified">Good Run (Step #{String(trajectResult.diverged_at_step)})</div>
                              <div className="mt-0.5 text-primary">{String(trajectResult.good_step_tool ?? "none")}</div>
                            </div>
                            <div className="rounded-lg border border-mismatch/30 bg-mismatch/8 p-2 font-mono text-[10px]">
                              <div className="font-bold text-mismatch">Bad Run (Step #{String(trajectResult.diverged_at_step)})</div>
                              <div className="mt-0.5 text-primary">
                                {String(trajectResult.bad_step_tool ?? "none")} ({String(trajectResult.bad_step_status ?? "error")})
                              </div>
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {tab === "learning_kit" && (
            <div className="space-y-3">
              <div className="glass-card relative z-30 rounded-2xl p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                    <FlaskConical className="h-4 w-4 text-accent" />
                    Agent Learning Kit Scorer (agent-learning-kit 0.3.8)
                  </div>
                  <div className="inline-flex rounded-xl border border-subtle bg-canvas p-0.5 text-[10px]">
                    {(
                      [
                        { id: "trajectory", label: "Trajectory Match" },
                        { id: "metric", label: "SDK Metric (fi.alk.evals)" }
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setLkMode(m.id);
                          setScoreResult(null);
                        }}
                        className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                          lkMode === m.id
                            ? "border border-accent/40 bg-panel text-primary shadow-sm"
                            : "text-muted hover:text-primary"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                {lkMode === "trajectory" ? (
                  <>
                    <p className="mb-3 text-[11px] text-muted">
                      Score any recorded TrajectDB tool sequence against your expected steps using strict, unordered, subset, or superset matching via <code className="font-mono text-primary/80">agent-bridge/score_trajectory.py</code>.
                    </p>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">
                          Trajectory
                        </label>
                        <AnimatedSelect
                          value={scoreTrajId}
                          onChange={setScoreTrajId}
                          direction="down"
                          className="w-full"
                          options={
                            trajectories.length === 0
                              ? [{ value: "", label: "Select trajectory...", disabled: true }]
                              : trajectories.map((t) => ({
                                  value: t.trajectory_id,
                                  label: t.trajectory_id,
                                  badge: `${t.step_count} steps`
                                }))
                          }
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">
                          Match Mode
                        </label>
                        <AnimatedSelect
                          value={scoreMode}
                          onChange={(val) =>
                            setScoreMode(val as "strict" | "unordered" | "subset" | "superset")
                          }
                          direction="down"
                          className="w-full"
                          options={[
                            { value: "subset", label: "subset (expected tools present)" },
                            { value: "strict", label: "strict (exact order & tools)" },
                            { value: "unordered", label: "unordered (same multiset)" },
                            { value: "superset", label: "superset (no extra tools)" }
                          ]}
                        />
                      </div>
                    </div>
                    <div className="mt-3">
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">
                        Expected Tool / Step Sequence (comma-separated)
                      </label>
                      <input
                        type="text"
                        value={expectedTools}
                        onChange={(e) => setExpectedTools(e.target.value)}
                        placeholder="omega.input, omega.agent"
                        className="w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-[11px] text-primary"
                      />
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleRunScore()}
                        disabled={loading || !scoreTrajId}
                        className="orange-cta rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                      >
                        Score Trajectory
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-[11px] text-muted">
                      Execute a real local <code className="font-mono text-primary/80">fi.alk.evals.evaluate()</code> metric from <code className="font-mono text-primary/80">agent-learning-kit==0.3.8</code> against any agent output text.
                    </p>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">
                          Metric
                        </label>
                        <AnimatedSelect
                          value={alkMetric}
                          onChange={setAlkMetric}
                          direction="down"
                          className="w-full"
                          options={[
                            { value: "contains", label: "contains (keyword check)" },
                            { value: "equals", label: "equals (exact match)" },
                            { value: "regex", label: "regex (pattern match)" },
                            { value: "is_json", label: "is_json (valid JSON)" },
                            { value: "bleu_score", label: "bleu_score (overlap)" },
                            { value: "rouge_score", label: "rouge_score (recall)" },
                            { value: "levenshtein_similarity", label: "levenshtein_similarity" }
                          ]}
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">
                          Expected / Keyword / Pattern
                        </label>
                        <input
                          type="text"
                          value={alkExpected}
                          onChange={(e) => setAlkExpected(e.target.value)}
                          placeholder="refund approved"
                          className="w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-[11px] text-primary"
                        />
                      </div>
                    </div>
                    <div className="mt-3">
                      <label className="mb-1 block font-mono text-[10px] uppercase tracking-wider text-muted">
                        Agent Output Text
                      </label>
                      <textarea
                        rows={3}
                        value={alkOutput}
                        onChange={(e) => setAlkOutput(e.target.value)}
                        className="w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-[11px] text-primary"
                      />
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        type="button"
                        onClick={() => void handleRunAlkMetric()}
                        disabled={loading || !alkOutput.trim()}
                        className="orange-cta rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                      >
                        Run fi.alk.evals Metric
                      </button>
                    </div>
                  </>
                )}
              </div>

              {scoreResult && (
                <div className="glass-card relative z-10 rounded-2xl p-4">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                      Scorer Output
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        scoreResult.matched || scoreResult.passed
                          ? "bg-verified/15 text-verified"
                          : "bg-mismatch/15 text-mismatch"
                      }`}
                    >
                      {scoreResult.matched || scoreResult.passed ? "PASS" : "CHECK"} · score={String(scoreResult.score ?? 0)}
                    </span>
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg bg-canvas/80 p-2.5 font-mono text-[10px] text-primary/90">
                    {JSON.stringify(scoreResult, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}

          {tab === "omega" && (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
                    Active Runtime
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-primary">
                    {runtimeCfg?.active_runtime === "omega" ? (
                      <Sparkles className="h-4 w-4 text-accent" />
                    ) : (
                      <Cpu className="h-4 w-4 text-verified" />
                    )}
                    {runtimeCfg?.active_runtime === "omega"
                      ? "Future AGI Omega"
                      : "InvariaGate Native (Rust)"}
                  </div>
                </div>
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
                    Built-In Sidecar
                  </div>
                  <div className="mt-1 text-sm font-semibold text-primary">
                    {builtinStatus?.running ? "Running (127.0.0.1:4100)" : "Stopped"}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-muted">
                    {builtinStatus?.agent_model || "Default model"}
                  </div>
                </div>
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
                    Server Threads
                  </div>
                  <div className="mt-1 text-sm font-semibold text-primary">
                    {threadsList.length}
                  </div>
                </div>
              </div>

              <div className="glass-card rounded-2xl p-3.5">
                <div className="mb-2 text-xs font-semibold text-primary">
                  Server-Backed Omega Threads
                </div>
                {threadsList.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-subtle bg-canvas/50 px-4 py-5 text-center text-xs text-muted">
                    No server-backed Omega threads found yet.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {threadsList.slice(0, 30).map((th, idx) => {
                      const id = String(th.id ?? th.threadId ?? `thread_${idx}`);
                      return (
                        <div
                          key={id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-subtle bg-canvas/70 px-3 py-2"
                        >
                          <span className="truncate font-mono text-[11px] text-primary">{id}</span>
                          <button
                            type="button"
                            onClick={() => void handleDeleteThread(id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blocked/35 bg-blocked/10 px-2 py-1 text-[10px] font-semibold text-blocked hover:bg-blocked/20"
                          >
                            <Trash2 className="h-3 w-3" />
                            Delete
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === "memory" && (
            <div className="space-y-3">
              <div className="glass-card rounded-2xl p-3.5">
                <div className="mb-2 text-xs font-semibold text-primary">
                  Per-Run Memory Lookup & Session Forget
                </div>
                <div className="grid gap-2 md:grid-cols-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={runIdQuery}
                      onChange={(e) => setRunIdQuery(e.target.value)}
                      placeholder="Enter Omega runId (e.g. workflow_run_...)"
                      className="min-w-0 flex-1 rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-primary"
                    />
                    <button
                      type="button"
                      onClick={() => void handleLookupRunMemory()}
                      disabled={loading || !runIdQuery.trim()}
                      className="shrink-0 rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent/25 disabled:opacity-50"
                    >
                      Inspect Run
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={eraseSessionId}
                      onChange={(e) => setEraseSessionId(e.target.value)}
                      placeholder="Session ID to forget"
                      className="min-w-0 flex-1 rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-primary"
                    />
                    <button
                      type="button"
                      onClick={() => void handleEraseSession()}
                      disabled={loading || !eraseSessionId.trim()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-blocked/35 bg-blocked/10 px-3 py-1.5 text-[11px] font-semibold text-blocked hover:bg-blocked/20 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                      Forget
                    </button>
                  </div>
                </div>
              </div>

              {runMemory && (
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
                    Per-Run Memory ({runIdQuery.slice(0, 28)})
                  </div>
                  <pre className="max-h-48 overflow-auto rounded-lg bg-canvas/80 p-2.5 font-mono text-[10px] text-primary/90">
                    {JSON.stringify(runMemory, null, 2)}
                  </pre>
                </div>
              )}

              <div className="grid gap-3 md:grid-cols-2">
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Global Memory Store
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg bg-canvas/80 p-2.5 font-mono text-[10px] text-primary/85">
                    {JSON.stringify(memoryRecords ?? { records: [] }, null, 2)}
                  </pre>
                </div>
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="mb-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Memory Blocks
                  </div>
                  <pre className="max-h-56 overflow-auto rounded-lg bg-canvas/80 p-2.5 font-mono text-[10px] text-primary/85">
                    {JSON.stringify(memoryBlocks ?? { blocks: [] }, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {tab === "evals" && (
            <div className="space-y-3">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
                    Future AGI Project
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-accent">
                    {localReports?.project_name || "invariagate-hackathon"}
                  </div>
                  <div className="mt-0.5 text-[10px] text-muted">
                    TraceAI (@traceai/fi-core) + Rust OTLP
                  </div>
                </div>
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
                    Live Local Traces
                  </div>
                  <div className="mt-1 text-lg font-bold text-primary">{traceCount}</div>
                </div>
                <div className="glass-card rounded-2xl p-3.5">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
                    Live Local Spans
                  </div>
                  <div className="mt-1 text-lg font-bold text-primary">{spanCount}</div>
                </div>
              </div>

              {/* Real Local Benchmark & Eval Reports (no hardcoded scores) */}
              <div className="glass-card rounded-2xl p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-primary">
                      Latest Local Eval &amp; Benchmark Reports
                    </div>
                    <div className="text-[10px] text-muted">
                      Loaded directly from benchmark-report.json and eval-report.json.
                    </div>
                  </div>
                  <a
                    href="https://app.futureagi.com"
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[10px] font-semibold text-accent transition hover:bg-accent/20"
                  >
                    Open Future AGI Cloud
                  </a>
                </div>
                <div className="grid gap-2.5 md:grid-cols-2">
                  <div className="rounded-xl border border-subtle bg-canvas/70 p-3">
                    <div className="mb-1 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted">
                      benchmark-report.json
                    </div>
                    {localReports?.benchmark ? (
                      <pre className="max-h-48 overflow-auto font-mono text-[9.5px] text-primary/85">
                        {JSON.stringify(localReports.benchmark, null, 2)}
                      </pre>
                    ) : (
                      <div className="text-[10px] text-muted">
                        Not generated yet. Run <code className="font-mono">npm run benchmark</code> to populate real SLA gates.
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-subtle bg-canvas/70 p-3">
                    <div className="mb-1 font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted">
                      eval-report.json
                    </div>
                    {localReports?.eval ? (
                      <pre className="max-h-48 overflow-auto font-mono text-[9.5px] text-primary/85">
                        {JSON.stringify(localReports.eval, null, 2)}
                      </pre>
                    ) : (
                      <div className="text-[10px] text-muted">
                        Not generated yet. Run the eval harness to populate real scenario scores.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="glass-card rounded-2xl p-4">
                <div className="mb-2 text-xs font-semibold text-primary">
                  Connected Future AGI Tooling
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  {[
                    { name: "Omega Runtime (1.17.1)", detail: "Parallel sidecar on 127.0.0.1:4100" },
                    { name: "Omega Memory", detail: "Per-run & global memory + Forget Session" },
                    { name: "TrajectDB", detail: "SHA-256 hash-chained trajectories.jsonl" },
                    { name: "Agent Learning Kit (0.3.8)", detail: "Trajectory match & fi.alk.evals.evaluate" },
                    { name: "TraceAI / OTLP Exporter", detail: "agent-bridge/export-traces.ts + fi_exporter.rs" },
                    { name: "OpenGround (OpenUI Lang)", detail: "17 native interactive UI components" }
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="rounded-xl border border-subtle bg-canvas/70 px-3 py-2.5"
                    >
                      <div className="text-[11px] font-semibold text-primary">{item.name}</div>
                      <div className="mt-0.5 text-[10px] text-muted">{item.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
