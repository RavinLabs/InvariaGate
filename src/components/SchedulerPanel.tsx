import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Play,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  api,
  type ScheduledJob,
  type SchedulerSnapshot,
} from "../api";

interface Props {
  onToast: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

export function SchedulerPanel({ onToast }: Props) {
  const [snap, setSnap] = useState<SchedulerSnapshot | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [pulsing, setPulsing] = useState(false);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState("");
  const [kind, setKind] = useState("composio_poll");
  const [intervalSecs, setIntervalSecs] = useState(120);
  const [targetRef, setTargetRef] = useState("gmail");
  const [priority, setPriority] = useState<"P0" | "P1" | "P2">("P1");
  const [promptOrTool, setPromptOrTool] = useState("GMAIL_FETCH_EMAILS");

  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const load = useCallback(async () => {
    try {
      const next = await api.schedulerGetSnapshot();
      setSnap(next);
    } catch (err) {
      onToastRef.current(
        "error",
        "Scheduler load failed",
        err instanceof Error ? err.message : String(err)
      );
    }
  }, []);

  useEffect(() => {
    void load();
    let es: EventSource | null = null;
    try {
      es = new EventSource("http://127.0.0.1:8787/api/events/sse");
      es.addEventListener("message", (ev) => {
        try {
          const parsed = JSON.parse(ev.data);
          if (parsed.event === "scheduler_heartbeat" && parsed.data) {
            setSnap((prev) => (prev ? { ...prev, heartbeat: parsed.data } : prev));
          } else if (parsed.event === "scheduler_alert") {
            void load();
          }
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore offline SSE
    }
    return () => {
      if (es) es.close();
    };
  }, [load]);

  const handlePulse = async () => {
    setPulsing(true);
    try {
      const hb = await api.schedulerHeartbeatNow();
      setSnap((prev) => (prev ? { ...prev, heartbeat: hb } : prev));
      onToastRef.current(
        hb.overall_status === "healthy" ? "success" : "warning",
        `Heartbeat: ${hb.overall_status.toUpperCase()}`,
        `${hb.alerts.length} alert(s) · ${hb.pending_hitl_count} pending HITL`
      );
    } finally {
      setPulsing(false);
    }
  };

  const handleRunNow = async (job: ScheduledJob) => {
    setRunningId(job.id);
    try {
      const rec = await api.schedulerRunJobNow(job.id);
      await load();
      onToastRef.current(
        rec.status === "ok" ? "success" : rec.status === "warning" ? "warning" : "error",
        `${job.name}: ${rec.status.toUpperCase()} (${rec.latency_ms}ms)`,
        rec.message
      );
    } catch (err) {
      onToastRef.current("error", "Run failed", err instanceof Error ? err.message : String(err));
    } finally {
      setRunningId(null);
    }
  };

  const handleToggle = async (job: ScheduledJob) => {
    try {
      await api.schedulerToggleJob(job.id, !job.enabled);
      await load();
    } catch (err) {
      onToastRef.current("error", "Toggle failed", err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (job: ScheduledJob) => {
    try {
      await api.schedulerDeleteJob(job.id);
      await load();
      onToastRef.current("info", `Deleted ${job.name}`);
    } catch (err) {
      onToastRef.current("error", "Delete failed", err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreate = async () => {
    const cfg =
      kind === "composio_poll"
        ? JSON.stringify({ tool_name: promptOrTool || "GMAIL_FETCH_EMAILS", query: "is:unread", max_results: 5 })
        : kind === "custom_prompt"
          ? JSON.stringify({ prompt: promptOrTool || targetRef })
          : kind === "hitl_sla_watch"
            ? JSON.stringify({ sla_minutes: 10 })
            : "{}";
    try {
      await api.schedulerSaveJob({
        name: name.trim(),
        job_kind: kind,
        enabled: true,
        interval_secs: Number(intervalSecs),
        target_ref: targetRef.trim(),
        priority,
        config_json: cfg,
        alert_on_failure: true,
      });
      setName("");
      setShowForm(false);
      await load();
      onToastRef.current("success", "Scheduled job created");
    } catch (err) {
      onToastRef.current("error", "Invalid job", err instanceof Error ? err.message : String(err));
    }
  };

  const hb = snap?.heartbeat;
  const hbTone =
    hb?.overall_status === "critical"
      ? "border-blocked/40 bg-blocked/10 text-blocked"
      : hb?.overall_status === "degraded"
        ? "border-mismatch/40 bg-mismatch/10 text-mismatch"
        : "border-verified/40 bg-verified/10 text-verified";

  return (
    <div className="space-y-4 rounded-2xl border border-subtle bg-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-accent" />
          <h3 className="text-sm font-semibold text-primary">
            Cron Pollers &amp; Live Heartbeat Engine
          </h3>
          {hb && (
            <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${hbTone}`}>
              {hb.overall_status.toUpperCase()}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handlePulse()}
            disabled={pulsing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-subtle bg-elevated px-3 py-1.5 text-xs font-medium text-primary hover:border-accent/60 disabled:opacity-50"
          >
            <Activity className={`h-3.5 w-3.5 text-accent ${pulsing ? "animate-pulse" : ""}`} />
            {pulsing ? "Pulsing..." : "Pulse Now"}
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Job
          </button>
        </div>
      </div>

      {/* Live Heartbeat KPI strip */}
      {hb && (
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
          <div className="rounded-xl border border-subtle bg-canvas px-3 py-2">
            <div className="text-[10px] uppercase tracking-wide text-muted">Active Jobs</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-primary">{hb.active_jobs_count}</div>
          </div>
          <div className="rounded-xl border border-subtle bg-canvas px-3 py-2">
            <div className="text-[10px] uppercase tracking-wide text-muted">HITL Pending / Overdue</div>
            <div className={`mt-0.5 font-mono text-sm font-bold ${hb.overdue_hitl_count > 0 ? "text-mismatch" : "text-primary"}`}>
              {hb.pending_hitl_count} / {hb.overdue_hitl_count}
            </div>
          </div>
          <div className="rounded-xl border border-subtle bg-canvas px-3 py-2">
            <div className="text-[10px] uppercase tracking-wide text-muted">Audit Ledger</div>
            <div className={`mt-0.5 font-mono text-sm font-bold ${hb.ledger_valid ? "text-verified" : "text-blocked"}`}>
              {hb.ledger_valid ? `OK (${hb.ledger_receipts})` : "TAMPERED"}
            </div>
          </div>
          <div className="rounded-xl border border-subtle bg-canvas px-3 py-2">
            <div className="text-[10px] uppercase tracking-wide text-muted">Enabled MCP / Errors</div>
            <div className={`mt-0.5 font-mono text-sm font-bold ${hb.error_mcp_count > 0 ? "text-mismatch" : "text-primary"}`}>
              {hb.enabled_mcp_count} / {hb.error_mcp_count}
            </div>
          </div>
        </div>
      )}

      {hb && hb.alerts.length > 0 && (
        <div className="space-y-1.5">
          {hb.alerts.map((a) => (
            <div
              key={a.code}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
                a.severity === "critical"
                  ? "border-blocked/40 bg-blocked/10 text-blocked"
                  : "border-mismatch/40 bg-mismatch/10 text-mismatch"
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span className="font-mono text-[10px] font-bold">{a.code}</span>
              <span>{a.message}</span>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="rounded-xl border border-accent/40 bg-canvas p-3.5 space-y-2.5">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Job name (e.g. Poll Gmail)"
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 text-xs text-primary placeholder:text-muted"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 text-xs text-primary"
            >
              <option value="composio_poll">Composio Poll (Gmail/Outlook)</option>
              <option value="custom_prompt">Recurring Worker Task</option>
              <option value="hitl_sla_watch">HITL SLA Watch</option>
              <option value="ledger_integrity_watch">Ledger Integrity Watch</option>
              <option value="mcp_health_watch">MCP Readiness Watch</option>
            </select>
            <input
              type="number"
              min={15}
              max={86400}
              value={intervalSecs}
              onChange={(e) => setIntervalSecs(Number(e.target.value))}
              placeholder="Interval (secs)"
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-xs text-primary"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as "P0" | "P1" | "P2")}
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 text-xs text-primary"
            >
              <option value="P0">P0 Critical</option>
              <option value="P1">P1 High</option>
              <option value="P2">P2 Normal</option>
            </select>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            <input
              value={targetRef}
              onChange={(e) => setTargetRef(e.target.value)}
              placeholder="Target slug (e.g. gmail, outlook, hitl_queue)"
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-xs text-primary"
            />
            <input
              value={promptOrTool}
              onChange={(e) => setPromptOrTool(e.target.value)}
              placeholder={
                kind === "composio_poll"
                  ? "Composio tool (e.g. GMAIL_FETCH_EMAILS)"
                  : "Recurring prompt for autonomous Worker"
              }
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 text-xs text-primary"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-subtle px-3 py-1 text-xs text-muted hover:text-primary"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={!name.trim()}
              className="rounded-lg bg-accent px-3 py-1 text-xs font-medium text-white disabled:opacity-50"
            >
              Save Job
            </button>
          </div>
        </div>
      )}

      {/* Scheduled Jobs List */}
      <div className="space-y-2">
        {(snap?.jobs ?? []).map((job) => {
          const isOk = job.last_status === "ok";
          const isErr = job.last_status === "error";
          return (
            <div
              key={job.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-subtle bg-canvas px-3 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {isOk ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" />
                  ) : isErr ? (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-blocked" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                  <span className="truncate text-xs font-semibold text-primary">{job.name}</span>
                  <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted">
                    {job.job_kind}
                  </span>
                  <span className="rounded bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-info">
                    every {job.interval_secs}s · {job.priority}
                  </span>
                </div>
                {job.last_message && (
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {job.last_message} · runs: {job.run_count} · ingested: {job.items_ingested}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleToggle(job)}
                  className={`rounded border px-2 py-1 text-[10px] font-medium ${
                    job.enabled
                      ? "border-verified/40 bg-verified/10 text-verified"
                      : "border-subtle bg-elevated text-muted"
                  }`}
                >
                  {job.enabled ? "ON" : "OFF"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleRunNow(job)}
                  disabled={runningId === job.id}
                  className="inline-flex items-center gap-1 rounded border border-subtle bg-elevated px-2.5 py-1 text-[10px] font-medium text-primary hover:border-accent/60 disabled:opacity-50"
                >
                  <Play className="h-3 w-3" />
                  {runningId === job.id ? "..." : "Run"}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(job)}
                  className="rounded p-1 text-muted hover:bg-blocked/10 hover:text-blocked"
                  title="Delete job"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
