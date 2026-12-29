import { useEffect, useState } from "react";
import { Check, Copy, Inbox, Plus, RefreshCw, Send, Trash2 } from "lucide-react";
import { api, type InboundEvent, type InboundSource } from "../api";

const BASE = "http://127.0.0.1:8787";

const BUILTIN_CHANNELS = [
  "api",
  "zendesk",
  "intercom",
  "slack",
  "email",
  "stripe",
  "shopify",
  "github",
  "linear",
  "jira",
  "teams",
  "whatsapp",
  "hubspot",
  "pagerduty"
] as const;

interface InboundGatewayPanelProps {
  onToast?: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

export function InboundGatewayPanel({ onToast }: InboundGatewayPanelProps) {
  const [recent, setRecent] = useState<InboundEvent[]>([]);
  const [sources, setSources] = useState<InboundSource[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add new multi-company / custom service source
  const [newTenant, setNewTenant] = useState("acme_corp");
  const [newChannel, setNewChannel] = useState("freshdesk");
  const [newLabel, setNewLabel] = useState("");
  const [savingSrc, setSavingSrc] = useState(false);

  // Live sender
  const [testChannel, setTestChannel] = useState("zendesk");
  const [testTenant, setTestTenant] = useState("acme_corp");
  const [testEmail, setTestEmail] = useState("maya@acme.com");
  const [testMsg, setTestMsg] = useState(
    "Issue a $40 credit for order ord_1004 and close ticket tkt_2004"
  );
  const [sending, setSending] = useState(false);

  const loadAll = () => {
    api
      .listInboundEvents(12)
      .then((rows) => setRecent(rows))
      .catch(() => {});
    api
      .listInboundSources()
      .then((rows) => setSources(rows))
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
      onToast?.("info", "Copied to clipboard");
    });
  };

