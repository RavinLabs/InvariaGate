import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CheckCircle2, Loader2, Send, Webhook, XCircle } from "lucide-react";
import { api, type WebhookDeliveryResult } from "../api";
import type { ToastKind } from "./Toast";

interface WebhooksSettingsPanelProps {
  onToast: (kind: ToastKind, title: string, detail?: string) => void;
}

const ALL_EVENTS = [
  { id: "VERIFIED", label: "VERIFIED" },
  { id: "S0_BLOCKED", label: "S0_BLOCKED" },
  { id: "HITL_APPROVED", label: "HITL_APPROVED" },
  { id: "HITL_REJECTED", label: "HITL_REJECTED" }
];

export function WebhooksSettingsPanel({ onToast }: WebhooksSettingsPanelProps) {
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [hasSecret, setHasSecret] = useState(false);
  const [events, setEvents] = useState<string[]>(ALL_EVENTS.map((e) => e.id));
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [lastResult, setLastResult] = useState<WebhookDeliveryResult | null>(null);

  useEffect(() => {
    void api
      .getWebhookConfig()
      .then((cfg) => {
        setEnabled(cfg.enabled);
        setUrl(cfg.url);
        setHasSecret(cfg.has_secret);
        if (cfg.events.length > 0) setEvents(cfg.events);
      })
      .catch(() => {});
  }, []);

  const toggleEvent = (id: string) => {
    setEvents((prev) => (prev.includes(id) ? prev.filter((e) => e !== id) : [...prev, id]));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const saved = await api.saveWebhookConfig({
        enabled,
        url: url.trim(),
        secret: secret.trim() || null,
        events
      });
      setHasSecret(saved.has_secret);
      setSecret("");
      onToast("success", "Webhook Saved", saved.enabled ? "Signed callbacks active" : "Saved (disabled)");
    } catch (err) {
      onToast("error", "Save Failed", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await api.sendTestWebhook();
      setLastResult(res);
      onToast(
        res.ok ? "success" : "error",
        res.ok ? "Webhook Delivered" : "Webhook Failed",
        res.message
      );
    } catch (err) {
      onToast("error", "Webhook Error", String(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSave(e)} className="max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-semibold text-primary">
            <Webhook className="h-3.5 w-3.5 text-violet-400" />
            Signed Outbound Webhooks (HMAC-SHA256)
          </h3>
          <p className="mt-0.5 text-[11px] text-muted">
            Notify Zendesk, Intercom, Slack, or your backend when a run is verified, blocked, or approved/rejected by a human.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => setEnabled((v) => !v)}
          className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
            enabled
              ? "border-emerald-500/35 bg-emerald-500/10 text-primary"
              : "border-subtle bg-panel/60 text-muted"
          }`}
        >
          <span
            className={`relative flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200 ${
              enabled ? "border-emerald-500/60 bg-emerald-500" : "border-subtle bg-elevated"
            }`}
          >
            <motion.span
              layout
              transition={{ type: "spring", stiffness: 520, damping: 32 }}
              className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm ${
                enabled ? "ml-auto" : "mr-auto"
              }`}
            />
          </span>
          <span>{enabled ? "Enabled" : "Disabled"}</span>
        </button>
      </div>

      <div className="space-y-3 rounded-2xl border border-subtle bg-canvas/80 p-4">
        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Callback URL
          </span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://api.company.com/hooks/invariagate"
            className="w-full rounded-xl border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Signing Secret {hasSecret && <span className="text-verified">(configured)</span>}
          </span>
          <input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            placeholder={hasSecret ? "Leave blank to keep existing secret" : "whsec_..."}
            className="w-full rounded-xl border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
          />
        </label>

        <div>
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
            Events
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ALL_EVENTS.map((ev) => {
              const active = events.includes(ev.id);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => toggleEvent(ev.id)}
                  className={`rounded-xl border px-2.5 py-1 font-mono text-[10px] font-medium transition ${
                    active
                      ? "border-accent/50 bg-accent/15 text-accent"
                      : "border-subtle bg-panel text-muted hover:text-primary"
                  }`}
                >
                  {ev.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-verified px-4 py-1.5 text-[11px] font-semibold text-canvas transition hover:bg-verified/90 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Webhook"}
          </button>
          <button
            type="button"
            disabled={testing || !url.trim()}
            onClick={() => void handleTest()}
            className="flex items-center gap-1.5 rounded-xl border border-subtle bg-panel px-3.5 py-1.5 text-[11px] font-medium text-primary transition hover:border-accent/50 disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-3 w-3 animate-spin text-accent" />
            ) : (
              <Send className="h-3 w-3 text-accent" />
            )}
            Send Test Ping
          </button>
        </div>
      </div>

      {lastResult && (
        <div
          className={`rounded-2xl border p-3 text-[11px] ${
            lastResult.ok
              ? "border-verified/30 bg-verified/8 text-primary"
              : "border-mismatch/35 bg-mismatch/8 text-mismatch"
          }`}
        >
          <div className="flex items-center gap-1.5 font-medium">
            {lastResult.ok ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-verified" />
            ) : (
              <XCircle className="h-3.5 w-3.5 text-mismatch" />
            )}
            <span>{lastResult.message}</span>
          </div>
          {lastResult.signature && (
            <div className="mt-1 truncate font-mono text-[10px] text-muted">
              X-InvariaGate-Signature: {lastResult.signature}
            </div>
          )}
        </div>
      )}
    </form>
  );
}
