import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  History,
  Mail,
  Paperclip,
  Printer,
  Search,
  Send,
  ShieldAlert,
  UserCheck,
  X,
  XCircle
} from "lucide-react";
import { api } from "../api";
import { CaseAnalyticsStrip } from "./CaseAnalyticsStrip";
import type { TraceDetail, TraceSummary } from "../types";
import type { ToastKind } from "./Toast";

interface HistoryReviewPageProps {
  traces: TraceSummary[];
  onToast: (kind: ToastKind, title: string, detail?: string) => void;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function csvEscape(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

export function HistoryReviewPage({ traces, onToast }: HistoryReviewPageProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"ALL" | "VERIFIED" | "BLOCKED" | "MISMATCH">("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(traces[0]?.trace_id ?? null);
  const [detail, setDetail] = useState<TraceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [reviewerName, setReviewerName] = useState(() => {
    try {
      return localStorage.getItem("invariagate:reviewer-name") || "";
    } catch {
      return "";
    }
  });
  const [replyDraft, setReplyDraft] = useState("");
  const [deliveryChannel, setDeliveryChannel] = useState<
    "WEBHOOK" | "ZENDESK" | "INTERCOM" | "SLACK" | "EMAIL" | "IN_APP"
  >("WEBHOOK");
  const [showRawJson, setShowRawJson] = useState(false);
  const [savedReportHash, setSavedReportHash] = useState<string | null>(null);
  const [savingReport, setSavingReport] = useState(false);
  const [sendingWebhook, setSendingWebhook] = useState(false);

  // Local customer evidence file preview (PDF, image, JSON, CSV, TXT, MD)
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [attachment, setAttachment] = useState<{
    name: string;
    type: string;
    url?: string;
    text?: string;
  } | null>(null);

  useEffect(() => {
    if (!selectedId && traces.length > 0) {
      setSelectedId(traces[0].trace_id);
    }
  }, [traces, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    void api
      .getTraceDetail(selectedId)
      .then(async (d) => {
        setDetail(d);
        const t = d.trace;
        const autoLine =
          t.verdict === "VERIFIED"
            ? `[${t.verdict}] Workflow completed and verified (${t.mode}, chaos=${t.chaos_mode}, trace=${t.trace_id}).`
            : `[${t.verdict}] Action held for human review prior to execution (${t.mode}, chaos=${t.chaos_mode}, trace=${t.trace_id}).`;
        try {
          const saved = await api.getClosingReport(t.trace_id);
          if (saved) {
            setReplyDraft(saved.customer_reply);
            if (saved.reviewer_name) setReviewerName(saved.reviewer_name);
            if (saved.disposition.includes(":")) {
              const ch = saved.disposition.split(":")[1] as typeof deliveryChannel;
              if (["WEBHOOK", "ZENDESK", "INTERCOM", "SLACK", "EMAIL", "IN_APP"].includes(ch)) {
                setDeliveryChannel(ch);
              }
            }
            setSavedReportHash(saved.report_sha256);
            return;
          }
        } catch {
          // ignore if unavailable outside Tauri
        }
        setSavedReportHash(null);
        setReplyDraft(autoLine);
      })
      .catch(() => setDetail(null))
      .finally(() => setLoading(false));
  }, [selectedId]);

  useEffect(() => {
    return () => {
      if (attachment?.url) URL.revokeObjectURL(attachment.url);
    };
  }, [attachment]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return traces.filter((t) => {
      if (filter === "VERIFIED" && t.verdict !== "VERIFIED") return false;
      if (
        filter === "BLOCKED" &&
        t.verdict !== "S0_BLOCKED" &&
        t.verdict !== "SILENT_SUCCESS_BLOCKED"
      )
        return false;
      if (
        filter === "MISMATCH" &&
        !t.verdict.includes("MISMATCH") &&
        t.verdict !== "BASELINE_FALSE_SUCCESS"
      )
        return false;
      if (!q) return true;
      return (
        t.trace_id.toLowerCase().includes(q) ||
        t.user_request.toLowerCase().includes(q) ||
        t.verdict.toLowerCase().includes(q)
      );
    });
  }, [traces, query, filter]);

  const saveReviewer = (val: string) => {
    setReviewerName(val);
    try {
      localStorage.setItem("invariagate:reviewer-name", val);
    } catch {
      // ignore storage errors
    }
  };

  const handleAttach = (file: File) => {
    if (attachment?.url) URL.revokeObjectURL(attachment.url);
    const lower = file.name.toLowerCase();
    if (file.type.startsWith("image/") || lower.endsWith(".pdf")) {
      setAttachment({ name: file.name, type: file.type || "application/pdf", url: URL.createObjectURL(file) });
    } else {
      void file.text().then((text) => {
        setAttachment({ name: file.name, type: file.type || "text/plain", text: text.slice(0, 12000) });
      });
    }
  };

  const exportMarkdown = () => {
    if (!detail) return;
    const t = detail.trace;
    const md = [
      `# InvariaGate Case Audit Report: ${t.trace_id}`,
      "",
      `- **Verdict:** \`${t.verdict}\``,
      `- **Mode:** \`${t.mode}\` | **Provider:** \`${t.provider}\` | **Chaos:** \`${t.chaos_mode}\``,
      `- **Verify Latency:** \`${t.verify_latency_ms}ms\` | **Total Latency:** \`${t.total_latency_ms}ms\``,
      `- **Assigned Reviewer:** ${reviewerName || "(unassigned)"}`,
      `- **Delivery Channel:** \`${deliveryChannel}\``,
      `- **Request:** ${t.user_request}`,
      "",
      "## Outbound Customer Reply Draft",
      "",
      replyDraft,
      "",
      "## Trace Waterfall Spans",
      "",
      "| Step | Span | Status | Duration (ms) |",
      "| --- | --- | --- | --- |",
      ...detail.spans.map(
        (s) => `| #${s.step_order} | \`${s.span_name}\` | \`${s.status}\` | \`${s.latency_ms}\` |`
      ),
      ""
    ].join("\n");
    downloadBlob(md, `invariagate-${t.trace_id}.md`, "text/markdown;charset=utf-8");
    onToast("success", "Exported Markdown", `invariagate-${t.trace_id}.md`);
  };

  const exportJson = () => {
    if (!detail) return;
    const payload = {
      exported_at_utc: new Date().toISOString(),
      assigned_reviewer: reviewerName || null,
      delivery_channel: deliveryChannel,
      outbound_reply_draft: replyDraft,
      trace_detail: detail
    };
    downloadBlob(
      JSON.stringify(payload, null, 2),
      `invariagate-${detail.trace.trace_id}.json`,
      "application/json"
    );
    onToast("success", "Exported JSON", `invariagate-${detail.trace.trace_id}.json`);
  };

  const exportCsv = () => {
    if (!detail) return;
    const t = detail.trace;
    const header = [
      "trace_id",
      "step_order",
      "span_name",
      "status",
      "latency_ms",
      "verdict",
      "mode",
      "chaos_mode",
      "reviewer"
    ].join(",");
    const rows = detail.spans.map((s) =>
      [
        csvEscape(t.trace_id),
        s.step_order,
        csvEscape(s.span_name),
        csvEscape(s.status),
        s.latency_ms,
        csvEscape(t.verdict),
        csvEscape(t.mode),
        csvEscape(t.chaos_mode),
        csvEscape(reviewerName)
      ].join(",")
    );
    downloadBlob([header, ...rows].join("\n"), `invariagate-${t.trace_id}.csv`, "text/csv;charset=utf-8");
    onToast("success", "Exported CSV", `invariagate-${t.trace_id}.csv`);
  };

  const exportPdfPrint = () => {
    if (!detail) return;
    const t = detail.trace;
    const w = window.open("", "_blank", "width=880,height=720");
    if (!w) {
      onToast("error", "Popup blocked", "Allow popups to print/save PDF report.");
      return;
    }
    const spanRows = detail.spans
      .map(
        (s) =>
          `<tr><td>#${s.step_order}</td><td>${s.span_name}</td><td>${s.status}</td><td>${s.latency_ms}ms</td></tr>`
      )
      .join("");
    w.document.write(`<!doctype html><html><head><title>InvariaGate ${t.trace_id}</title>
      <style>
        body{font-family:system-ui,-apple-system,sans-serif;padding:32px;color:#111}
        h1{margin:0 0 8px;font-size:20px}
        .meta{font-size:12px;color:#555;margin-bottom:20px}
        .box{border:1px solid #ddd;border-radius:10px;padding:12px 16px;margin-bottom:16px}
        table{width:100%;border-collapse:collapse;font-size:12px}
        th,td{border:1px solid #e5e7eb;padding:8px;text-align:left}
        th{background:#f8fafc}
      </style></head><body>
      <h1>InvariaGate Verification &amp; Closing Report</h1>
      <div class="meta">Trace: ${t.trace_id} | Verdict: <strong>${t.verdict}</strong> | Mode: ${t.mode} | Chaos: ${t.chaos_mode} | Reviewer: ${reviewerName || "Unassigned"}</div>
      <div class="box"><strong>Customer Request:</strong><p>${t.user_request}</p></div>
      <div class="box"><strong>Customer Reply Draft:</strong><p>${replyDraft}</p></div>
      <h3>Execution Trace Waterfall</h3>
      <table><thead><tr><th>Step</th><th>Span</th><th>Status</th><th>Duration</th></tr></thead><tbody>${spanRows}</tbody></table>
      </body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  const shareEmail = () => {
    if (!detail) return;
    const t = detail.trace;
    const subject = encodeURIComponent(`[InvariaGate] ${t.verdict} - ${t.trace_id}`);
    const body = encodeURIComponent(
      `Trace ID: ${t.trace_id}\nVerdict: ${t.verdict}\nMode: ${t.mode}\nChaos: ${t.chaos_mode}\nReviewer: ${reviewerName || "Unassigned"}\n\nRequest:\n${t.user_request}\n\nCustomer Reply:\n${replyDraft}`
    );
    window.open(`mailto:?subject=${subject}&body=${body}`, "_blank");
  };

  const sendReplyWebhook = async () => {
    if (!detail) return;
    setSendingWebhook(true);
    try {
      const chMap: Record<typeof deliveryChannel, string> = {
        WEBHOOK: "webhook",
        ZENDESK: "zendesk",
        INTERCOM: "intercom",
        SLACK: "slack",
        EMAIL: "email_api",
        IN_APP: "in_app"
      };
      const res = await api.composeAndSendReply({
        facts: {
          trace_id: detail.trace.trace_id,
          verdict: detail.trace.verdict,
          summary: detail.trace.claimed_summary || detail.trace.user_request,
          receipt_hash: detail.trace.trace_id,
          reviewer_note: reviewerName ? `Reviewed by ${reviewerName}` : null,
          source_channel: chMap[deliveryChannel]
        },
        preferred_channel: chMap[deliveryChannel],
        custom_message: replyDraft.trim() || null,
        use_llm_draft: !replyDraft.trim(),
        event_type: detail.trace.verdict
      });
      if (res.message && !replyDraft.trim()) setReplyDraft(res.message);
      onToast(
        res.delivery_ok ? "success" : "error",
        res.delivery_ok
          ? `Dispatched via ${res.channel_used}`
          : `Dispatch failed (${res.channel_used})`,
        `${res.detail} · ${res.draft_source} · #${res.message_sha256.slice(0, 8)}`
      );
    } catch (err) {
      onToast("error", "Dispatch Error", String(err));
    } finally {
      setSendingWebhook(false);
    }
  };

  const maxSpanMs = Math.max(
    1,
    ...(detail?.spans.map((s) => Math.max(1, s.latency_ms)) ?? [1])
  );

  return (
    <div className="flex min-h-0 flex-1 gap-2.5 overflow-hidden p-2.5">
      {/* Left Case List */}
      <aside className="flex min-h-0 w-[268px] shrink-0 flex-col overflow-hidden rounded-2xl border border-subtle/80 bg-panel/75 shadow-sm">
        <div className="border-b border-subtle/70 p-2.5">
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
              <History className="h-3.5 w-3.5 text-sky-400" /> Case History
            </span>
            <span className="rounded-md border border-subtle bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted">
              {filtered.length}/{traces.length}
            </span>
          </div>
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3 w-3 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search trace or request..."
              className="w-full rounded-xl border border-subtle bg-canvas py-1.5 pl-7 pr-2.5 text-[11px] text-primary outline-none focus:border-accent"
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            {(["ALL", "VERIFIED", "BLOCKED", "MISMATCH"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-lg border px-1.5 py-0.5 text-[9px] font-semibold transition ${
                  filter === f
                    ? "border-accent/50 bg-accent/15 text-accent"
                    : "border-subtle bg-panel text-muted hover:text-primary"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {filtered.length === 0 ? (
            <div className="px-2 py-8 text-center text-[11px] text-muted">
              No recorded cases yet. Run a scenario in Queue &amp; Workers.
            </div>
          ) : (
            filtered.map((t) => {
              const active = selectedId === t.trace_id;
              return (
                <button
                  key={t.trace_id}
                  type="button"
                  onClick={() => setSelectedId(t.trace_id)}
                  className={`w-full rounded-xl border px-2.5 py-2 text-left transition ${
                    active
                      ? "border-accent/50 bg-accent/10 text-primary"
                      : "border-subtle/70 bg-canvas/55 text-primary hover:border-accent/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-mono text-[9px] text-muted">
                      {t.trace_id.slice(0, 14)}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1 py-0.5 font-mono text-[8px] font-semibold ${
                        t.verdict === "VERIFIED"
                          ? "bg-verified/15 text-verified"
                          : t.verdict === "S0_BLOCKED"
                            ? "bg-blocked/15 text-blocked"
                            : "bg-mismatch/15 text-mismatch"
                      }`}
                    >
                      {t.verdict === "VERIFIED" ? "OK" : t.verdict === "S0_BLOCKED" ? "BLK" : "HOLD"}
                    </span>
                  </div>
                  <div className="mt-1 line-clamp-2 text-[11px] font-medium leading-snug">
                    {t.user_request}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Full Case Review, Gantt, Reply & Export Pane */}
      <section className="min-h-0 min-w-0 flex-1 overflow-y-auto rounded-2xl border border-subtle/80 bg-panel/65 p-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-muted">
            Loading case audit detail...
          </div>
        ) : !detail ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-muted">
            <History className="mb-2 h-8 w-8 opacity-40" />
            Select a case from the left list to inspect its full trace, reply draft, and audit exports.
          </div>
        ) : (
          <div className="mx-auto max-w-4xl space-y-4">
            {/* Case Header & Verdict Banner */}
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-subtle bg-canvas/75 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] font-semibold ${
                      detail.trace.verdict === "VERIFIED"
                        ? "bg-verified/15 text-verified"
                        : detail.trace.verdict === "S0_BLOCKED"
                          ? "bg-blocked/15 text-blocked"
                          : "bg-mismatch/15 text-mismatch"
                    }`}
                  >
                    {detail.trace.verdict === "VERIFIED" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : detail.trace.verdict === "S0_BLOCKED" ? (
                      <ShieldAlert className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {detail.trace.verdict}
                  </span>
                  <span className="font-mono text-[10px] text-muted">{detail.trace.trace_id}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
                    <Clock className="h-3 w-3" /> {detail.trace.verify_latency_ms}ms verify
                  </span>
                </div>
                <p className="mt-2 text-xs font-medium text-primary">{detail.trace.user_request}</p>
                <div className="mt-1 font-mono text-[10px] text-muted">
                  Mode: {detail.trace.mode} · Provider: {detail.trace.provider} · Chaos: {detail.trace.chaos_mode}
                </div>
              </div>

              {/* Reviewer Sign-off */}
              <label className="flex shrink-0 items-center gap-1.5 rounded-xl border border-subtle bg-panel px-2.5 py-1.5 text-[11px]">
                <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                <input
                  value={reviewerName}
                  onChange={(e) => saveReviewer(e.target.value)}
                  placeholder="Reviewer name / ID"
                  className="w-36 bg-transparent text-[11px] text-primary outline-none placeholder:text-muted"
                />
              </label>
            </div>

            {/* Export & Share Bar */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Download className="h-3 w-3" /> Export
              </span>
              <button
                type="button"
                onClick={exportMarkdown}
                className="flex items-center gap-1 rounded-xl border border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-primary hover:border-accent/50"
              >
                <FileText className="h-3 w-3 text-sky-400" /> Markdown
              </button>
              <button
                type="button"
                onClick={exportJson}
                className="flex items-center gap-1 rounded-xl border border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-primary hover:border-accent/50"
              >
                <FileJson className="h-3 w-3 text-amber-400" /> JSON
              </button>
              <button
                type="button"
                onClick={exportCsv}
                className="flex items-center gap-1 rounded-xl border border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-primary hover:border-accent/50"
              >
                <FileSpreadsheet className="h-3 w-3 text-emerald-400" /> CSV / Excel
              </button>
              <button
                type="button"
                onClick={exportPdfPrint}
                className="flex items-center gap-1 rounded-xl border border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-primary hover:border-accent/50"
              >
                <Printer className="h-3 w-3 text-violet-400" /> Rich PDF
              </button>
              <button
                type="button"
                onClick={shareEmail}
                className="flex items-center gap-1 rounded-xl border border-subtle bg-canvas px-2.5 py-1 text-[11px] font-medium text-primary hover:border-accent/50"
              >
                <Mail className="h-3 w-3 text-rose-400" /> Email
              </button>
            </div>

            {/* Visual Analytics, Risk Heatmap & Grounded Pipeline */}
            <CaseAnalyticsStrip traces={traces} detail={detail} />

            {/* Closing Output & Outbound Customer Reply */}
            <div className="rounded-2xl border border-subtle bg-canvas/75 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-primary">
                  Final Audit Summary &amp; Outbound Delivery
                </span>
                <span
                  className={`rounded-md px-2 py-0.5 font-mono text-[9px] font-semibold ${
                    detail.trace.verdict === "VERIFIED"
                      ? "bg-verified/15 text-verified"
                      : "bg-amber-500/15 text-amber-400"
                  }`}
                >
                  {detail.trace.verdict === "VERIFIED"
                    ? `AUTO-REPLY VIA ${deliveryChannel}`
                    : `HOLD UNTIL APPROVED · ${deliveryChannel}`}
                </span>
              </div>

              {/* Delivery Channel Pills */}
              <div className="mb-2.5 flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[9px] font-semibold uppercase tracking-wider text-muted">
                  Sent Via:
                </span>
                {(["WEBHOOK", "ZENDESK", "INTERCOM", "SLACK", "EMAIL", "IN_APP"] as const).map(
                  (ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setDeliveryChannel(ch)}
                      className={`rounded-lg border px-2 py-0.5 font-mono text-[9px] font-semibold transition ${
                        deliveryChannel === ch
                          ? "border-accent/50 bg-accent/15 text-accent"
                          : "border-subtle bg-panel text-muted hover:text-primary"
                      }`}
                    >
                      {ch}
                    </button>
                  )
                )}
              </div>

              <textarea
                rows={3}
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                className="w-full resize-none rounded-xl border border-subtle bg-panel p-2.5 text-xs text-primary outline-none focus:border-accent"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] text-muted">
                  {savedReportHash ? (
                    <span className="font-mono text-verified">
                      Saved in SQLite via {deliveryChannel} · #{savedReportHash.slice(0, 10)}
                    </span>
                  ) : (
                    `Dispatches signed HMAC-SHA256 payload configured for ${deliveryChannel}.`
                  )}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={savingReport}
                    onClick={() => {
                      if (!detail) return;
                      setSavingReport(true);
                      const baseDisp =
                        detail.trace.verdict === "VERIFIED"
                          ? "AUTO_REPLIED"
                          : "HUMAN_REVIEWED";
                      void api
                        .saveClosingReport({
                          traceId: detail.trace.trace_id,
                          customerReply: replyDraft,
                          reviewerName: reviewerName || "unassigned",
                          disposition: `${baseDisp}:${deliveryChannel}`
                        })
                        .then((r) => {
                          setSavedReportHash(r.report_sha256);
                          onToast("success", "Saved Closing Report", `${deliveryChannel} · #${r.report_sha256.slice(0, 8)}`);
                        })
                        .catch((err) => onToast("error", "Save Failed", String(err)))
                        .finally(() => setSavingReport(false));
                    }}
                    className="rounded-xl border border-verified/40 bg-verified/12 px-3 py-1 text-[11px] font-semibold text-verified hover:bg-verified/20 disabled:opacity-50"
                  >
                    {savingReport ? "Saving..." : "Save Report to DB"}
                  </button>
                  <button
                    type="button"
                    disabled={sendingWebhook}
                    onClick={() => void sendReplyWebhook()}
                    className="orange-cta flex h-7 shrink-0 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold disabled:opacity-50"
                  >
                    <Send className="h-3 w-3" /> {sendingWebhook ? "Sending..." : `Dispatch (${deliveryChannel})`}
                  </button>
                </div>
              </div>
            </div>

            {/* Trace Waterfall Gantt Chart */}
            <div className="rounded-2xl border border-subtle bg-canvas/75 p-4">
              <div className="mb-2.5 text-[11px] font-semibold text-primary">
                Trace Waterfall Gantt Chart ({detail.spans.length} spans)
              </div>
              <div className="space-y-2">
                {detail.spans.map((s) => {
                  const pct = Math.max(4, Math.round((Math.max(1, s.latency_ms) / maxSpanMs) * 100));
                  const isOk = s.status.toUpperCase() === "OK";
                  return (
                    <div key={s.span_id} className="grid grid-cols-12 items-center gap-2 text-[10px]">
                      <div className="col-span-4 truncate font-mono text-primary">
                        #{s.step_order} {s.span_name}
                      </div>
                      <div className="col-span-6 h-4 overflow-hidden rounded-lg bg-elevated">
                        <div
                          style={{ width: `${pct}%` }}
                          className={`h-full rounded-lg transition-all ${
                            isOk ? "bg-verified/75" : "bg-mismatch/80"
                          }`}
                        />
                      </div>
                      <div className="col-span-2 text-right font-mono text-muted">
                        {s.latency_ms}ms
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Grounded Context Snapshot & Policy Citation + API Calls */}
            {(detail.context_snapshot || detail.api_calls.length > 0) && (
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                {detail.context_snapshot && (
                  <div className="rounded-2xl border border-subtle bg-canvas/75 p-3.5">
                    <div className="mb-2 flex items-center justify-between text-[10px]">
                      <span className="font-semibold uppercase tracking-wider text-muted">
                        Policy &amp; Grounded Context Proof
                      </span>
                      <span className="font-mono text-verified">
                        v{detail.context_snapshot.policy_version}
                      </span>
                    </div>
                    <div className="space-y-1 font-mono text-[10px] text-muted">
                      <div className="truncate">
                        policy_hash: <span className="text-primary">{detail.context_snapshot.policy_hash.slice(0, 20)}...</span>
                      </div>
                      <div>
                        context_chars: <span className="text-primary">{detail.context_snapshot.context_chars}</span>
                      </div>
                    </div>
                    <pre className="mt-2 max-h-36 overflow-auto rounded-xl border border-subtle bg-panel p-2 font-mono text-[9px] text-primary/90">
                      {detail.context_snapshot.entity_state_json}
                    </pre>
                  </div>
                )}

                {detail.api_calls.length > 0 && (
                  <div className="rounded-2xl border border-subtle bg-canvas/75 p-3.5">
                    <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      Recorded API / Tool Calls ({detail.api_calls.length})
                    </div>
                    <div className="max-h-44 space-y-1.5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                      {detail.api_calls.map((c, idx) => (
                        <div
                          key={c.id ?? idx}
                          className="rounded-xl border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[10px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-primary">
                              {c.provider}
                            </span>
                            <span className="shrink-0 text-[9px] text-muted">
                              {c.latency_ms}ms
                            </span>
                          </div>
                          <div className="truncate text-[9px] text-muted">
                            {c.endpoint_or_cmd}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Customer Evidence File Preview (PDF, Images, CSV, JSON, TXT, MD) */}
            <div className="rounded-2xl border border-subtle bg-canvas/75 p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
                  <Paperclip className="h-3.5 w-3.5 text-sky-400" /> Evidence File Preview (PDF, Image, CSV, JSON, Text)
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.csv,.json,.txt,.md"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleAttach(f);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="rounded-xl border border-subtle bg-panel px-2.5 py-1 text-[10px] font-medium text-primary hover:border-accent/50"
                  >
                    Attach &amp; Preview
                  </button>
                  {attachment && (
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      className="rounded-lg p-1 text-muted hover:text-primary"
                      aria-label="Remove preview"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {!attachment ? (
                <div className="rounded-xl border border-dashed border-subtle p-3 text-center text-[11px] text-muted">
                  Attach a customer screenshot, invoice PDF, CSV, or JSON payload to inspect inline.
                </div>
              ) : attachment.url && attachment.type.startsWith("image/") ? (
                <img
                  src={attachment.url}
                  alt={attachment.name}
                  className="max-h-72 rounded-xl border border-subtle object-contain"
                />
              ) : attachment.url ? (
                <iframe
                  title={attachment.name}
                  src={attachment.url}
                  className="h-72 w-full rounded-xl border border-subtle bg-white"
                />
              ) : (
                <pre className="max-h-60 overflow-auto rounded-xl border border-subtle bg-panel p-2.5 font-mono text-[10px] text-primary">
                  {attachment.text}
                </pre>
              )}
            </div>

            {/* Expandable Full Technical Audit JSON */}
            <div className="rounded-2xl border border-subtle bg-canvas/75 p-4">
              <button
                type="button"
                onClick={() => setShowRawJson((v) => !v)}
                className="flex w-full items-center justify-between text-left text-[11px] font-semibold text-primary"
              >
                <span>Full Technical Audit JSON (Trace, Spans, Context &amp; API Calls)</span>
                <span className="rounded-lg border border-subtle bg-panel px-2 py-0.5 font-mono text-[9px] text-muted">
                  {showRawJson ? "Collapse" : "Expand"}
                </span>
              </button>
              {showRawJson && (
                <pre className="mt-2.5 max-h-80 overflow-auto rounded-xl border border-subtle bg-panel p-3 font-mono text-[10px] text-primary/90">
                  {JSON.stringify(detail, null, 2)}
                </pre>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