  const addSource = async () => {
    if (!newChannel.trim() || savingSrc) return;
    setSavingSrc(true);
    try {
      const created = await api.saveInboundSource({
        tenant_id: newTenant.trim() || "default",
        channel: newChannel.trim(),
        label: newLabel.trim() || `${newChannel.trim()} (${newTenant.trim() || "default"})`
      });
      setSources((prev) => [created, ...prev]);
      setNewLabel("");
      onToast?.("success", "Added inbound source", `${created.label} -> ${created.channel}`);
    } catch (e) {
      onToast?.("error", "Add source failed", String(e));
    } finally {
      setSavingSrc(false);
    }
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
      loadAll();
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
    <div className="glass-card space-y-4 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-xl border border-info/35 bg-info/12 text-info">
            <Inbox className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="text-xs font-bold text-primary">
              Multi-Platform Inbound Webhook Gateway
            </div>
            <div className="text-[10px] text-muted">
              14 built-in normalizers + unlimited custom service names across multiple companies.
            </div>
          </div>
        </div>
        <span className="rounded-md border border-verified/35 bg-verified/10 px-2 py-0.5 font-mono text-[9px] font-bold text-verified">
          {sources.filter((s) => s.enabled).length} ACTIVE SOURCES
        </span>
      </div>

      {/* 1. Per-Company / Per-Service Inbound Source Manager */}
      <div className="space-y-2 rounded-xl border border-subtle/80 bg-canvas/55 p-3">
        <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
          Connect Inbound Source (Built-in or Custom Service)
        </div>
        <div className="grid gap-2 sm:grid-cols-12">
          <input
            value={newTenant}
            onChange={(e) => setNewTenant(e.target.value)}
            placeholder="Company / tenant_id"
            className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent sm:col-span-3"
          />
          <input
            value={newChannel}
            onChange={(e) => setNewChannel(e.target.value)}
            list="ig-builtin-channels"
            placeholder="Service (zendesk, my-erp...)"
            className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent sm:col-span-3"
          />
          <datalist id="ig-builtin-channels">
            {BUILTIN_CHANNELS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <input
            value={newLabel}
            onChange={(e) => setNewLabel(e.target.value)}
            placeholder="Label (e.g. Acme EU Support)"
            className="rounded-lg border border-subtle bg-panel px-2.5 py-1.5 text-[11px] text-primary outline-none focus:border-accent sm:col-span-4"
          />
          <button
            type="button"
            disabled={savingSrc || !newChannel.trim()}
            onClick={() => void addSource()}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:brightness-95 disabled:opacity-50 sm:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </div>

        {sources.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {sources.map((src) => (
              <div
                key={src.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-subtle/80 bg-panel/80 px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-primary">{src.label}</span>
                    <span className="rounded border border-info/35 bg-info/10 px-1 py-0.5 font-mono text-[8.5px] font-bold uppercase text-info">
                      {src.channel}
                    </span>
                    <span className="font-mono text-[9px] text-muted">{src.tenant_id}</span>
                    <span className="font-mono text-[9px] text-muted">
                      secret: {src.secret_hint}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[9px] text-muted">
                    {src.endpoint_url}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      void api.toggleInboundSource(src.id, !src.enabled).then(() => {
                        setSources((prev) =>
                          prev.map((x) => (x.id === src.id ? { ...x, enabled: !x.enabled } : x))
                        );
                      });
                    }}
                    className={`rounded-md border px-2 py-0.5 font-mono text-[9px] font-bold transition ${
                      src.enabled
                        ? "border-verified/40 bg-verified/12 text-verified"
                        : "border-subtle bg-canvas text-muted"
                    }`}
                  >
                    {src.enabled ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    title="Copy endpoint URL"
                    onClick={() => copyText(src.id, src.endpoint_url)}
                    className="rounded-md border border-subtle bg-canvas p-1 text-muted hover:border-accent hover:text-primary"
                  >
                    {copiedId === src.id ? (
                      <Check className="h-3 w-3 text-verified" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    title="Rotate HMAC secret"
                    onClick={() => {
                      void api.rotateInboundSourceSecret(src.id).then((hint) => {
                        setSources((prev) =>
                          prev.map((x) => (x.id === src.id ? { ...x, secret_hint: hint } : x))
                        );
                        onToast?.("info", "Rotated HMAC secret", hint);
                      });
                    }}
                    className="rounded-md border border-subtle bg-canvas p-1 text-muted hover:border-accent hover:text-primary"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    title="Delete source"
                    onClick={() => {
                      void api.deleteInboundSource(src.id).then(() => {
                        setSources((prev) => prev.filter((x) => x.id !== src.id));
                      });
                    }}
                    className="rounded-md border border-subtle bg-canvas p-1 text-muted hover:border-mismatch hover:text-mismatch"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Built-in Platform Chips */}
      <div className="flex flex-wrap gap-1.5">
        {BUILTIN_CHANNELS.map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => {
              setTestChannel(ch);
              copyText(`ch-${ch}`, `${BASE}/api/v1/ingest/${ch}`);
            }}
            className="rounded-lg border border-subtle bg-canvas/70 px-2 py-1 font-mono text-[9.5px] font-medium text-primary transition hover:border-accent/50 hover:text-accent"
            title={`Click to copy ${BASE}/api/v1/ingest/${ch}`}
          >
            {copiedId === `ch-${ch}` ? "Copied!" : ch}
          </button>
        ))}
      </div>

      {/* 3. Live Test Sender + Copy curl */}
      <div className="space-y-2 rounded-xl border border-subtle/80 bg-canvas/55 p-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <input
            value={testChannel}
            onChange={(e) => setTestChannel(e.target.value)}
            placeholder="channel (any service)"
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

      {/* 4. Persisted Inbound Log */}
      {recent.length > 0 && (
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
              Recent Inbound Events ({recent.length})
            </span>
            <button
              type="button"
              onClick={() => {
                void api.clearInboundEvents().then(() => {
                  setRecent([]);
                  onToast?.("info", "Cleared inbound history");
                });
              }}
              className="font-mono text-[9px] font-semibold text-mismatch hover:underline"
            >
              Clear
            </button>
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
