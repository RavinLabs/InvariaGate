import { useState } from "react";
import { CheckCircle2, Inbox, RefreshCw, Send, Trash2, Upload } from "lucide-react";
import type { InboundEvent } from "../api";

interface LiveInboxRailProps {
  events: InboundEvent[];
  onRefresh: () => void;
  onClear: () => void;
  onSelectEvent: (ev: InboundEvent) => void;
  onSubmitNew: (channel: string, tenantId: string, email: string, message: string) => Promise<void>;
  onImportFile?: (file: File) => void;
  onOpenSettingsWebhooks: () => void;
}

const CHANNEL_OPTIONS = ["api", "zendesk", "intercom", "slack", "email", "stripe", "shopify"];

export function LiveInboxRail({
  events,
  onRefresh,
  onClear,
  onSelectEvent,
  onSubmitNew,
  onImportFile,
  onOpenSettingsWebhooks
}: LiveInboxRailProps) {
  const [composerOpen, setComposerOpen] = useState(false);
  const [channel, setChannel] = useState("zendesk");
  const [tenantId, setTenantId] = useState("acme_corp");
  const [email, setEmail] = useState("customer@acme.com");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const handleSend = async () => {
    const q = message.trim();
    if (!q || sending) return;
    setSending(true);
    try {
      await onSubmitNew(channel, tenantId.trim() || "default", email.trim(), q);
      setMessage("");
      setComposerOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-subtle/70 px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Inbox className="h-3.5 w-3.5 shrink-0 text-info" />
          <span className="truncate text-[10px] font-bold uppercase tracking-wider text-primary">
            Live Inbox
          </span>
        <span className="rounded-md bg-elevated px-1.5 py-0.5 font-mono text-[9px] text-muted">
          {events.length}
        </span>
      </div>
      <div className="flex items-center gap-1">
          {onImportFile && (
            <label
              title="Import CSV / JSON batch"
              className="cursor-pointer rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-primary"
            >
              <Upload className="h-3.5 w-3.5" />
              <input
                type="file"
                accept=".json,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportFile(file);
                  e.target.value = "";
                }}
              />
            </label>
          )}
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh inbound inbox"
            className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-primary"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          {events.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              title="Clear inbox"
              className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-mismatch"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Action Bar */}
      <div className="shrink-0 space-y-2 border-b border-subtle/60 p-2.5">
        <div className="text-[9.5px] leading-snug text-muted">
          Multi-tenant intake: <span className="font-semibold text-verified">Green</span> auto-finishes,{" "}
          <span className="font-semibold text-amber-700 dark:text-amber-400">Amber</span> parks,{" "}
          <span className="font-semibold text-mismatch">Red</span> blocks.
        </div>
        <button
          type="button"
          onClick={() => setComposerOpen((v) => !v)}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:brightness-95"
        >
          <Send className="h-3 w-3" />
          {composerOpen ? "Close Composer" : "New Inbound Request"}
        </button>

        {composerOpen && (
          <div className="space-y-1.5 rounded-xl border border-subtle/80 bg-canvas/75 p-2">
            <div className="flex flex-wrap gap-1">
              {CHANNEL_OPTIONS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannel(ch)}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] uppercase transition ${
                    channel === ch
                      ? "border-accent/50 bg-accent/15 font-bold text-accent"
                      : "border-subtle bg-panel text-muted hover:text-primary"
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
            <input
              value={tenantId}
              onChange={(e) => setTenantId(e.target.value)}
              placeholder="tenant_id (company)"
              className="w-full rounded-lg border border-subtle bg-panel px-2 py-1 font-mono text-[10px] text-primary outline-none focus:border-accent"
            />
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sender email"
              className="w-full rounded-lg border border-subtle bg-panel px-2 py-1 font-mono text-[10px] text-primary outline-none focus:border-accent"
            />
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="Type a real customer or ops request..."
              className="w-full resize-none rounded-lg border border-subtle bg-panel px-2 py-1.5 text-[11px] text-primary outline-none focus:border-accent"
            />
            <button
              type="button"
              disabled={!message.trim() || sending}
              onClick={() => void handleSend()}
              className="w-full rounded-lg bg-verified py-1.5 text-[10.5px] font-semibold text-white transition hover:brightness-95 disabled:opacity-50"
            >
              {sending ? "Ingesting..." : "Ingest & Dispatch Agent"}
            </button>
          </div>
        )}
      </div>

      {/* Real Persisted Inbound List */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {events.length === 0 ? (
          <div className="space-y-2 rounded-xl border border-dashed border-subtle/80 bg-canvas/45 p-3 text-center">
            <Inbox className="mx-auto h-5 w-5 text-muted" />
            <div className="text-[11px] font-semibold text-primary">No live requests yet</div>
            <p className="text-[10px] leading-relaxed text-muted">
              POST to <code className="font-mono text-accent">:8787/api/v1/ingest</code> from
              Zendesk, Intercom, Slack, Email, Stripe, Shopify, or click{" "}
              <strong>New Inbound Request</strong> above.
            </p>
            <button
              type="button"
              onClick={onOpenSettingsWebhooks}
              className="rounded-lg border border-subtle bg-panel px-2.5 py-1 text-[10px] font-semibold text-primary transition hover:border-accent"
            >
              Open Webhook URLs &amp; curl
            </button>
          </div>
        ) : (
          events.map((ev) => (
            <button
              key={ev.job_id}
              type="button"
              onClick={() => onSelectEvent(ev)}
              className="w-full rounded-xl border border-subtle/80 bg-canvas/65 p-2.5 text-left transition hover:border-accent/50 hover:bg-elevated/55"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1">
                  <span className="rounded border border-info/35 bg-info/12 px-1 py-0.5 font-mono text-[8.5px] font-bold uppercase text-info">
                    {ev.channel}
                  </span>
                  <span
                    className={`rounded px-1 py-0.5 font-mono text-[8.5px] font-bold ${
                      ev.priority === "P0"
                        ? "bg-mismatch/15 text-mismatch"
                        : ev.priority === "P1"
                          ? "bg-blocked/15 text-blocked"
                          : "bg-elevated text-muted"
                    }`}
                  >
                    {ev.priority}
                  </span>
                </span>
                {ev.verified_user && (
                  <span
                    title="Verified registered user"
                    className="inline-flex items-center gap-0.5 font-mono text-[8.5px] text-verified"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" /> verified
                  </span>
                )}
              </div>
              <div className="mt-1 line-clamp-2 text-[11px] font-medium leading-snug text-primary">
                {ev.message}
              </div>
              <div className="mt-1 truncate font-mono text-[9px] text-muted">
                {ev.sender_email ?? ev.sender_id ?? ev.tenant_id}
                {ev.thread_id ? ` · ${ev.thread_id}` : ""}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
