import { useEffect, useState } from "react";
import { Check, Copy, Inbox, Send, Trash2 } from "lucide-react";
import { api, type InboundEvent } from "../api";

const BASE = "http://127.0.0.1:8787";

const CHANNELS = [
  { id: "api", label: "Universal API", desc: "Custom backends, Zapier, n8n" },
  { id: "zendesk", label: "Zendesk", desc: "Ticket webhook payloads" },
  { id: "intercom", label: "Intercom", desc: "Conversation webhook events" },
  { id: "slack", label: "Slack", desc: "Events API + url_verification" },
  { id: "email", label: "Email Relay", desc: "Resend / SendGrid / Mailgun JSON" },
  { id: "stripe", label: "Stripe", desc: "Dispute & refund events (auto P0)" },
  { id: "shopify", label: "Shopify", desc: "Order & refund webhooks" }
] as const;

interface InboundGatewayPanelProps {
  onToast?: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

export function InboundGatewayPanel({ onToast }: InboundGatewayPanelProps) {
  const [recent, setRecent] = useState<InboundEvent[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testChannel, setTestChannel] = useState("zendesk");
  const [testTenant, setTestTenant] = useState("acme_corp");
  const [testEmail, setTestEmail] = useState("maya@acme.com");
  const [testMsg, setTestMsg] = useState(
    "Issue a $40 credit for order ord_1004 and close ticket tkt_2004"
  );
  const [sending, setSending] = useState(false);

  const loadRecent = () => {
    api
      .listInboundEvents(12)
      .then((rows) => setRecent(rows))
      .catch(() => {});
  };

  useEffect(() => {
    loadRecent();
  }, []);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
      onToast?.("info", "Copied to clipboard");
    });
  };

  const sendLiveEvent = async () => {
    if (!testMsg.trim() || sending) return;
    setSending(true);
    try {
      const res = await api.submitInboundEvent(testChannel, {
        tenant_id: testTenant.trim() || "default",
        channel: testChannel,
        thread_id: `tkt_${Date.now().toString().slice(-5)}`,
        sender: {
          email: testEmail.trim() || "customer@example.com",
          verified_user: true
        },
        message: testMsg.trim()
      });
      onToast?.(
        "success",
        `Accepted (${res.priority})`,
        `${res.channel} · ${res.job_id} queued automatically`
      );
      loadRecent();
    } catch (e) {
      onToast?.("error", "Ingest failed", String(e));
    } finally {
      setSending(false);
    }
  };

  const curlSample = `curl -X POST ${BASE}/api/v1/ingest/${testChannel} \\
  -H "Content-Type: application/json" \\
  -d '{"tenant_id":"${testTenant}","channel":"${testChannel}","sender":{"email":"${testEmail}","verified_user":true},"message":"${testMsg.replace(/"/g, '\\"')}"}'`;

  return (
    <div className="glass-card space-y-3 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-info/35 bg-info/12 text-info">
            <Inbox className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="text-xs font-bold text-primary">
              Real Inbound Webhook Gateway (Multi-Platform)
            </div>
            <div className="text-[10px] text-muted">
              Every POST lands in inbound_events.db and auto-enqueues into Queue &amp; Workers via SSE.
            </div>
          </div>
        </div>
        {recent.length > 0 && (
          <button
            type="button"
            onClick={() => {
              void api.clearInboundEvents().then(() => {
                setRecent([]);
                onToast?.("info", "Cleared inbound history");
              });
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-mismatch/35 bg-mismatch/10 px-2 py-1 text-[10px] font-semibold text-mismatch hover:bg-mismatch/20"
          >
            <Trash2 className="h-3 w-3" /> Clear
          </button>
        )}
      </div>

      {/* Platform Webhook URLs */}
      <div className="grid gap-1.5 sm:grid-cols-2">
        {CHANNELS.map((ch) => {
          const url = `${BASE}/api/v1/ingest/${ch.id}`;
          const isCopied = copiedId === ch.id;
          return (
            <div
              key={ch.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-subtle/80 bg-canvas/65 px-2.5 py-1.5"
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-primary">{ch.label}</div>
                <div className="truncate font-mono text-[9px] text-muted">{url}</div>
              </div>
              <button
                type="button"
                onClick={() => copyText(ch.id, url)}
                className="shrink-0 rounded-lg border border-subtle bg-panel p-1.5 text-muted transition hover:border-accent hover:text-primary"
                title="Copy webhook URL"
              >
                {isCopied ? <Check className="h-3 w-3 text-verified" /> : <Copy className="h-3 w-3" />}
              </button>
            </div>
          );
        })}
      </div>

      {/* Live Sender + Copy curl */}
      <div className="space-y-2 rounded-xl border border-subtle/80 bg-canvas/55 p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            value={testChannel}
            onChange={(e) => setTestChannel(e.target.value)}
            placeholder="channel (zendesk/slack/...)"
            className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
          />
          <input
            value={testTenant}
            onChange={(e) => setTestTenant(e.target.value)}
            placeholder="tenant_id"
            className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
          />
          <input
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="sender email"
            className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
          />
        </div>
        <div className="flex gap-2">
          <input
            value={testMsg}
            onChange={(e) => setTestMsg(e.target.value)}
            placeholder="Real customer message..."
            className="min-w-0 flex-1 rounded-lg border border-subtle bg-panel px-2.5 py-1.5 text-[11px] text-primary outline-none focus:border-accent"
          />
          <button
            type="button"
            disabled={sending}
            onClick={() => void sendLiveEvent()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[11px] font-semibold text-white transition hover:brightness-95 disabled:opacity-50"
          >
            <Send className="h-3 w-3" /> {sending ? "Sending..." : "Send Ingest"}
          </button>
        </div>
        <div className="relative rounded-lg border border-subtle/70 bg-panel/80 p-2">
          <button
            type="button"
            onClick={() => copyText("curl", curlSample)}
            className="absolute right-2 top-2 rounded border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9px] text-muted hover:text-primary"
          >
            {copiedId === "curl" ? "Copied" : "Copy curl"}
          </button>
          <pre className="overflow-x-auto pr-16 font-mono text-[9.5px] text-primary/85">
            {curlSample}
          </pre>
        </div>
      </div>

      {/* Persisted Inbound Log */}
      {recent.length > 0 && (
        <div className="space-y-1">
          <div className="font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
            Recent Inbound Events ({recent.length})
          </div>
          <div className="max-h-36 space-y-1 overflow-y-auto pr-1">
            {recent.map((ev) => (
              <div
                key={ev.job_id}
                className="flex items-center justify-between gap-2 rounded-lg border border-subtle/70 bg-panel/70 px-2.5 py-1.5 text-[10px]"
              >
                <div className="min-w-0 truncate">
                  <span className="rounded border border-subtle bg-canvas px-1 py-0.5 font-mono text-[8.5px] font-bold uppercase text-info">
                    {ev.channel}
                  </span>
                  <span className="mx-1.5 font-mono text-[9px] text-muted">{ev.priority}</span>
                  <span className="text-primary">{ev.message}</span>
                </div>
                <span className="shrink-0 font-mono text-[9px] text-muted">
                  {ev.sender_email ?? ev.tenant_id}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
