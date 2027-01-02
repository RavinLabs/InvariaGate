import { useEffect, useState } from "react";
import { Eye, Save, Send, ShieldCheck } from "lucide-react";
import { api } from "../api";

interface Props {
  onToast: (kind: "info" | "success" | "error" | "warning", title: string, detail?: string) => void;
}

export function DiagnosticsPanel({ onToast }: Props) {
  const [optIn, setOptIn] = useState(false);
  const [endpointUrl, setEndpointUrl] = useState("");
  const [installId, setInstallId] = useState("");
  const [preview, setPreview] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api
      .diagnosticsGetConfig()
      .then((cfg) => {
        setOptIn(cfg.opt_in);
        setEndpointUrl(cfg.endpoint_url);
        setInstallId(cfg.install_id);
      })
      .catch(() => {});
  }, []);

  const handleSave = async () => {
    setBusy(true);
    try {
      const saved = await api.diagnosticsSaveConfig(optIn, endpointUrl);
      setOptIn(saved.opt_in);
      setEndpointUrl(saved.endpoint_url);
      onToast(
        "success",
        "Diagnostics Settings Saved",
        saved.opt_in ? "Opt-in enabled (redacted failure metadata only)." : "Opt-in OFF (100% local)."
      );
    } catch (err) {
      onToast("error", "Invalid Diagnostics Config", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    try {
      const rep = await api.diagnosticsPreviewReport();
      setPreview(rep);
    } catch (err) {
      onToast("error", "Preview Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    setBusy(true);
    try {
      const res = await api.diagnosticsSendReport();
      onToast(res.sent ? "success" : "info", res.sent ? "Report Sent" : "Not Sent", res.message);
    } catch (err) {
      onToast("error", "Send Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-subtle bg-canvas p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-primary">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            Privacy-First Failure Diagnostics (Opt-In)
          </div>
          <p className="mt-1 text-[11px] text-muted">
            OFF by default. When enabled, sends only strictly allow-listed failure metadata (no prompts, emails, API keys, or company DB rows).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOptIn((v) => !v)}
          className={`rounded-full border px-3 py-1 font-mono text-[10px] font-bold transition ${
            optIn
              ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
              : "border-subtle bg-elevated text-muted"
          }`}
        >
          {optIn ? "OPT-IN: ON" : "OPT-IN: OFF"}
        </button>
      </div>

      <div className="mt-3 space-y-2">
        <label className="block font-mono text-[10px] uppercase tracking-wider text-muted">
          HTTPS Failure Report Endpoint (optional)
        </label>
        <input
          type="text"
          value={endpointUrl}
          onChange={(e) => setEndpointUrl(e.target.value)}
          placeholder="https://api.your-domain.com/v1/failure-reports"
          className="w-full rounded-lg border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
        />
        {installId && (
          <div className="font-mono text-[9.5px] text-muted">
            Anonymous Install ID: <span className="text-primary">{installId}</span>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          Save Settings
        </button>
        <button
          type="button"
          onClick={() => void handlePreview()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-1.5 text-[11px] font-semibold text-primary transition hover:border-accent disabled:opacity-50"
        >
          <Eye className="h-3.5 w-3.5" />
          Preview Redacted Payload
        </button>
        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={busy || !optIn || !endpointUrl.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/15 px-3 py-1.5 text-[11px] font-semibold text-accent transition hover:bg-accent/25 disabled:opacity-45"
        >
          <Send className="h-3.5 w-3.5" />
          Send Failure Report
        </button>
      </div>

      {preview && (
        <pre className="mt-3 max-h-48 overflow-auto rounded-lg border border-subtle bg-panel p-2.5 font-mono text-[10px] text-primary/90">
          {JSON.stringify(preview, null, 2)}
        </pre>
      )}
    </div>
  );
}
