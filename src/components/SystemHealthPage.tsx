import { useCallback, useEffect, useState } from "react";
import { SchedulerPanel } from "./SchedulerPanel";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Cloud,
  Cpu,
  Database,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Webhook,
  Wrench
} from "lucide-react";
import {
  api,
  type CloudStorageConfigMasked,
  type DbConnectionProfile,
  type GuardStatusSnapshot,
  type IntegrationProfile,
  type ReplyChannelStatus,
  type SecurityRegressionReport,
  type WebhookConfig
} from "../api";
import type { LedgerVerifyResult, ProviderStatus } from "../types";

type SettingsTabId =
  | "providers"
  | "databases"
  | "integrations"
  | "webhooks"
  | "security"
  | "policy"
  | "data";

interface Props {
  onOpenSettingsTab: (tab: SettingsTabId) => void;
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

interface HealthSnapshot {
  providers: ProviderStatus[];
  dbs: DbConnectionProfile[];
  integrations: IntegrationProfile[];
  channels: ReplyChannelStatus[];
  webhook: WebhookConfig | null;
  cloud: CloudStorageConfigMasked | null;
  guard: GuardStatusSnapshot | null;
  ledger: LedgerVerifyResult | null;
  toolCount: number;
}

export function SystemHealthPage({ onOpenSettingsTab, onToast }: Props) {
  const [snap, setSnap] = useState<HealthSnapshot>({
    providers: [],
    dbs: [],
    integrations: [],
    channels: [],
    webhook: null,
    cloud: null,
    guard: null,
    ledger: null,
    toolCount: 0
  });
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [liveEvents, setLiveEvents] = useState(0);
  const [lastEventName, setLastEventName] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string>("");
  const [regression, setRegression] = useState<SecurityRegressionReport | null>(null);
  const [runningSuite, setRunningSuite] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [providers, dbs, integrations, channels, webhook, cloud, guard, ledger, tools] =
        await Promise.all([
          api.detectProviders().catch(() => [] as ProviderStatus[]),
          api.listDbConnections().catch(() => [] as DbConnectionProfile[]),
          api.listIntegrations().catch(() => [] as IntegrationProfile[]),
          api.listReplyChannels().catch(() => [] as ReplyChannelStatus[]),
          api.getWebhookConfig().catch(() => null),
          api.getCloudStorageConfig().catch(() => null),
          api.getGuardStatus().catch(() => null),
          api.verifyLedger().catch(() => null),
          api.listAgentTools().catch(() => [])
        ]);
      setSnap({
        providers,
        dbs,
        integrations,
        channels,
        webhook,
        cloud,
        guard,
        ledger,
        toolCount: tools.length
      });
      setLastSyncAt(new Date().toLocaleTimeString());
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + TRUE real-time SSE event stream (zero polling!)
  useEffect(() => {
    void loadAll();
    const es = new EventSource("http://127.0.0.1:8787/api/events/sse");

    es.addEventListener("connected", () => {
      setSseConnected(true);
    });
    es.addEventListener("monitor", (ev) => {
      setSseConnected(true);
      setLiveEvents((n) => n + 1);
      try {
        const parsed = JSON.parse((ev as MessageEvent).data || "{}");
        if (parsed?.event) setLastEventName(String(parsed.event));
        if (parsed?.event === "agent_stream") return;
      } catch {
        // ignore malformed event preview
      }
      void loadAll();
    });
    es.onerror = () => {
      setSseConnected(false);
    };

    return () => {
      es.close();
    };
  }, [loadAll]);

  const runSuite = async () => {
    setRunningSuite(true);
    try {
      const rep = await api.runSecurityRegression();
      setRegression(rep);
      onToast(
        rep.all_passed ? "success" : "error",
        `Security suite: ${rep.passed}/${rep.total_probes} passed`
      );
    } catch (e) {
      onToast("error", "Security suite failed", String(e));
    } finally {
      setRunningSuite(false);
    }
  };

  // Compute REAL service readiness from live backend data
  const providerReady = snap.providers.some((p) => p.available);
  const dbReady = snap.dbs.length > 0;
  const saasReady = snap.integrations.length > 0;
  const webhookReady = Boolean(snap.webhook?.enabled && snap.webhook.url);
  const externalChannelsReady = snap.channels.filter(
    (c) => c.channel !== "in_app" && c.configured
  ).length;
  const s3Ready = Boolean(
    snap.cloud?.s3_bucket && snap.cloud.s3_has_access_key && snap.cloud.s3_has_secret_key
  );
  const gdriveReady = Boolean(snap.cloud?.gdrive_has_token);
  const killSwitchOn = Boolean(snap.guard?.kill_switch.global_enabled);

  const services: Array<{
    id: string;
    label: string;
    tab: SettingsTabId;
    ready: boolean;
    alert?: boolean;
    statusText: string;
    detail: string;
    icon: typeof Cpu;
    color: string;
  }> = [
    {
      id: "providers",
      label: "LLM Providers",
      tab: "providers",
      ready: providerReady,
      statusText: providerReady ? "READY" : "OFFLINE ONLY",
      detail: `${snap.providers.filter((p) => p.available).length}/${snap.providers.length} detected`,
      icon: Cpu,
      color: "text-accent"
    },
    {
      id: "databases",
      label: "Databases",
      tab: "databases",
      ready: dbReady,
      statusText: dbReady ? "CONNECTED" : "BUNDLED ONLY",
      detail: `${snap.dbs.length} saved profile(s)`,
      icon: Database,
      color: "text-verified"
    },
    {
      id: "integrations",
      label: "Companies & SaaS",
      tab: "integrations",
      ready: saasReady,
      statusText: saasReady ? "CONFIGURED" : "NOT SET",
      detail: `${snap.integrations.length} Stripe/Zendesk/Shopify`,
      icon: Building2,
      color: "text-info"
    },
    {
      id: "webhooks",
      label: "Signed Webhooks",
      tab: "webhooks",
      ready: webhookReady,
      statusText: webhookReady ? "ACTIVE" : "NOT SET",
      detail: webhookReady ? "HMAC-SHA256 enabled" : "Configure URL in Settings",
      icon: Webhook,
      color: "text-accent"
    },
    {
      id: "channels",
      label: "Reply Channels",
      tab: "webhooks",
      ready: externalChannelsReady > 0,
      statusText: externalChannelsReady > 0 ? "READY" : "IN-APP ONLY",
      detail: `${externalChannelsReady}/5 external + local in_app`,
      icon: Radio,
      color: "text-info"
    },
    {
      id: "cloud",
      label: "Cloud Storage (S3 / Drive)",
      tab: "webhooks",
      ready: s3Ready || gdriveReady,
      statusText: s3Ready || gdriveReady ? "CONNECTED" : "NOT SET",
      detail: `S3: ${s3Ready ? "ready" : "off"} · Drive: ${gdriveReady ? "ready" : "off"}`,
      icon: Cloud,
      color: "text-info"
    },
    {
      id: "guard",
      label: "Security Gateway",
      tab: "security",
      ready: !killSwitchOn,
      alert: killSwitchOn,
      statusText: killSwitchOn ? "KILL SWITCH ON" : "ARMED",
      detail: killSwitchOn
        ? "All mutating runs halted"
        : `${snap.guard?.counters.total_evaluations ?? 0} evaluations`,
      icon: ShieldAlert,
      color: killSwitchOn ? "text-blocked" : "text-mismatch"
    },
    {
      id: "ledger",
      label: "Audit Hash Chain",
      tab: "security",
      ready: Boolean(snap.ledger?.valid),
      statusText: snap.ledger?.valid ? "VERIFIED" : "CHECK",
      detail: `${snap.ledger?.total_records ?? 0} receipts · ${snap.toolCount} tools`,
      icon: ShieldCheck,
      color: "text-verified"
    }
  ];

  const readyCount = services.filter((s) => s.ready).length;
  const totalServices = services.length;
  const readinessPct = Math.round((readyCount / Math.max(1, totalServices)) * 100);

  // SVG Donut Math
  const r = 42;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ * (1 - readyCount / Math.max(1, totalServices));

  // Real Guard Counters Bar Chart
  const counters = snap.guard?.counters;
  const guardBars = [
    { label: "Allowed (Permit)", val: counters?.allowed_count ?? 0, color: "bg-verified" },
    { label: "Escalated (Evidence)", val: counters?.escalated_count ?? 0, color: "bg-amber-400" },
    { label: "Denied Total", val: counters?.denied_count ?? 0, color: "bg-blocked" },
    { label: "Injection Blocks", val: counters?.injection_blocks ?? 0, color: "bg-rose-400" },
    { label: "SSRF Blocks", val: counters?.ssrf_blocks ?? 0, color: "bg-orange-400" },
    { label: "Secret Blocks", val: counters?.secret_blocks ?? 0, color: "bg-violet-400" },
    { label: "Kill Switch Blocks", val: counters?.kill_switch_blocks ?? 0, color: "bg-red-500" },
    { label: "Rate Limit Blocks", val: counters?.rate_limit_blocks ?? 0, color: "bg-sky-400" }
  ];
  const maxBar = Math.max(1, ...guardBars.map((b) => b.val));

  return (
    <motion.div
      key="system-health-page"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Header Bar: Live SSE Status + Manual Sync */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-subtle/80 bg-panel/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-verified/35 bg-verified/12 shadow-sm">
            <Activity className="h-4 w-4 text-verified" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-primary">
                System Health & Live Integrations
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase ${
                  sseConnected
                    ? "border-verified/45 bg-verified/12 text-verified"
                    : "border-blocked/45 bg-blocked/12 text-blocked"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    sseConnected ? "animate-pulse bg-verified" : "bg-blocked"
                  }`}
                />
                {sseConnected ? "LIVE SSE STREAM" : "STREAM RECONNECTING"}
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-muted">
              {liveEvents} real-time events received
              {lastEventName ? ` · last: ${lastEventName}` : ""}
              {lastSyncAt ? ` · synced ${lastSyncAt}` : ""}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void runSuite()}
            disabled={runningSuite}
            className="inline-flex items-center gap-1.5 rounded-xl bg-verified px-3 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:brightness-95 active:scale-95 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {runningSuite ? "Probing..." : "Run 15 Probes"}
          </button>
          <button
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-subtle bg-elevated px-3 py-1.5 text-[11px] font-medium text-primary hover:border-accent/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Sync
          </button>
        </div>
      </div>

      {/* Top Analytics Row: Readiness Donut + Security Guard Bar Chart */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* SVG Donut Ring */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-subtle/80 bg-panel/70 p-4 lg:col-span-4">
          <div className="mb-2 w-full text-[11px] font-semibold text-primary">
            Service Readiness Ratio
          </div>
          <div className="relative flex h-36 w-36 items-center justify-center">
            <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
              <circle
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke="currentColor"
                strokeWidth="9"
                className="text-elevated"
              />
              <circle
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke="url(#healthRingGrad)"
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={circ}
                strokeDashoffset={dashOffset}
                className="transition-all duration-500"
              />
              <defs>
                <linearGradient id="healthRingGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#06b6d4" />
                </linearGradient>
              </defs>
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-mono text-2xl font-bold text-primary">{readinessPct}%</span>
              <span className="font-mono text-[10px] text-muted">
                {readyCount}/{totalServices} ready
              </span>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-3 font-mono text-[10px] text-muted">
            <span className="inline-flex items-center gap-1 text-verified">
              <CheckCircle2 className="h-3 w-3" /> {readyCount} active
            </span>
            <span>{totalServices - readyCount} awaiting config</span>
          </div>
        </div>

        {/* Security & Guard Live Bar Chart */}
        <div className="rounded-2xl border border-subtle/80 bg-panel/70 p-4 lg:col-span-8">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-primary">
              Security & Guard Live Telemetry (Real Rust Counters)
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted">
              <Wrench className="h-3 w-3 text-accent" /> {snap.toolCount} registered tools
            </span>
          </div>
          <div className="space-y-2">
            {guardBars.map((b) => {
              const pct = Math.max(b.val > 0 ? 4 : 0, Math.round((b.val / maxBar) * 100));
              return (
                <div key={b.label} className="grid grid-cols-12 items-center gap-2 text-[10px]">
                  <span className="col-span-4 truncate text-muted">{b.label}</span>
                  <div className="col-span-7 h-3 overflow-hidden rounded-full bg-elevated">
                    <div
                      style={{ width: `${pct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${b.color}`}
                    />
                  </div>
                  <span className="col-span-1 text-right font-mono font-semibold text-primary">
                    {b.val}
                  </span>
                </div>
              );
            })}
          </div>
          {regression && (
            <div className="mt-3 flex items-center justify-between rounded-xl border border-verified/35 bg-verified/10 px-3 py-1.5 font-mono text-[10px]">
              <span className={regression.all_passed ? "font-semibold text-verified" : "font-semibold text-blocked"}>
                Security Regression: {regression.passed}/{regression.total_probes} PASS
              </span>
              <span className="text-muted">
                avg {regression.avg_latency_us.toFixed(0)}us · p95 {regression.p95_latency_us}us
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Live Service Status Grid (1-Click Jump to Settings) */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {services.map((svc) => {
          const Icon = svc.icon;
          return (
            <button
              key={svc.id}
              type="button"
              onClick={() => onOpenSettingsTab(svc.tab)}
              className={`group flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                svc.alert
                  ? "border-blocked/60 bg-blocked/10 hover:border-blocked"
                  : svc.ready
                    ? "border-subtle/80 bg-panel/70 hover:border-verified/50"
                    : "border-subtle/60 bg-panel/40 hover:border-accent/40"
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`h-4 w-4 ${svc.color}`} />
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[9px] font-bold ${
                    svc.alert
                      ? "bg-blocked/20 text-blocked"
                      : svc.ready
                        ? "bg-verified/15 text-verified"
                        : "bg-elevated text-muted"
                  }`}
                >
                  {svc.statusText}
                </span>
              </div>
              <div className="mt-3 flex items-end justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-primary">{svc.label}</div>
                  <div className="mt-0.5 text-[10px] text-muted">{svc.detail}</div>
                </div>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted transition group-hover:text-accent" />
              </div>
            </button>
          );
        })}
      </div>

      <SchedulerPanel
        onToast={(type, title, detail) =>
          onToast(type === "warning" ? "info" : type, title, detail)
        }
      />
    </motion.div>
  );
}
