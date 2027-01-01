import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Brain,
  GitFork,
  History,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import { api, type TrajectSummary } from "../api";

type DrawerTab = "memory" | "threads" | "checkpoints" | "trajectdb" | "trace";

interface Props {
  open: boolean;
  onClose: () => void;
  sessionId: string;
  activeRunId?: string | null;
  initialTab?: DrawerTab;
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

export function OmegaStudioDrawer({
  open,
  onClose,
  sessionId,
  activeRunId,
  initialTab = "memory",
  onToast
}: Props) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memoryRecords, setMemoryRecords] = useState<Record<string, unknown> | null>(null);
  const [runMemory, setRunMemory] = useState<Record<string, unknown> | null>(null);
  const [memoryBlocks, setMemoryBlocks] = useState<Record<string, unknown> | null>(null);
  const [threadsData, setThreadsData] = useState<Record<string, unknown> | null>(null);
  const [trajectories, setTrajectories] = useState<TrajectSummary[]>([]);
  const [trajectResult, setTrajectResult] = useState<Record<string, unknown> | null>(null);
  const [checkpoints, setCheckpoints] = useState<Record<string, unknown> | null>(null);
  const [traceData, setTraceData] = useState<Record<string, unknown> | null>(null);
  const [evalsData, setEvalsData] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, open]);

  const loadTab = async (target: DrawerTab) => {
    setLoading(true);
    setError(null);
    try {
      if (target === "memory") {
        const [rec, blk, rm] = await Promise.all([
          api.runtimeOmegaMemoryRecords(),
          api.runtimeOmegaMemoryBlocks(),
          activeRunId ? api.runtimeOmegaRunMemory(activeRunId).catch(() => null) : Promise.resolve(null)
        ]);
        setMemoryRecords(rec);
        setMemoryBlocks(blk);
        setRunMemory(rm);
      } else if (target === "threads") {
        const th = await api.runtimeOmegaListThreads();
        setThreadsData(th);
      } else if (target === "trajectdb") {
        const list = await api.trajectList(30);
        setTrajectories(list);
      } else if (target === "checkpoints") {
        if (!activeRunId) {
          setCheckpoints(null);
          setError("Send an Omega message first to inspect its checkpoints.");
          return;
        }
        const cp = await api.runtimeOmegaListCheckpoints(activeRunId);
        setCheckpoints(cp);
      } else {
        if (!activeRunId) {
          setTraceData(null);
          setEvalsData(null);
          setError("Send an Omega message first to inspect its trace and evaluations.");
          return;
        }
        const [tr, ev] = await Promise.all([
          api.runtimeOmegaGetTrace(activeRunId),
          api.runtimeOmegaListEvaluations(activeRunId).catch(() => ({ items: [] }))
        ]);
        setTraceData(tr);
        setEvalsData(ev);
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void loadTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, activeRunId]);

  const handleForgetSession = async () => {
    setLoading(true);
    try {
      await api.runtimeOmegaMemoryErase({ sessionIds: [sessionId] });
      onToast("success", "Memory Erased", `Forgot Omega memory for session ${sessionId}`);
      await loadTab("memory");
    } catch (err) {
      onToast("error", "Erase Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleFork = async () => {
    if (!activeRunId) return;
    setLoading(true);
    try {
      const res = await api.runtimeOmegaRunAction(activeRunId, "fork");
      onToast("success", "Run Forked", String(res.id ?? res.runId ?? "New forked run created"));
      await loadTab("checkpoints");
    } catch (err) {
      onToast("error", "Fork Failed", String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16 }}
          className="rounded-xl border border-accent/30 bg-panel p-3 text-xs shadow-sm"
        >
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-subtle bg-elevated/70 p-0.5 text-[10px]">
              {(
                [
                  { id: "memory", label: "Memory", icon: Brain },
                  { id: "threads", label: "Threads", icon: MessageSquare },
                  { id: "checkpoints", label: "Checkpoints", icon: History },
                  { id: "trajectdb", label: "TrajectDB", icon: ShieldCheck },
                  { id: "trace", label: "Trace & Evals", icon: Activity }
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                      active
                        ? "bg-panel text-accent shadow-sm"
                        : "text-muted hover:text-primary"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              {tab === "memory" && (
                <button
                  type="button"
                  onClick={() => void handleForgetSession()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-md border border-blocked/35 bg-blocked/10 px-2 py-1 text-[10px] font-semibold text-blocked transition hover:bg-blocked/20 disabled:opacity-50"
                >
                  <Trash2 className="h-3 w-3" />
                  Forget Session
                </button>
              )}
              {tab === "checkpoints" && activeRunId && (
                <button
                  type="button"
                  onClick={() => void handleFork()}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-md border border-accent/35 bg-accent/10 px-2 py-1 text-[10px] font-semibold text-accent transition hover:bg-accent/20 disabled:opacity-50"
                >
                  <GitFork className="h-3 w-3" />
                  Fork Run
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadTab(tab)}
                disabled={loading}
                className="rounded-md border border-subtle bg-elevated p-1 text-muted hover:text-primary"
                title="Refresh"
              >
                <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-md p-1 text-muted hover:bg-elevated hover:text-primary"
                title="Close Omega Studio drawer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {error && (
            <div className="mb-2 rounded-lg border border-mismatch/35 bg-mismatch/10 px-2.5 py-1.5 font-mono text-[10px] text-mismatch">
              {error}
            </div>
          )}

          {loading ? (
            <div className="flex items-center gap-2 py-3 font-mono text-[10px] text-muted">
              <RefreshCw className="h-3 w-3 animate-spin text-accent" />
              Querying live Omega server...
            </div>
          ) : tab === "memory" ? (
            <div className="space-y-2">
              {activeRunId && (
                <div className="rounded-lg border border-accent/30 bg-canvas/70 p-2">
                  <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-accent">
                    Per-Run Memory ({activeRunId.slice(0, 20)}...)
                  </div>
                  <pre className="max-h-40 overflow-auto font-mono text-[10px] text-primary/85">
                    {JSON.stringify(runMemory ?? { records: [] }, null, 2)}
                  </pre>
                </div>
              )}
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-subtle bg-canvas/70 p-2">
                  <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                    Global Memory Store
                  </div>
                  <pre className="max-h-40 overflow-auto font-mono text-[10px] text-primary/85">
                    {JSON.stringify(memoryRecords ?? { records: [] }, null, 2)}
                  </pre>
                </div>
                <div className="rounded-lg border border-subtle bg-canvas/70 p-2">
                  <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                    Memory Blocks
                  </div>
                  <pre className="max-h-40 overflow-auto font-mono text-[10px] text-primary/85">
                    {JSON.stringify(memoryBlocks ?? { blocks: [] }, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          ) : tab === "threads" ? (
            <div className="space-y-1.5">
              {(() => {
                const raw = (threadsData?.threads ?? threadsData?.items ?? []) as Array<
                  Record<string, unknown>
                >;
                if (!Array.isArray(raw) || raw.length === 0) {
                  return (
                    <div className="rounded-lg border border-subtle bg-canvas/70 px-3 py-3 text-[11px] text-muted">
                      No server-backed Omega threads yet.
                    </div>
                  );
                }
                return raw.slice(0, 30).map((th, idx) => {
                  const id = String(th.id ?? th.threadId ?? `thread_${idx}`);
                  const status = String(th.status ?? "active");
                  const updated = String(th.updatedAt ?? th.createdAt ?? "");
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas/70 px-2.5 py-2 font-mono text-[10px]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-primary">{id}</div>
                        <div className="truncate text-[9px] text-muted">
                          {status}
                          {updated ? ` · ${updated}` : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          setLoading(true);
                          try {
                            await api.runtimeOmegaDeleteThread(id);
                            onToast("success", "Thread Deleted", id);
                            await loadTab("threads");
                          } catch (e) {
                            onToast("error", "Delete Failed", String(e));
                            setLoading(false);
                          }
                        }}
                        className="rounded p-1 text-muted hover:bg-blocked/15 hover:text-blocked"
                        title="Delete Omega thread"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                });
              })()}
            </div>
          ) : tab === "trajectdb" ? (
            <div className="space-y-2">
              {trajectories.length === 0 ? (
                <div className="rounded-lg border border-subtle bg-canvas/70 px-3 py-3 text-[11px] text-muted">
                  No trajectories recorded yet. Run any Worker or OpenGround turn to populate trajectories.jsonl.
                </div>
              ) : (
                <div className="max-h-44 space-y-1.5 overflow-y-auto">
                  {trajectories.map((tr) => (
                    <div
                      key={tr.trajectory_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-subtle bg-canvas/70 px-2.5 py-2 font-mono text-[10px]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-primary">
                          {tr.trajectory_id}{" "}
                          <span className="text-[9px] font-normal text-muted">
                            ({tr.runtime} · {tr.step_count} steps · {tr.status})
                          </span>
                        </div>
                        {tr.forked_from && (
                          <div className="text-[9px] text-accent">
                            forked from {tr.forked_from}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await api.trajectVerify(tr.trajectory_id);
                              setTrajectResult(res as unknown as Record<string, unknown>);
                              onToast(
                                res.valid ? "success" : "error",
                                res.valid ? "Chain VALID" : "Chain TAMPERED",
                                `${res.steps_checked} steps checked`
                              );
                            } catch (e) {
                              onToast("error", "Verify failed", String(e));
                            }
                          }}
                          className="rounded border border-verified/35 bg-verified/10 px-1.5 py-0.5 text-[9px] font-semibold text-verified hover:bg-verified/20"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await api.trajectForkAtStep(
                                tr.trajectory_id,
                                Math.min(1, tr.step_count),
                                "Counterfactual retry from TrajectDB UI"
                              );
                              setTrajectResult(res);
                              onToast("success", "Forked", String(res.trajectory_id ?? ""));
                              await loadTab("trajectdb");
                            } catch (e) {
                              onToast("error", "Fork failed", String(e));
                            }
                          }}
                          className="rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 text-[9px] font-semibold text-accent hover:bg-accent/20"
                        >
                          Fork
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await api.trajectScoreWithLearningKit(
                                tr.trajectory_id,
                                ["omega.input", "omega.agent"],
                                "subset"
                              );
                              setTrajectResult(res);
                              onToast(
                                res.matched ? "success" : "info",
                                `Learning Kit: ${res.score}`,
                                `mode=${res.mode} · sdk=${res.sdk_available ? "live" : "local"}`
                              );
                            } catch (e) {
                              onToast("error", "Score failed", String(e));
                            }
                          }}
                          className="inline-flex items-center gap-0.5 rounded border border-info/35 bg-info/10 px-1.5 py-0.5 text-[9px] font-semibold text-info hover:bg-info/20"
                        >
                          <Sparkles className="h-2.5 w-2.5" /> Score
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {trajectResult && (
                <pre className="max-h-36 overflow-auto rounded-lg border border-subtle bg-canvas p-2 font-mono text-[9.5px] text-primary/85">
                  {JSON.stringify(trajectResult, null, 2)}
                </pre>
              )}
            </div>
          ) : tab === "checkpoints" ? (
            <pre className="max-h-48 overflow-auto rounded-lg border border-subtle bg-canvas/70 p-2 font-mono text-[10px] text-primary/85">
              {JSON.stringify(checkpoints ?? { checkpoints: [] }, null, 2)}
            </pre>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-subtle bg-canvas/70 p-2">
                <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                  Omega Trace
                </div>
                <pre className="max-h-40 overflow-auto font-mono text-[10px] text-primary/85">
                  {JSON.stringify(traceData ?? {}, null, 2)}
                </pre>
              </div>
              <div className="rounded-lg border border-subtle bg-canvas/70 p-2">
                <div className="mb-1 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                  Evaluations
                </div>
                <pre className="max-h-40 overflow-auto font-mono text-[10px] text-primary/85">
                  {JSON.stringify(evalsData ?? { items: [] }, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
