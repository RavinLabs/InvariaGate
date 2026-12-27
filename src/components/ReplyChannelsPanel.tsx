import { useEffect, useState } from "react";
import { CheckCircle2, Hash, Headphones, Mail, MessageSquare, Save } from "lucide-react";
import { api, type ReplyChannelsConfigMasked } from "../api";

interface Props {
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

export function ReplyChannelsPanel({ onToast }: Props) {
  const [cfg, setCfg] = useState<ReplyChannelsConfigMasked | null>(null);
  const [zdSub, setZdSub] = useState("");
  const [zdEmail, setZdEmail] = useState("");
  const [zdToken, setZdToken] = useState("");
  const [icToken, setIcToken] = useState("");
  const [slackUrl, setSlackUrl] = useState("");
  const [emailUrl, setEmailUrl] = useState("");
  const [emailFrom, setEmailFrom] = useState("");
  const [emailKey, setEmailKey] = useState("");
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const data = await api.getReplyChannelsConfig();
      setCfg(data);
      setZdSub(data.zendesk_subdomain || "");
      setZdEmail(data.zendesk_email || "");
      setEmailUrl(data.email_api_url || "");
      setEmailFrom(data.email_from || "");
    } catch (e) {
      onToast("error", "Failed to load channel credentials", String(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const next = await api.saveReplyChannelsConfig({
        zendesk_subdomain: zdSub,
        zendesk_email: zdEmail,
        zendesk_api_token: zdToken || null,
        intercom_access_token: icToken || null,
        slack_webhook_url: slackUrl || null,
        email_api_url: emailUrl,
        email_from: emailFrom,
        email_api_key: emailKey || null
      });
      setCfg(next);
      setZdToken("");
      setIcToken("");
      setSlackUrl("");
      setEmailKey("");
      onToast("success", "Outbound channel credentials saved locally");
    } catch (e) {
      onToast("error", "Save failed", String(e));
    } finally {
      setSaving(false);
    }
  };

  const StatusPill = ({ ok, hint }: { ok?: boolean; hint?: string }) =>
    ok ? (
      <span className="inline-flex items-center gap-1 rounded-full border border-verified/40 bg-verified/15 px-2 py-0.5 font-mono text-[10px] text-verified">
        <CheckCircle2 className="h-3 w-3" /> {hint || "Configured"}
      </span>
    ) : (
      <span className="rounded-full border border-subtle bg-canvas/50 px-2 py-0.5 font-mono text-[10px] text-muted">
        Not set
      </span>
    );

  return (
    <div className="mt-5 space-y-3 rounded-2xl border border-subtle/80 bg-panel/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-primary">
            Direct Outbound Channel Credentials
          </div>
          <div className="text-[11px] text-muted">
            Saved locally in <code className="font-mono">reply_channels.json</code> (masked in UI, blank keeps existing secret). No env vars required.
          </div>
        </div>
        <button
          onClick={() => void save()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? "Saving..." : "Save Channels"}
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {/* Zendesk */}
        <div className="space-y-2 rounded-xl border border-subtle/70 bg-canvas/40 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
              <Headphones className="h-3.5 w-3.5" /> Zendesk
            </span>
            <StatusPill ok={cfg?.zendesk_has_token && Boolean(cfg?.zendesk_subdomain)} hint={cfg?.zendesk_token_hint} />
          </div>
          <input
            value={zdSub}
            onChange={(e) => setZdSub(e.target.value)}
            placeholder="Subdomain (e.g. acme)"
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            value={zdEmail}
            onChange={(e) => setZdEmail(e.target.value)}
            placeholder="Agent email"
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            type="password"
            value={zdToken}
            onChange={(e) => setZdToken(e.target.value)}
            placeholder={cfg?.zendesk_has_token ? "Leave blank to keep token" : "API Token"}
            className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
        </div>

        {/* Intercom & Slack */}
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-subtle/70 bg-canvas/40 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-sky-400">
                <MessageSquare className="h-3.5 w-3.5" /> Intercom
              </span>
              <StatusPill ok={cfg?.intercom_has_token} hint={cfg?.intercom_token_hint} />
            </div>
            <input
              type="password"
              value={icToken}
              onChange={(e) => setIcToken(e.target.value)}
              placeholder={cfg?.intercom_has_token ? "Leave blank to keep token" : "Access Token"}
              className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-subtle/70 bg-canvas/40 p-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                <Hash className="h-3.5 w-3.5" /> Slack Incoming Webhook
              </span>
              <StatusPill ok={cfg?.slack_has_webhook} hint={cfg?.slack_webhook_hint} />
            </div>
            <input
              type="password"
              value={slackUrl}
              onChange={(e) => setSlackUrl(e.target.value)}
              placeholder={cfg?.slack_has_webhook ? "Leave blank to keep URL" : "https://hooks.slack.com/services/..."}
              className="w-full rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Email HTTPS Relay */}
      <div className="space-y-2 rounded-xl border border-subtle/70 bg-canvas/40 p-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-400">
            <Mail className="h-3.5 w-3.5" /> Email REST API (Resend / SendGrid / Custom HTTPS)
          </span>
          <StatusPill ok={cfg?.email_has_key && Boolean(cfg?.email_api_url)} hint={cfg?.email_key_hint} />
        </div>
        <div className="grid gap-2 md:grid-cols-3">
          <input
            value={emailUrl}
            onChange={(e) => setEmailUrl(e.target.value)}
            placeholder="https://api.resend.com/emails"
            className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            value={emailFrom}
            onChange={(e) => setEmailFrom(e.target.value)}
            placeholder="ops@company.com"
            className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
          <input
            type="password"
            value={emailKey}
            onChange={(e) => setEmailKey(e.target.value)}
            placeholder={cfg?.email_has_key ? "Leave blank to keep key" : "API Key"}
            className="rounded-lg border border-subtle/80 bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
}
