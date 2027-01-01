import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDownToLine,
  ArrowRight,
  ArrowUpFromLine,
  CloudUpload,
  HelpCircle,
  MessageSquareReply
} from "lucide-react";
import { CloudStoragePanel } from "./CloudStoragePanel";
import { InboundGatewayPanel } from "./InboundGatewayPanel";
import { ReplyChannelsPanel } from "./ReplyChannelsPanel";
import { WebhooksSettingsPanel } from "./WebhooksSettingsPanel";

type HubTab = "inbound" | "outbound" | "channels" | "storage";

interface Props {
  onToast: (kind: "info" | "success" | "error" | "warning", title: string, detail?: string) => void;
}

const TABS: Array<{
  id: HubTab;
  step: string;
  label: string;
  shortDesc: string;
  icon: typeof ArrowDownToLine;
  color: string;
  purpose: string;
  whereToConnect: string;
}> = [
  {
    id: "inbound",
    step: "1",
    label: "Inbound (IN)",
    shortDesc: "Receive events & tickets",
    icon: ArrowDownToLine,
    color: "text-emerald-500",
    purpose:
      "Connect external apps (Zendesk, Intercom, Slack, Stripe, Email, or custom services) so incoming requests enter InvariaGate's live queue.",
    whereToConnect: "Paste the generated POST http://127.0.0.1:8787/api/v1/ingest/<service> URL into the sending app's webhook settings."
  },
  {
    id: "outbound",
    step: "2",
    label: "Signed Alerts (OUT)",
    shortDesc: "HMAC-SHA256 callbacks",
    icon: ArrowUpFromLine,
    color: "text-indigo-500",
    purpose:
      "Automatically notify your own backend whenever a run is VERIFIED, S0_BLOCKED, or approved/rejected by a human reviewer.",
    whereToConnect: "Enter your HTTPS endpoint URL and signing secret; verify the X-InvariaGate-Signature header on your server."
  },
  {
    id: "channels",
    step: "3",
    label: "Reply Channels",
    shortDesc: "Direct app replies",
    icon: MessageSquareReply,
    color: "text-fuchsia-500",
    purpose:
      "Let InvariaGate post verified, receipt-backed replies directly back into Zendesk, Intercom, Slack, or your Email REST API (Resend/SendGrid).",
    whereToConnect: "Credentials are stored locally in reply_channels.json (masked in UI; blank fields keep existing secrets)."
  },
  {
    id: "storage",
    step: "4",
    label: "Cloud Storage",
    shortDesc: "Archive receipts & logs",
    icon: CloudUpload,
    color: "text-amber-500",
    purpose:
      "Upload tamper-evident audit receipts and compliance exports to AWS S3, Cloudflare R2, MinIO, or Google Drive.",
    whereToConnect: "Configure your bucket/endpoint or Drive credentials below to enable automated or manual archival."
  }
];

export function WebhooksHubPanel({ onToast }: Props) {
  const [activeTab, setActiveTab] = useState<HubTab>("inbound");
  const [showGuide, setShowGuide] = useState(true);
  const current = TABS.find((t) => t.id === activeTab) ?? TABS[0];

  return (
    <div className="space-y-4">
      {/* Top Animated Sliding Toggle Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-subtle bg-canvas/60 p-1.5">
        <div
          role="tablist"
          aria-label="Webhooks and channels sections"
          className="flex flex-wrap items-center gap-1"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`relative inline-flex items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                  active ? "text-primary" : "text-muted hover:text-primary"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="webhooks-hub-pill"
                    className="absolute inset-0 rounded-xl border border-accent/40 bg-panel shadow-sm"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  />
                )}
                <Icon className={`relative z-10 h-3.5 w-3.5 shrink-0 ${t.color}`} />
                <span className="relative z-10 whitespace-nowrap font-semibold">
                  {t.step}. {t.label}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowGuide((v) => !v)}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
            showGuide
              ? "border-accent/40 bg-accent/10 text-accent"
              : "border-subtle bg-panel text-muted hover:text-primary"
          }`}
        >
          <HelpCircle className="h-3.5 w-3.5" />
          How it works
        </button>
      </div>

      {/* Collapsible Visual Flow Guide */}
      <AnimatePresence initial={false}>
        {showGuide && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl border border-subtle bg-canvas/50 p-3.5">
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="rounded-lg border border-subtle bg-panel px-2.5 py-1 font-medium text-muted">
                  External Apps
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted" />
                <button
                  type="button"
                  onClick={() => setActiveTab("inbound")}
                  className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                    activeTab === "inbound"
                      ? "border-emerald-500/45 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                      : "border-subtle bg-panel text-primary hover:border-emerald-500/40"
                  }`}
                >
                  1. Inbound (IN)
                </button>
                <ArrowRight className="h-3.5 w-3.5 text-muted" />
                <span className="rounded-lg border border-accent/35 bg-accent/10 px-2.5 py-1 font-semibold text-accent">
                  InvariaGate Agents
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-muted" />
                <button
                  type="button"
                  onClick={() => setActiveTab("outbound")}
                  className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                    activeTab === "outbound"
                      ? "border-indigo-500/45 bg-indigo-500/12 text-indigo-600 dark:text-indigo-400"
                      : "border-subtle bg-panel text-primary hover:border-indigo-500/40"
                  }`}
                >
                  2. Signed Alerts
                </button>
                <span className="text-muted">/</span>
                <button
                  type="button"
                  onClick={() => setActiveTab("channels")}
                  className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                    activeTab === "channels"
                      ? "border-fuchsia-500/45 bg-fuchsia-500/12 text-fuchsia-600 dark:text-fuchsia-400"
                      : "border-subtle bg-panel text-primary hover:border-fuchsia-500/40"
                  }`}
                >
                  3. Reply Channels
                </button>
                <span className="text-muted">/</span>
                <button
                  type="button"
                  onClick={() => setActiveTab("storage")}
                  className={`rounded-lg border px-2.5 py-1 font-semibold transition ${
                    activeTab === "storage"
                      ? "border-amber-500/45 bg-amber-500/12 text-amber-600 dark:text-amber-400"
                      : "border-subtle bg-panel text-primary hover:border-amber-500/40"
                  }`}
                >
                  4. Cloud Storage
                </button>
              </div>
              <p className="mt-2.5 text-[11px] leading-relaxed text-muted">
                <span className="font-semibold text-primary">What this tab is for: </span>
                {current.purpose}{" "}
                <span className="font-semibold text-primary">Where to connect: </span>
                {current.whereToConnect}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Section Panel */}
      <AnimatePresence mode="wait">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14 }}
        >
          {activeTab === "inbound" && <InboundGatewayPanel onToast={onToast} />}
          {activeTab === "outbound" && <WebhooksSettingsPanel onToast={onToast} />}
          {activeTab === "channels" && <ReplyChannelsPanel onToast={onToast} />}
          {activeTab === "storage" && <CloudStoragePanel onToast={onToast} />}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
