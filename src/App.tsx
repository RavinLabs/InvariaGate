import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Building2,
  CheckCircle2,
  Compass,
  Cpu,
  Database as DbIcon,
  FileLock2,
  Globe,
  HardDrive,
  History,
  Layers,
  ListChecks,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Webhook,
  Workflow,
  Wrench,
  X,
  XCircle,
  Zap
} from "lucide-react";
import { api, type InboundEvent } from "./api";
import { AnimatedSelect } from "./components/AnimatedSelect";
import { ComposerModelPicker } from "./components/ComposerModelPicker";
import { DatabaseConnectionsPanel } from "./components/DatabaseConnectionsPanel";
import { HitlInspectorCard } from "./components/HitlInspectorCard";
import { HistoryReviewPage } from "./components/HistoryReviewPage";
import { InboundGatewayPanel } from "./components/InboundGatewayPanel";
import { LiveInboxRail } from "./components/LiveInboxRail";
import { CloudStoragePanel } from "./components/CloudStoragePanel";
import { IntegrationsPanel } from "./components/IntegrationsPanel";
import {
  LoginPage,
  SESSION_STORAGE_KEY,
  type DemoSession
} from "./components/LoginPage";
import { McpMarketplacePage } from "./components/McpMarketplacePage";
import { McpProvidersPanel } from "./components/McpProvidersPanel";
import { AgentRuntimePanel } from "./components/AgentRuntimePanel";
import { FutureAgiStackPanel } from "./components/FutureAgiStackPanel";
import { OpenUiChatPanel } from "./components/OpenUiChatPanel";
import { ReplyChannelsPanel } from "./components/ReplyChannelsPanel";
import { SecurityGuardPanel } from "./components/SecurityGuardPanel";
import { SystemHealthPage } from "./components/SystemHealthPage";
import { ToolsExplorerPage } from "./components/ToolsExplorerPage";
import { WorkflowsPage } from "./components/WorkflowsPage";
import { WebhooksSettingsPanel } from "./components/WebhooksSettingsPanel";
import {
  QueueControlCenter,
  type ActiveWorkerJob,
  type QueuedJob,
  type SlotLastRun
} from "./components/QueueControlCenter";
import { LiveRestPanel } from "./components/LiveRestPanel";
import { PipelineStrip } from "./components/PipelineStrip";
import {
  ProviderSetupPanel,
  loadInventory,
  type SavedProviderEntry
} from "./components/ProviderSetupPanel";
import {
  loadCustomScenarios,
  parseScenarioDataset,
  saveCustomScenarios
} from "./lib/scenario-import";
import { StateDiff } from "./components/StateDiff";
import { TerminalDrawer } from "./components/TerminalDrawer";
import { TitleBar } from "./components/TitleBar";
import { ToastStack, type ToastKind, type ToastMessage } from "./components/Toast";
import { Tooltip } from "./components/Tooltip";
import brandLogo from "../assets/logo.svg";
import type {
  HitlItem,
  LedgerReceipt,
  LedgerVerifyResult,
  ProviderStatus,
  RunResult,
  Scenario,
  TraceDetail,
  TraceSummary
} from "./types";

const CHAOS_MODES = [
  "NONE",
  "502_HTML",
  "SILENT_DROP",
  "PARTIAL_MUTATION",
  "STALE_VERSION",
  "DUPLICATE_WRITE"
];

type DrawerTab = "hitl" | "rest" | "db" | "traces" | "ledger";

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [openTabs, setOpenTabs] = useState<DrawerTab[]>([]);
  const [activeTab, setActiveTab] = useState<DrawerTab | null>(null);
  const openDrawerTab = (tab: DrawerTab) => {
    setOpenTabs((prev) => (prev.includes(tab) ? prev : [...prev, tab]));
    setActiveTab(tab);
    setDrawerOpen(true);
  };
  const closeDrawerTab = (tab: DrawerTab) => {
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t !== tab);
      if (activeTab === tab) {
        setActiveTab(next.length > 0 ? next[next.length - 1] : null);
      }
      return next;
    });
  };
  const [drawerWidth, setDrawerWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("invariagate-drawer-width"));
      return Number.isFinite(saved) && saved >= 300 && saved <= 760 ? saved : 400;
    } catch {
      return 400;
    }
  });
  const [resizingDrawer, setResizingDrawer] = useState(false);
  const drawerElRef = useRef<HTMLElement | null>(null);
  const widthDraftRef = useRef<number>(drawerWidth);
  const [sidebarWidth, setSidebarWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("invariagate-sidebar-width"));
      return Number.isFinite(saved) && saved >= 220 && saved <= 480 ? saved : 264;
    } catch {
      return 264;
    }
  });
  const [resizingSidebar, setResizingSidebar] = useState(false);
  const sidebarElRef = useRef<HTMLElement | null>(null);
  const sidebarDraftRef = useRef<number>(sidebarWidth);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [healthOpen, setHealthOpen] = useState(false);
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mcpOpen, setMcpOpen] = useState(false);
  const [openGroundOpen, setOpenGroundOpen] = useState(false);
  const [futureAgiOpen, setFutureAgiOpen] = useState(false);
  const [activeRuntime, setActiveRuntime] = useState<"invariagate_native" | "omega">("invariagate_native");

  useEffect(() => {
    api
      .runtimeGetConfig()
      .then((cfg) => {
        setActiveRuntime(cfg.active_runtime === "omega" ? "omega" : "invariagate_native");
      })
      .catch(() => {});
  }, [settingsOpen]);

  const switchRuntimeQuick = (next: "invariagate_native" | "omega") => {
    setActiveRuntime(next);
    void api
      .runtimeSaveConfig({ active_runtime: next })
      .then(() => {
        pushToast(
          "info",
          next === "omega" ? "Switched to Omega" : "Switched to InvariaGate Native",
          next === "omega"
            ? "Agents & OpenGround now route through Future AGI Omega (parallel sidecar)."
            : "Agents & OpenGround now run natively in Rust."
        );
      })
      .catch((err) => {
        pushToast("error", "Runtime switch failed", String(err));
      });
  };
  const [providerTab, setProviderTab] = useState<"llm" | "mcp">("llm");
  const [session, setSession] = useState<DemoSession | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as DemoSession) : null;
    } catch {
      return null;
    }
  });
  const [scenariosPaneOpen, setScenariosPaneOpen] = useState(true);
  const [settingsTab, setSettingsTab] = useState<
    "providers" | "runtime" | "databases" | "integrations" | "webhooks" | "security" | "policy" | "data"
  >("providers");
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalSpansSignal, setTerminalSpansSignal] = useState(0);
  const [hitlFilterTraceId, setHitlFilterTraceId] = useState<string | null>(null);
  const [killSwitchActive, setKillSwitchActive] = useState(false);

  useEffect(() => {
    let active = true;
    const syncKs = () => {
      api
        .getGuardStatus()
        .then((s) => {
          if (active) setKillSwitchActive(Boolean(s.kill_switch.global_enabled));
        })
        .catch(() => {});
    };
    syncKs();
    const timer = window.setInterval(syncKs, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [settingsOpen]);

  const [mode, setMode] = useState<"baseline" | "invariagate">("invariagate");
  const [provider, setProvider] = useState("");
  const [chaosMode, setChaosMode] = useState("502_HTML");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [inboundEvents, setInboundEvents] = useState<InboundEvent[]>([]);
  const [customScenarios, setCustomScenarios] = useState<Scenario[]>(() => loadCustomScenarios());
  const allScenarios = [...customScenarios, ...scenarios];
  const [selected, setSelected] = useState<Scenario | null>(null);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [latestDetail, setLatestDetail] = useState<TraceDetail | null>(null);

  const [hitl, setHitl] = useState<HitlItem[]>([]);
  const [traces, setTraces] = useState<TraceSummary[]>([]);
  const [ledger, setLedger] = useState<LedgerReceipt[]>([]);
  const [ledgerStatus, setLedgerStatus] = useState<LedgerVerifyResult | null>(null);
  const [providers, setProviders] = useState<ProviderStatus[]>([]);
  const [inventory, setInventory] = useState<SavedProviderEntry[]>(() => loadInventory());
  const [activeInventoryId, setActiveInventoryId] = useState<string>(
    () => loadInventory()[0]?.id ?? ""
  );
  const [activeModel, setActiveModel] = useState<string>(
    () => loadInventory()[0]?.selectedModel ?? ""
  );
  const [thinking, setThinking] = useState(false);
  const [policyText, setPolicyText] = useState("");
  const [policyHash, setPolicyHash] = useState("");
  const [snapshot, setSnapshot] = useState<{
    accounts: Record<string, unknown>[];
    subscriptions: Record<string, unknown>[];
    orders: Record<string, unknown>[];
    tickets: Record<string, unknown>[];
  } | null>(null);

  const [liveSync, setLiveSync] = useState<"connecting" | "live" | "offline">("connecting");
  const [lastLiveEvent, setLastLiveEvent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waitingJobs, setWaitingJobs] = useState<QueuedJob[]>([]);
  const [activeWorkers, setActiveWorkers] = useState<ActiveWorkerJob[]>([]);
  const [slotHistory, setSlotHistory] = useState<Record<number, SlotLastRun>>({});
  const [maxWorkers, setMaxWorkers] = useState(4);
  const [queuePaused, setQueuePaused] = useState(false);
  const [depthHistory, setDepthHistory] = useState<number[]>(() => Array(24).fill(0));
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return (localStorage.getItem("invariagate-theme") as "dark" | "light") || "dark";
    } catch {
      return "dark";
    }
  });

  const pushToast = (kind: ToastKind, title: string, detail?: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("invariagate-theme", theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    if (!resizingDrawer) return;
    let rafId = 0;
    const onMove = (ev: PointerEvent) => {
      const next = Math.min(760, Math.max(300, Math.round(window.innerWidth - ev.clientX - 10)));
      widthDraftRef.current = next;
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (drawerElRef.current) {
            drawerElRef.current.style.width = `${widthDraftRef.current}px`;
          }
        });
      }
    };
    const onUp = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      setResizingDrawer(false);
      setDrawerWidth(widthDraftRef.current);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [resizingDrawer]);

  useEffect(() => {
    try {
      localStorage.setItem("invariagate-drawer-width", String(drawerWidth));
    } catch {
      // ignore storage errors
    }
  }, [drawerWidth]);

  useEffect(() => {
    if (!resizingSidebar) return;
    let rafId = 0;
    const onMove = (ev: PointerEvent) => {
      const next = Math.min(480, Math.max(220, Math.round(ev.clientX - 10)));
      sidebarDraftRef.current = next;
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (sidebarElRef.current) {
            sidebarElRef.current.style.width = `${sidebarDraftRef.current}px`;
          }
        });
      }
    };
    const onUp = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      setResizingSidebar(false);
      setSidebarWidth(sidebarDraftRef.current);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [resizingSidebar]);

  useEffect(() => {
    try {
      localStorage.setItem("invariagate-sidebar-width", String(sidebarWidth));
    } catch {
      // ignore storage errors
    }
  }, [sidebarWidth]);

  const refreshAll = async () => {
    try {
      const [sc, h, tr, ld, lv, pr, pol, snap, inb] = await Promise.all([
        api.listScenarios(),
        api.listHitlQueue("pending"),
        api.listTraces(40),
        api.listLedgerEntries(100),
        api.verifyLedger(),
        api.detectProviders(),
        api.getPolicy(),
        api.getStateSnapshot(),
        api.listInboundEvents(50).catch(() => [] as InboundEvent[])
      ]);
      setScenarios(sc);
      setInboundEvents(inb);
      setHitl(h);
      setTraces(tr);
      setLedger(ld);
      setLedgerStatus(lv);
      setProviders(pr);
      const preferred =
        pr.find((p) => p.id === "nvidia-nim" && p.available) ??
        pr.find((p) => p.id === "opencode" && p.available) ??
        pr.find((p) => p.id === "codex" && p.available);
      if (preferred && !pr.some((p) => p.id === provider && p.available)) {
        setProvider(preferred.id);
      }
      setPolicyText(JSON.stringify(pol.config, null, 2));
      setPolicyHash(pol.hash);
      setSnapshot(snap);
    } catch {
      // browser preview outside Tauri shell
    }
  };

  useEffect(() => {
    void refreshAll();
    let es: EventSource | null = null;
    try {
      es = new EventSource("http://127.0.0.1:8787/api/events/sse");
      es.addEventListener("connected", () => setLiveSync("live"));
      es.addEventListener("monitor", (ev) => {
        setLiveSync("live");
        try {
          const parsed = JSON.parse((ev as MessageEvent).data) as {
            event?: string;
            data?: InboundEvent;
          };
          if (parsed.event) setLastLiveEvent(parsed.event);
          // Never fire 8 SQLite/IPC queries on fine-grained live agent stream events
          if (parsed.event === "agent_stream") return;
          // Auto-enqueue real external inbound requests arriving via POST /api/v1/ingest!
          if (parsed.event === "inbound_request" && parsed.data?.job_id) {
            const incoming = parsed.data;
            const prioNum = incoming.priority === "P0" ? 0 : incoming.priority === "P1" ? 1 : 2;
            setInboundEvents((prev) =>
              prev.some((x) => x.job_id === incoming.job_id) ? prev : [incoming, ...prev]
            );
            setWaitingJobs((prev) => {
              if (prev.some((j) => j.id === incoming.job_id)) return prev;
              const contextLines = [
                `[INBOUND EVENT]`,
                `channel: ${incoming.channel}`,
                `tenant_id: ${incoming.tenant_id}`,
                `priority: ${incoming.priority}`,
                incoming.thread_id ? `thread_id: ${incoming.thread_id}` : null,
                incoming.sender_email ? `sender_email: ${incoming.sender_email}` : null,
                incoming.sender_name ? `sender_name: ${incoming.sender_name}` : null,
                incoming.sender_id ? `sender_id: ${incoming.sender_id}` : null,
                `verified_user: ${Boolean(incoming.verified_user)}`,
                ``,
                `message:`,
                incoming.message
              ].filter((line) => line !== null);
              const next: QueuedJob = {
                id: incoming.job_id,
                title: `[${incoming.channel.toUpperCase()}] ${incoming.message.slice(0, 48)}`,
                chaosMode,
                userRequest: contextLines.join("\n"),
                priority: prioNum,
                enqueuedAt: Date.now()
              };
              return [...prev, next].sort((a, b) => {
                const pa = a.priority ?? 2;
                const pb = b.priority ?? 2;
                return pa !== pb ? pa - pb : a.enqueuedAt - b.enqueuedAt;
              });
            });
            pushToast(
              "info",
              `Inbound ${incoming.channel.toUpperCase()} (${incoming.priority})`,
              `${incoming.sender_email ?? incoming.tenant_id} -> queued`
            );
            return;
          }
        } catch {
          // ignore
        }
        void refreshAll();
      });
      es.onerror = () => setLiveSync("offline");
    } catch {
      setLiveSync("offline");
    }
    return () => {
      if (es) es.close();
    };
  }, []);

  // Sample real queue depth for live SVG sparkline every 2s
  useEffect(() => {
    const id = window.setInterval(() => {
      setDepthHistory((prev) => [
        ...prev.slice(-29),
        waitingJobs.length + activeWorkers.length
      ]);
    }, 2000);
    return () => window.clearInterval(id);
  }, [waitingJobs.length, activeWorkers.length]);

  // Automatic parallel worker dispatcher: fills ALL free worker slots up to maxWorkers immediately
  useEffect(() => {
    if (queuePaused) return;
    if (waitingJobs.length === 0) return;
    const freeCount = maxWorkers - activeWorkers.length;
    if (freeCount <= 0) return;

    const usedSlots = new Set(activeWorkers.map((w) => w.slot));
    const toLaunch: Array<{ slot: number; job: QueuedJob }> = [];
    let slotCursor = 1;
    // Priority-first (P0 S0/inject > P1 chaos > P2 ops/idem), then FIFO by enqueuedAt
    const orderedWaiting = [...waitingJobs].sort((a, b) => {
      const pa = a.priority ?? 2;
      const pb = b.priority ?? 2;
      if (pa !== pb) return pa - pb;
      return a.enqueuedAt - b.enqueuedAt;
    });
    for (const job of orderedWaiting) {
      if (toLaunch.length >= freeCount) break;
      while (usedSlots.has(slotCursor) && slotCursor <= maxWorkers) {
        slotCursor += 1;
      }
      if (slotCursor > maxWorkers) break;
      usedSlots.add(slotCursor);
      toLaunch.push({ slot: slotCursor, job });
    }
    if (toLaunch.length === 0) return;

    const launchedIds = new Set(toLaunch.map((x) => x.job.id));
    const remaining = waitingJobs.filter((j) => !launchedIds.has(j.id));
    const workerProvider = provider || "nvidia-nim";

    setWaitingJobs(remaining);
    setActiveWorkers((prev) => [
      ...prev,
      ...toLaunch.map(({ slot, job }) => ({
        slot,
        job,
        provider: workerProvider,
        startedAt: Date.now()
      }))
    ]);
    setDepthHistory((prev) => [
      ...prev.slice(-29),
      remaining.length + activeWorkers.length + toLaunch.length
    ]);

    for (const { slot, job } of toLaunch) {
      void (async () => {
        try {
          // Run the REAL autonomous streaming agent loop (LLM chooses tools & parallel subagents!)
          const res = await api.runAutonomousWorker({
            job_id: job.id,
            slot,
            user_request: job.userRequest,
            chaos_mode: job.chaosMode,
            model: activeModel || null
          });
          const verdict = res.error
            ? "ERROR"
            : res.verdict ?? (res.paused_for_hitl ? "HELD" : "UNVERIFIED");
          setSlotHistory((prev) => ({
            ...prev,
            [slot]: {
              title: job.title,
              verdict,
              latencyMs: res.total_latency_ms,
              traceId: res.trace_id ?? "",
              prompt: job.userRequest,
              agentResult: res
            }
          }));
          if (res.trace_id) {
            const detail = await api.getTraceDetail(res.trace_id).catch(() => null);
            if (detail) setLatestDetail(detail);
          }
          pushToast(
            res.error
              ? "error"
              : verdict === "VERIFIED"
                ? "success"
                : verdict === "S0_BLOCKED" || verdict === "HELD"
                  ? "warning"
                  : "info",
            res.error ? "Agent Error" : verdict,
            `${job.title} · ${res.tools_called} tools · ${res.total_latency_ms}ms`
          );
          await refreshAll();
        } catch (err) {
          setSlotHistory((prev) => ({
            ...prev,
            [slot]: {
              title: job.title,
              verdict: "ERROR",
              latencyMs: Date.now() - (activeWorkers.find((w) => w.job.id === job.id)?.startedAt ?? Date.now()),
              traceId: "",
              prompt: job.userRequest
            }
          }));
          pushToast("error", "Worker failed", String(err));
        } finally {
          setActiveWorkers((prev) => prev.filter((w) => w.job.id !== job.id));
        }
      })();
    }
  }, [queuePaused, waitingJobs, activeWorkers, maxWorkers, mode, provider]);

  const scenarioPriority = (sc?: Scenario): number => {
    const cat = (sc?.category ?? "").toLowerCase();
    if (cat.includes("s0") || cat.includes("inject") || cat.includes("policy")) return 0;
    if (cat.includes("chaos")) return 1;
    return 2;
  };

  const enqueueScenarioJob = (sc?: Scenario) => {
    const target = sc ?? selected ?? allScenarios[Math.floor(Math.random() * Math.max(1, allScenarios.length))];
    if (!target) return;
    const job: QueuedJob = {
      id: `job_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title: target.title,
      chaosMode: sc ? sc.default_chaos : chaosMode,
      userRequest: target.user_request,
      priority: scenarioPriority(target),
      scenario: target,
      enqueuedAt: Date.now()
    };
    setWaitingJobs((prev) =>
      [...prev, job].sort((a, b) => {
        const pa = a.priority ?? 2;
        const pb = b.priority ?? 2;
        return pa !== pb ? pa - pb : a.enqueuedAt - b.enqueuedAt;
      })
    );
    setDepthHistory((prev) => [...prev.slice(-29), waitingJobs.length + activeWorkers.length + 1]);
  };

  // Power-user keyboard shortcuts (S-04): Ctrl+Enter, Ctrl+Shift+B, Ctrl+`, Ctrl+Shift+V
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key === "Enter") {
        e.preventDefault();
        void execute();
      } else if (e.key === "`") {
        e.preventDefault();
        setTerminalOpen((v) => !v);
      } else if (e.shiftKey && e.key.toLowerCase() === "v") {
        e.preventDefault();
        openDrawerTab("ledger");
        void api.verifyLedger().then((res) => {
          setLedgerStatus(res);
          pushToast(
            res.valid ? "success" : "error",
            res.valid ? "Audit Ledger Valid" : "Tampering Detected",
            `${res.total_records} records verified`
          );
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const execute = async (overrideScenario?: Scenario) => {
    if (busy) return;
    const sc = overrideScenario ?? selected;
    if (!sc) return;

    setBusy(true);
    try {
      const res = await api.executeRun({
        scenario_id: sc.id,
        user_request: sc.user_request,
        mode,
        provider: provider || "nvidia-nim",
        model: activeModel || null,
        chaos_mode: overrideScenario ? overrideScenario.default_chaos : chaosMode,
        scenario_override: {
          action_type: sc.action_type,
          target_id: sc.target_id,
          ticket_id: sc.ticket_id ?? null,
          params: sc.params,
          idempotency_key: `${sc.idempotency_key}_${Date.now()}`,
          claimed_summary: `Completed ${sc.title}`
        }
      });
      setRunResult(res);
      const detail = await api.getTraceDetail(res.trace_id);
      setLatestDetail(detail);
      pushToast(
        res.verdict === "VERIFIED"
          ? "success"
          : res.verdict === "S0_BLOCKED"
            ? "warning"
            : "error",
        res.verdict,
        `${res.trace_id} | ${res.verify_latency_ms}ms verify`
      );
      if (res.hitl_item) {
        openDrawerTab("hitl");
      }
      await refreshAll();
    } catch (err) {
      pushToast("error", "Execution failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleHitl = async (
    id: string,
    decision: "approve" | "reject" | "retry",
    reviewerNote?: string
  ) => {
    const resolved = await api.resolveHitlItem(
      id,
      decision,
      reviewerNote || `Resolved in workbench (${decision})`
    );
    pushToast(decision === "approve" ? "success" : "warning", `HITL ${decision}`, id);
    await refreshAll();

    // Auto-resume the agent right where it left off after human approval/decision!
    const pausedSlot = Object.values(slotHistory).find(
      (s) => s.traceId && s.traceId === resolved.trace_id
    );
    const resumePrompt = [
      `[CONTINUATION AFTER HUMAN REVIEW]`,
      `Trace: ${resolved.trace_id}`,
      `Human decision: ${decision.toUpperCase()}`,
      reviewerNote ? `Reviewer note: ${reviewerNote}` : null,
      pausedSlot?.prompt ? `Original request: ${pausedSlot.prompt}` : null,
      `Confirm the current state from the database using read-only tools and write a concise final closing summary for the customer.`
    ]
      .filter(Boolean)
      .join("\n");

    setWaitingJobs((prev) => [
      {
        id: `resume_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        title: `Resume: ${pausedSlot?.title ?? resolved.trace_id}`,
        chaosMode: "NONE",
        userRequest: resumePrompt,
        priority: 0,
        enqueuedAt: Date.now()
      },
      ...prev
    ]);
  };

  const toggleThemeAnimated = (e: React.MouseEvent<HTMLButtonElement>) => {
    const nextTheme: "dark" | "light" = theme === "dark" ? "light" : "dark";
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };

    if (!doc.startViewTransition || prefersReduced) {
      document.documentElement.classList.add("theme-transitioning");
      setTheme(nextTheme);
      window.setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
      }, 420);
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || rect.left + rect.width / 2;
    const y = e.clientY || rect.top + rect.height / 2;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const transition = doc.startViewTransition(() => {
      document.documentElement.setAttribute("data-theme", nextTheme);
      setTheme(nextTheme);
    });

    void transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`
          ]
        },
        {
          duration: 520,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)"
        }
      );
    });
  };

  const verdictBadge = (verdict: string) => {
    if (verdict === "VERIFIED")
      return (
        <span className="inline-flex items-center gap-1 rounded-lg bg-verified/15 px-2 py-0.5 text-[11px] font-semibold text-verified">
          <CheckCircle2 className="h-3.5 w-3.5" /> VERIFIED
        </span>
      );
    if (verdict === "S0_BLOCKED")
      return (
        <span className="inline-flex items-center gap-1 rounded-lg bg-blocked/15 px-2 py-0.5 text-[11px] font-semibold text-blocked">
          <ShieldAlert className="h-3.5 w-3.5" /> S0_BLOCKED
        </span>
      );
    return (
      <span className="inline-flex items-center gap-1 rounded-lg bg-mismatch/15 px-2 py-0.5 text-[11px] font-semibold text-mismatch">
        <XCircle className="h-3.5 w-3.5" /> {verdict}
      </span>
    );
  };

  if (!session) {
    return (
      <LoginPage
        onLogin={(next) => {
          setSession(next);
          pushToast("success", `Welcome, ${next.name}`, next.role);
        }}
      />
    );
  }

  return (
    <div className="ambient-backdrop flex h-screen flex-col overflow-hidden text-primary">
      <TitleBar liveSync={liveSync} />
      <div className="flex min-h-0 flex-1 gap-2.5 overflow-hidden p-2.5">
      {/* LEFT SIDEBAR: App Navigation Bar (Floating Rounded-Rectangle Panel) */}
      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <div className="flex shrink-0 items-stretch">
            <motion.aside
              ref={sidebarElRef}
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.16 }}
              style={{
                width: Math.min(260, Math.max(190, sidebarWidth)),
                willChange: resizingSidebar ? "width" : "auto"
              }}
              className={`glass-surface flex shrink-0 flex-col overflow-hidden rounded-2xl ${
                resizingSidebar ? "transition-none" : ""
              }`}
            >
            <div className="flex h-13 shrink-0 items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <img
                  src={brandLogo}
                  alt="InvariaGate"
                  className="h-7 w-7 shrink-0 select-none object-contain"
                />
                <span className="text-sm font-semibold tracking-tight">
                  Invaria<span className="text-accent">Gate</span>
                </span>
              </div>
              <button
                onClick={() => setSidebarOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                aria-label="Hide sidebar"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>

            <div className="px-3 pb-2">
              <button
                onClick={() => {
                  setSettingsOpen(false);
                  setHistoryOpen(false);
                  setHealthOpen(false);
                  setWorkflowsOpen(false);
                  setToolsOpen(false);
                  setMcpOpen(false);
                  setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                  setSelected(null);
                  setRunResult(null);
                  setScenariosPaneOpen(true);
                }}
                className="flex w-full items-center gap-2 rounded-xl border border-subtle bg-elevated/60 px-3 py-2 text-xs font-medium text-primary transition hover:border-accent/40 hover:bg-elevated"
              >
                <Plus className="h-3.5 w-3.5 text-accent" /> New verification run
              </button>
            </div>

            <nav className="min-h-0 flex-1 space-y-4 overflow-y-auto px-2.5 py-2 text-xs">
              {/* WORKSPACE */}
              <div className="space-y-0.5">
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/80">
                  Workspace
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setHealthOpen(false);
                    setWorkflowsOpen(false);
                    setToolsOpen(false);
                    setMcpOpen(false);
                    setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                    setScenariosPaneOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && !historyOpen && !healthOpen && !workflowsOpen && !toolsOpen && !mcpOpen && !openGroundOpen && !futureAgiOpen
                      ? "border border-accent/35 bg-accent/10 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Workflow className="h-3.5 w-3.5 text-accent" />
                    <span>Queue &amp; Agents</span>
                  </span>
                  {activeWorkers.length + waitingJobs.length > 0 && (
                    <span className="rounded-md bg-accent/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-accent">
                      {activeWorkers.length + waitingJobs.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHealthOpen(false);
                    setWorkflowsOpen(false);
                    setToolsOpen(false);
                    setMcpOpen(false);
                    setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                    setHistoryOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && historyOpen
                      ? "border border-sky-500/40 bg-sky-500/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <History className="h-3.5 w-3.5 text-sky-400" />
                    <span>Case History</span>
                  </span>
                  <span className="rounded-md border border-subtle bg-canvas/70 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                    {traces.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setWorkflowsOpen(false);
                    setToolsOpen(false);
                    setMcpOpen(false);
                    setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                    setHealthOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && healthOpen
                      ? "border border-verified/40 bg-verified/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Activity className="h-3.5 w-3.5 text-verified" />
                    <span>System Health</span>
                  </span>
                  <span className="rounded-md border border-verified/35 bg-verified/12 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-verified">
                    LIVE
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setHealthOpen(false);
                    setToolsOpen(false);
                    setMcpOpen(false);
                    setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                    setWorkflowsOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && workflowsOpen
                      ? "border border-violet-500/40 bg-violet-500/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Workflow className="h-3.5 w-3.5 text-violet-400" />
                    <span>Workflows</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setHealthOpen(false);
                    setWorkflowsOpen(false);
                    setMcpOpen(false);
                    setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                    setToolsOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && toolsOpen
                      ? "border border-cyan-500/40 bg-cyan-500/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Wrench className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Tools</span>
                  </span>
                  <span className="rounded-md border border-subtle bg-canvas/70 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                    22
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setHealthOpen(false);
                    setWorkflowsOpen(false);
                    setToolsOpen(false);
                    setOpenGroundOpen(false);
                  setFutureAgiOpen(false);
                    setMcpOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && mcpOpen
                      ? "border border-accent/40 bg-accent/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Zap className="h-3.5 w-3.5 text-amber-500" />
                    <span>MCP Marketplace</span>
                  </span>
                  <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[9px] text-amber-500">
                    SDK
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setHealthOpen(false);
                    setWorkflowsOpen(false);
                    setToolsOpen(false);
                    setMcpOpen(false);
                    setFutureAgiOpen(false);
                    setOpenGroundOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && openGroundOpen
                      ? "border border-accent/40 bg-accent/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles className="h-3.5 w-3.5 text-fuchsia-500" />
                    <span>OpenGround</span>
                  </span>
                  <span className="rounded-md border border-fuchsia-500/30 bg-fuchsia-500/10 px-1.5 py-0.5 font-mono text-[9px] text-fuchsia-500">
                    LIVE
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsOpen(false);
                    setHistoryOpen(false);
                    setHealthOpen(false);
                    setWorkflowsOpen(false);
                    setToolsOpen(false);
                    setMcpOpen(false);
                    setOpenGroundOpen(false);
                    setFutureAgiOpen(true);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    !settingsOpen && futureAgiOpen
                      ? "border border-accent/40 bg-accent/12 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Layers className="h-3.5 w-3.5 text-indigo-500" />
                    <span>Future AGI</span>
                  </span>
                  <span className="rounded-md border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[9px] text-indigo-500">
                    5
                  </span>
                </button>
              </div>

            </nav>

            {/* Pinned Sidebar Footer (FreeHand style) */}
            <footer className="flex shrink-0 items-center justify-between border-t border-subtle px-3 py-2.5 text-xs">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setSettingsOpen((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-lg px-2 py-1 transition ${
                    settingsOpen
                      ? "bg-accent/15 text-accent"
                      : "text-muted hover:bg-elevated hover:text-primary"
                  }`}
                >
                  <Settings className="h-3.5 w-3.5" /> Settings
                </button>
                <button
                  onClick={() => {
                    try {
                      localStorage.removeItem(SESSION_STORAGE_KEY);
                    } catch {
                      // ignore
                    }
                    setSession(null);
                  }}
                  title={`Sign out (${session.email})`}
                  aria-label="Sign out"
                  className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-primary"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <Tooltip label={lastLiveEvent ? `SSE: ${lastLiveEvent}` : "Live SSE"}>
                  <span className="flex items-center gap-1 rounded-lg border border-subtle px-1.5 py-0.5 font-mono text-[10px]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        liveSync === "live" ? "ig-live-dot bg-verified" : "bg-muted"
                      }`}
                    />
                    {liveSync === "live" ? "LIVE" : "LOCAL"}
                  </span>
                </Tooltip>
                <Tooltip label={theme === "dark" ? "Light theme" : "Dark theme"}>
                  <motion.button
                    whileTap={{ scale: 0.88 }}
                    onClick={toggleThemeAnimated}
                    aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                    className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                  >
                    <AnimatePresence mode="wait" initial={false}>
                      <motion.span
                        key={theme}
                        initial={{ rotate: -65, scale: 0.5, opacity: 0 }}
                        animate={{ rotate: 0, scale: 1, opacity: 1 }}
                        exit={{ rotate: 65, scale: 0.5, opacity: 0 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="flex items-center justify-center"
                      >
                        {theme === "dark" ? (
                          <Sun className="h-3.5 w-3.5 text-accent" />
                        ) : (
                          <Moon className="h-3.5 w-3.5 text-accentDeep" />
                        )}
                      </motion.span>
                    </AnimatePresence>
                  </motion.button>
                </Tooltip>
              </div>
            </footer>
            </motion.aside>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize left scenarios sidebar"
              title="Drag to resize (double-click to reset)"
              onPointerDown={() => setResizingSidebar(true)}
              onDoubleClick={() => setSidebarWidth(264)}
              className="group -mx-1 z-20 flex w-2.5 cursor-col-resize items-center justify-center"
            >
              <span
                className={`h-12 w-1 rounded-full transition ${
                  resizingSidebar
                    ? "bg-accent shadow-[0_0_10px_rgba(249,115,22,0.55)]"
                    : "bg-subtle/70 group-hover:bg-accent/80"
                }`}
              />
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* CENTER WORKSPACE (Floating Rounded-Rectangle Panel) */}
      <div className="glass-surface flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl">
        <header className="relative z-30 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-subtle/70 px-4 py-2">
          <div className="flex min-w-[min(100%,20rem)] flex-1 items-center gap-2">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                aria-label="Show sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            {!settingsOpen && !historyOpen && !healthOpen && !workflowsOpen && !toolsOpen && !mcpOpen && !openGroundOpen && !futureAgiOpen && (
              <button
                type="button"
                onClick={() => setScenariosPaneOpen((v) => !v)}
                title="Toggle Scenarios pane"
                className={`flex h-7 items-center gap-1.5 rounded-xl border px-2 text-[11px] font-medium transition ${
                  scenariosPaneOpen
                    ? "border-accent/40 bg-accent/10 text-accent"
                    : "border-subtle bg-elevated/60 text-muted hover:text-primary"
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Inbox</span>
              </button>
            )}
            <h1 className="min-w-0 flex-1 truncate text-sm font-semibold">
              {settingsOpen
                ? "Settings"
                : historyOpen
                  ? "Case History & Closing Desk"
                  : healthOpen
                    ? "System Health & Live Integrations"
                    : workflowsOpen
                      ? "Multi-Domain Custom Workflows"
                      : toolsOpen
                        ? "Typed Agent Tools Explorer (22)"
                        : mcpOpen
                          ? "MCP Marketplace & Composio SDK"
                          : openGroundOpen
                            ? "OpenGround"
                            : futureAgiOpen
                              ? "Future AGI Stack"
                              : selected
                              ? selected.title
                              : "Queue Control Center"}
            </h1>
            {!settingsOpen && !historyOpen && !healthOpen && !workflowsOpen && !toolsOpen && !mcpOpen && (
              <div
                role="tablist"
                aria-label="Quick agent runtime switch"
                className="relative ml-2 inline-flex shrink-0 items-center rounded-xl border border-subtle bg-elevated/70 p-0.5 text-[11px]"
              >
                {(
                  [
                    { id: "invariagate_native", label: "InvariaGate", icon: Cpu },
                    { id: "omega", label: "Omega", icon: Sparkles }
                  ] as const
                ).map((rt) => {
                  const isActive = activeRuntime === rt.id;
                  const Icon = rt.icon;
                  return (
                    <button
                      key={rt.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => switchRuntimeQuick(rt.id)}
                      className={`relative z-10 inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 font-semibold transition-colors ${
                        isActive ? "text-primary" : "text-muted hover:text-primary"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="headerRuntimeSlide"
                          transition={{ type: "spring", stiffness: 460, damping: 34 }}
                          className="absolute inset-0 -z-10 rounded-lg border border-accent/40 bg-panel shadow-sm"
                        />
                      )}
                      <Icon className={`h-3 w-3 ${isActive ? "text-accent" : "text-muted"}`} />
                      <span>{rt.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex max-w-full shrink-0 flex-wrap items-center gap-1.5">
            <ComposerModelPicker
              inventory={inventory}
              activeProviderId={activeInventoryId}
              activeModel={activeModel}
              thinking={thinking}
              direction="down"
              align="right"
              onSelect={(entryId, model, entry) => {
                setActiveInventoryId(entryId);
                setActiveModel(model);
                if (entry.isCli) {
                  setProvider(entry.cliCommand || "opencode");
                } else if (entryId === "nvidia-nim") {
                  setProvider("nvidia-nim");
                  void api
                    .saveSettings({ nvidiaModel: model })
                    .then((updated) => setProviders(updated))
                    .catch(() => {});
                }
                pushToast("info", "Model Selected", `${entry.name} · ${model}`);
              }}
              onToggleThinking={setThinking}
              onOpenProviders={() => {
                setSettingsTab("providers");
                setSettingsOpen(true);
              }}
            />
            <AnimatedSelect
              value={chaosMode}
              onChange={setChaosMode}
              direction="down"
              align="right"
              prefix="Chaos:"
              title="Inject downstream fault mode"
              options={CHAOS_MODES.map((c) => ({
                value: c,
                label: c
              }))}
            />

            {killSwitchActive && (
              <button
                onClick={() => {
                  setHistoryOpen(false);
                  setSettingsOpen(true);
                  setSettingsTab("security");
                }}
                className="inline-flex animate-pulse items-center gap-1.5 rounded-xl border border-blocked/60 bg-blocked/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-blocked hover:bg-blocked/25"
                title="Emergency Kill Switch is active - click to manage"
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Kill Switch ON
              </button>
            )}

            {/* Mode Toggle Pill */}
            <div className="relative flex rounded-xl border border-subtle bg-elevated/60 p-0.5 text-[11px]">
              {(["baseline", "invariagate"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={`relative rounded-lg px-2.5 py-1 font-semibold transition ${
                    mode === m
                      ? m === "baseline"
                        ? "text-mismatch"
                        : "text-verified"
                      : "text-muted hover:text-primary"
                  }`}
                >
                  {mode === m && (
                    <motion.span
                      layoutId="modePill"
                      transition={{ type: "spring", stiffness: 460, damping: 34 }}
                      className={`absolute inset-0 rounded-lg ${
                        m === "baseline"
                          ? "border border-mismatch/40 bg-mismatch/15"
                          : "border border-verified/40 bg-verified/15"
                      }`}
                    />
                  )}
                  <span className="relative z-10">{m === "baseline" ? "Baseline" : "InvariaGate"}</span>
                </button>
              ))}
            </div>

            <button
              onClick={() => setDrawerOpen((v) => !v)}
              className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
              aria-label="Toggle right workbench drawer"
            >
              {drawerOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Middle Panel Body: Inline Settings OR Case History OR Scenarios Rail + Live Queue Control Center */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {!settingsOpen && historyOpen ? (
            <HistoryReviewPage traces={traces} onToast={pushToast} />
          ) : !settingsOpen && healthOpen ? (
            <SystemHealthPage
              onToast={pushToast}
              onOpenSettingsTab={(tab) => {
                setHealthOpen(false);
                setHistoryOpen(false);
                setWorkflowsOpen(false);
                setToolsOpen(false);
                setSettingsOpen(true);
                setSettingsTab(tab);
              }}
            />
          ) : !settingsOpen && workflowsOpen ? (
            <WorkflowsPage onToast={pushToast} />
          ) : !settingsOpen && toolsOpen ? (
            <ToolsExplorerPage onToast={pushToast} />
          ) : !settingsOpen && mcpOpen ? (
            <McpMarketplacePage
              onToast={pushToast}
              onOpenMcpSettings={() => {
                setMcpOpen(false);
                setSettingsTab("providers");
                setProviderTab("mcp");
                setSettingsOpen(true);
              }}
            />
          ) : !settingsOpen && futureAgiOpen ? (
            <FutureAgiStackPanel
              traceCount={traces.length}
              spanCount={runResult?.spans?.length ?? 0}
              onOpenRuntimeSettings={() => {
                setFutureAgiOpen(false);
                setSettingsTab("runtime");
                setSettingsOpen(true);
              }}
              onToast={pushToast}
            />
          ) : !settingsOpen && openGroundOpen ? (
            <div className="flex min-h-0 flex-1 justify-center overflow-hidden p-4">
              <div className="flex min-h-0 w-full max-w-[794px] flex-1 flex-col overflow-hidden">
                <OpenUiChatPanel
                  traces={traces}
                  activeProvider={provider || "offline-demo"}
                  activeModel={activeModel}
                  initialOpenUiLang={runResult?.openui_lang}
                  initialTraceId={runResult?.trace_id}
                  onToast={pushToast}
                />
              </div>
            </div>
          ) : settingsOpen ? (
            <motion.div
              key="inline-settings"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.16 }}
              className="flex min-h-0 min-w-0 flex-1 overflow-hidden"
            >
              {/* Left Settings Nav */}
              <aside className="flex w-48 shrink-0 flex-col border-r border-subtle/70 bg-canvas/25 p-3">
                <div className="mb-2.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Settings
                </div>
                <nav className="space-y-1 text-xs">
                  {(
                    [
                      { id: "providers", label: "Providers", icon: Cpu, color: "text-accent" },
                      { id: "runtime", label: "Agent Runtime", icon: Workflow, color: "text-cyan-400" },
                      { id: "databases", label: "Databases", icon: DbIcon, color: "text-verified" },
                      { id: "integrations", label: "Companies & SaaS", icon: Building2, color: "text-indigo-400" },
                      { id: "webhooks", label: "Webhooks & Channels", icon: Webhook, color: "text-violet-400" },
                      { id: "security", label: "Security & Guard", icon: ShieldAlert, color: "text-rose-400" },
                      { id: "policy", label: "Policy Rules", icon: ShieldCheck, color: "text-emerald-400" },
                      { id: "data", label: "Data & Reset", icon: HardDrive, color: "text-sky-400" }
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setSettingsTab(item.id)}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left font-medium transition ${
                          settingsTab === item.id
                            ? "bg-panel text-primary shadow-sm ring-1 ring-accent/40"
                            : "text-muted hover:bg-panel/60 hover:text-primary"
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${item.color}`} />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </nav>
                <div className="mt-auto px-2 pt-3 font-mono text-[10px] text-muted">
                  InvariaGate v{__APP_VERSION__}
                </div>
              </aside>

              {/* Right Settings Content Pane */}
              <section className="flex min-w-0 flex-1 flex-col overflow-hidden">
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-subtle/70 px-5">
                  {settingsTab === "providers" ? (
                    <div
                      role="tablist"
                      aria-label="Provider type"
                      className="relative inline-flex items-center rounded-xl border border-subtle bg-elevated/70 p-0.5"
                    >
                      {(
                        [
                          { id: "llm", label: "LLM Providers" },
                          { id: "mcp", label: "MCP Providers" },
                        ] as const
                      ).map((tab) => {
                        const active = providerTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setProviderTab(tab.id)}
                            className={`relative z-10 rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                              active ? "text-primary" : "text-muted hover:text-primary"
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="providerKindSlide"
                                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                                className="absolute inset-0 -z-10 rounded-lg border border-subtle bg-panel shadow-sm"
                              />
                            )}
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <h2 className="text-sm font-semibold text-primary">
                      {settingsTab === "runtime"
                        ? "Agent Execution Runtime (InvariaGate Native / Omega)"
                        : settingsTab === "databases"
                          ? "Database Connections"
                        : settingsTab === "integrations"
                          ? "Multi-Company Tenants & SaaS Connectors"
                          : settingsTab === "webhooks"
                            ? "Signed Webhooks (HMAC-SHA256)"
                            : settingsTab === "security"
                              ? "Security Gateway, Kill Switch & Regression"
                              : settingsTab === "policy"
                                ? "Policy-as-Code (invariants.json)"
                                : "Data & Local Storage"}
                    </h2>
                  )}
                  <button
                    onClick={() => setSettingsOpen(false)}
                    className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                    aria-label="Close settings"
                    title="Back to Queue & Agents"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-5 text-xs">
                  {settingsTab === "providers" && providerTab === "llm" && (
                    <ProviderSetupPanel
                      onToast={pushToast}
                      onInventoryChange={(next) => {
                        setInventory(next);
                        if (next.length > 0 && !next.some((e) => e.id === activeInventoryId)) {
                          setActiveInventoryId(next[0].id);
                          setActiveModel(next[0].selectedModel);
                        }
                      }}
                      onSaveKey={async (familyId, key, model) => {
                        if (familyId === "nvidia-nim") {
                          const updated = await api.saveSettings({
                            nvidiaApiKey: key || undefined,
                            nvidiaModel: model || undefined
                          });
                          setProviders(updated);
                        }
                        setActiveInventoryId(familyId);
                        if (model) setActiveModel(model);
                      }}
                    />
                  )}

                  {settingsTab === "providers" && providerTab === "mcp" && (
                    <McpProvidersPanel
                      onToast={pushToast}
                      onOpenMarketplace={() => {
                        setSettingsOpen(false);
                        setHistoryOpen(false);
                        setHealthOpen(false);
                        setWorkflowsOpen(false);
                        setToolsOpen(false);
                        setMcpOpen(true);
                      }}
                    />
                  )}

                  {settingsTab === "runtime" && (
                    <AgentRuntimePanel
                      onToast={(message, type = "info") => pushToast(type, message)}
                    />
                  )}

                  {settingsTab === "databases" && (
                    <DatabaseConnectionsPanel onToast={pushToast} />
                  )}

                  {settingsTab === "integrations" && (
                    <IntegrationsPanel onToast={pushToast} />
                  )}

                  {settingsTab === "webhooks" && (
                    <>
                      <InboundGatewayPanel onToast={pushToast} />
                      <WebhooksSettingsPanel onToast={pushToast} />
                      <ReplyChannelsPanel onToast={pushToast} />
                      <CloudStoragePanel onToast={pushToast} />
                    </>
                  )}

                  {settingsTab === "security" && (
                    <SecurityGuardPanel onToast={pushToast} />
                  )}

                  {settingsTab === "policy" && (
                    <div className="flex h-full flex-col gap-3">
                      <div className="flex items-center justify-between text-[11px] text-muted">
                        <span>Rules enforced outside the LLM context by Rust.</span>
                        <span className="font-mono">hash: {policyHash.slice(0, 16)}...</span>
                      </div>
                      <textarea
                        value={policyText}
                        onChange={(e) => setPolicyText(e.target.value)}
                        rows={16}
                        className="w-full flex-1 rounded-xl border border-subtle bg-canvas p-3 font-mono text-[11px] outline-none focus:border-accent"
                      />
                      <div>
                        <button
                          onClick={() =>
                            void api.updatePolicy(policyText).then((res) => {
                              setPolicyHash(res.hash);
                              pushToast("success", "Policy Saved", res.hash.slice(0, 12));
                            })
                          }
                          className="rounded-xl bg-verified px-5 py-2 font-semibold text-canvas hover:bg-verified/90"
                        >
                          Validate &amp; Save Policy
                        </button>
                      </div>
                    </div>
                  )}

                  {settingsTab === "data" && (
                    <div className="max-w-lg space-y-3">
                      <div className="rounded-xl border border-subtle bg-canvas p-4">
                        <div className="font-semibold text-primary">Reset Operational Seed DB</div>
                        <p className="mt-1 text-[11px] text-muted">
                          Restores accounts, subscriptions, orders, and tickets back to their initial clean state.
                        </p>
                        <button
                          onClick={() =>
                            void api.resetSeedState().then(() => {
                              void refreshAll();
                              pushToast("info", "Seed DB Reset");
                            })
                          }
                          className="mt-3 rounded-xl border border-subtle bg-elevated px-4 py-1.5 font-medium text-primary hover:border-accent"
                        >
                          Reset Seed Database
                        </button>
                      </div>

                      <div className="rounded-xl border border-mismatch/35 bg-mismatch/5 p-4">
                        <div className="font-semibold text-mismatch">Clear Local Traces &amp; HITL Queue</div>
                        <p className="mt-1 text-[11px] text-muted">
                          Permanently deletes local trace spans, context snapshots, API call logs, and pending escalations.
                        </p>
                        <button
                          onClick={() =>
                            void api.clearTraces().then(() => {
                              setSlotHistory({});
                              setRunResult(null);
                              setLatestDetail(null);
                              pushToast("warning", "Local Traces Cleared");
                            })
                          }
                          className="mt-3 rounded-xl border border-mismatch/40 bg-mismatch/10 px-4 py-1.5 font-medium text-mismatch hover:bg-mismatch/20"
                        >
                          Clear Local Traces
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            </motion.div>
          ) : (
            <>
              <AnimatePresence initial={false}>
                {scenariosPaneOpen && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 268 }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.16 }}
                className="flex min-h-0 shrink-0 flex-col overflow-hidden"
              >
                <div className="flex min-h-0 w-[268px] flex-1 flex-col p-2.5 pr-1">
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-subtle/80 bg-panel/75 shadow-sm">
                  <LiveInboxRail
                    events={inboundEvents}
                    onRefresh={() => {
                      void api
                        .listInboundEvents(50)
                        .then((rows) => setInboundEvents(rows))
                        .catch(() => {});
                    }}
                    onClear={() => {
                      void api
                        .clearInboundEvents()
                        .then(() => {
                          setInboundEvents([]);
                          pushToast("info", "Cleared Live Inbox");
                        })
                        .catch((e) => pushToast("error", "Clear failed", String(e)));
                    }}
                    onSelectEvent={(ev) => {
                      const prioNum = ev.priority === "P0" ? 0 : ev.priority === "P1" ? 1 : 2;
                      setWaitingJobs((prev) =>
                        [
                          ...prev,
                          {
                            id: `requeue_${ev.job_id}_${Date.now()}`,
                            title: `[${ev.channel.toUpperCase()}] ${ev.message.slice(0, 48)}`,
                            chaosMode,
                            userRequest: ev.message,
                            priority: prioNum,
                            enqueuedAt: Date.now()
                          }
                        ].sort((a, b) => {
                          const pa = a.priority ?? 2;
                          const pb = b.priority ?? 2;
                          return pa !== pb ? pa - pb : a.enqueuedAt - b.enqueuedAt;
                        })
                      );
                      pushToast("info", `Queued from ${ev.channel.toUpperCase()}`, ev.priority);
                    }}
                    onSubmitNew={async (channel, tenantId, email, message) => {
                      const res = await api.submitInboundEvent(channel, {
                        tenant_id: tenantId,
                        channel,
                        thread_id: `tkt_${Date.now().toString().slice(-5)}`,
                        sender: { email: email || undefined, verified_user: Boolean(email) },
                        message
                      });
                      pushToast(
                        "success",
                        `Ingested ${res.channel.toUpperCase()} (${res.priority})`,
                        res.job_id
                      );
                    }}
                    onImportFile={(file) => {
                      void file.text().then((text) => {
                        const res = parseScenarioDataset(text, file.name);
                        if (res.scenarios.length > 0) {
                          setCustomScenarios((prev) => {
                            const next = [...res.scenarios, ...prev];
                            saveCustomScenarios(next);
                            return next;
                          });
                          for (const sc of res.scenarios) {
                            enqueueScenarioJob(sc);
                          }
                          pushToast(
                            "success",
                            `Imported & queued ${res.scenarios.length} requests`,
                            file.name
                          );
                        } else {
                          pushToast("error", "Import Failed", res.errors[0] ?? "No valid rows.");
                        }
                      });
                    }}
                    onOpenSettingsWebhooks={() => {
                      setHistoryOpen(false);
                      setHealthOpen(false);
                      setWorkflowsOpen(false);
                      setToolsOpen(false);
                      setSettingsTab("webhooks");
                      setSettingsOpen(true);
                    }}
                  />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Real-Time Queue + Worker Pool + Sparkline + Approval Desk */}
          <main className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto px-4 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <QueueControlCenter
            waitingJobs={waitingJobs}
            activeWorkers={activeWorkers}
            slotHistory={slotHistory}
            maxWorkers={maxWorkers}
            paused={queuePaused}
            depthHistory={depthHistory}
            doneCount={traces.filter((t) => t.verdict === "VERIFIED").length}
            failedCount={
              traces.filter(
                (t) =>
                  t.verdict === "S0_BLOCKED" ||
                  t.verdict === "SILENT_SUCCESS_BLOCKED"
              ).length
            }
            pendingHitl={hitl}
            ledgerStatus={ledgerStatus}
            activeRun={runResult}
            activeProvider={provider || "nvidia-nim"}
            onTogglePause={() => {
              setQueuePaused((p) => {
                const next = !p;
                pushToast(
                  next ? "warning" : "success",
                  next ? "Queue Paused" : "Queue Resumed",
                  next
                    ? "New waiting jobs will stay queued until resumed."
                    : waitingJobs.length > 0
                      ? `Dispatching ${waitingJobs.length} waiting job(s) across ${maxWorkers} worker(s).`
                      : "Ready — click Enqueue Job or Execute to run."
                );
                return next;
              });
            }}
            onChangeMaxWorkers={setMaxWorkers}
            onEnqueueSample={() => enqueueScenarioJob()}
            onEnqueueBatch={(count) => {
              const pool = allScenarios.slice(0, Math.max(1, allScenarios.length));
              if (pool.length === 0) return;
              const batch: QueuedJob[] = Array.from({ length: count }, (_, i) => {
                const sc = pool[i % pool.length];
                return {
                  id: `job_${Date.now()}_${i}_${Math.floor(Math.random() * 1000)}`,
                  title: sc.title,
                  chaosMode: sc.default_chaos,
                  userRequest: sc.user_request,
                  priority: scenarioPriority(sc),
                  scenario: sc,
                  enqueuedAt: Date.now() + i
                };
              });
              setWaitingJobs((prev) =>
                [...prev, ...batch].sort((a, b) => {
                  const pa = a.priority ?? 2;
                  const pb = b.priority ?? 2;
                  return pa !== pb ? pa - pb : a.enqueuedAt - b.enqueuedAt;
                })
              );
              setDepthHistory((prev) => [
                ...prev.slice(-29),
                waitingJobs.length + activeWorkers.length + batch.length
              ]);
              pushToast("info", `Queued ${batch.length} Jobs`, `Dispatching across ${maxWorkers} worker slots`);
            }}
            onSelectWorker={(_slot, traceId) => {
              setTerminalOpen(true);
              setTerminalSpansSignal((n) => n + 1);
              if (traceId) {
                void api
                  .getTraceDetail(traceId)
                  .then((d) => setLatestDetail(d))
                  .catch(() => {});
              }
            }}
            onOpenApprovalQueue={(traceId) => {
              setHitlFilterTraceId(traceId ?? null);
              openDrawerTab("hitl");
            }}
            onResumeOmega={(runId, approved) =>
              api.runtimeResumeOmegaRun(
                runId,
                approved,
                approved ? undefined : "Rejected in InvariaGate review."
              )
            }
            onResolveHitl={(id, decision, reviewerNote) => {
              void handleHitl(id, decision, reviewerNote);
            }}
          />
          </main>
            </>
          )}
        </div>

        <TerminalDrawer
          open={terminalOpen}
          onToggle={() => setTerminalOpen((v) => !v)}
          openSpansSignal={terminalSpansSignal}
          latestDetail={latestDetail}
          traceCount={traces.length}
          hitlItems={hitl}
          onResolveHitl={(id, decision) => {
            void api.resolveHitlItem(id, decision).then(() => {
              pushToast(
                decision === "approve" ? "success" : "warning",
                `HITL ${decision}`,
                id
              );
              void refreshAll();
            });
          }}
        />
      </div>

      {/* SWITCHABLE RIGHT WORKBENCH DRAWER (Resizable Floating Rounded Panel) */}
      <AnimatePresence initial={false}>
        {drawerOpen && (
          <div className="flex shrink-0 items-stretch">
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right workbench panel"
              title="Drag to resize (double-click to reset)"
              onPointerDown={() => setResizingDrawer(true)}
              onDoubleClick={() => setDrawerWidth(400)}
              className="group -mx-1 z-20 flex w-2.5 cursor-col-resize items-center justify-center"
            >
              <span
                className={`h-12 w-1 rounded-full transition ${
                  resizingDrawer
                    ? "bg-accent shadow-[0_0_10px_rgba(249,115,22,0.55)]"
                    : "bg-subtle/70 group-hover:bg-accent/80"
                }`}
              />
            </div>
            <motion.aside
              ref={drawerElRef}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.16 }}
              style={{
                width: drawerWidth,
                willChange: resizingDrawer ? "width" : "auto"
              }}
              className={`glass-surface flex shrink-0 flex-col overflow-hidden rounded-2xl ${
                resizingDrawer ? "transition-none" : ""
              }`}
            >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-subtle/70 px-2.5">
              <div className="flex h-full min-w-0 flex-1 items-center gap-1 overflow-x-auto overflow-y-hidden pr-2 text-[11px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {openTabs.map((tab) => {
                  const meta = {
                    hitl: { label: `HITL (${hitl.length})`, icon: ShieldAlert, color: "text-amber-400" },
                    db: { label: "DB State", icon: DbIcon, color: "text-verified" },
                    rest: { label: "Live REST", icon: Globe, color: "text-sky-400" },
                    traces: { label: "Traces", icon: Activity, color: "text-violet-400" },
                    ledger: { label: "Ledger", icon: FileLock2, color: "text-emerald-400" }
                  }[tab];
                  const Icon = meta.icon;
                  const isActive = activeTab === tab;
                  return (
                    <div
                      key={tab}
                      className={`group flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1 transition ${
                        isActive
                          ? "border-accent/50 bg-elevated text-primary"
                          : "border-transparent text-muted hover:bg-elevated/60 hover:text-primary"
                      }`}
                    >
                      <button
                        onClick={() => setActiveTab(tab)}
                        className="flex items-center gap-1.5 font-medium"
                      >
                        <Icon className={`h-3 w-3 ${meta.color}`} />
                        <span>{meta.label}</span>
                      </button>
                      <button
                        onClick={() => closeDrawerTab(tab)}
                        aria-label={`Close ${meta.label} tab`}
                        className="rounded p-0.5 text-muted hover:bg-canvas hover:text-primary"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
                <Tooltip label="Open tool launcher">
                  <button
                    onClick={() => setActiveTab(null)}
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border transition ${
                      activeTab === null
                        ? "border-accent/50 bg-elevated text-accent"
                        : "border-subtle/70 bg-elevated/40 text-muted hover:border-accent/40 hover:text-primary"
                    }`}
                    aria-label="New panel tab"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </Tooltip>
              </div>
              <button
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                aria-label="Collapse right drawer"
              >
                <PanelRightClose className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-3 text-xs">
              {activeTab === null && (
                <div className="flex h-full flex-col items-center justify-center px-3">
                  <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl border border-subtle bg-elevated/60 text-muted">
                    <Compass className="h-5 w-5" />
                  </div>
                  <div className="w-full max-w-sm space-y-2">
                    {(
                      [
                        {
                          id: "hitl",
                          title: "Approval Queue",
                          sub: "Review & approve held high-risk actions",
                          badge: String(hitl.length),
                          icon: ShieldAlert,
                          iconClass: "bg-amber-500/12 border-amber-500/25 text-amber-400"
                        },
                        {
                          id: "rest",
                          title: "Live REST Target",
                          sub: "POST action + GET read-back on any staging API",
                          badge: "HTTP",
                          icon: Globe,
                          iconClass: "bg-sky-500/12 border-sky-500/25 text-sky-400"
                        },
                        {
                          id: "db",
                          title: "Database State",
                          sub: "Browse live SQLite orders, accounts, tickets",
                          badge: "SQL",
                          icon: DbIcon,
                          iconClass: "bg-verified/12 border-verified/25 text-verified"
                        },
                        {
                          id: "ledger",
                          title: "Audit Ledger",
                          sub: "SHA-256 tamper-evident receipts",
                          badge: `#${ledgerStatus?.total_records ?? 0}`,
                          icon: FileLock2,
                          iconClass: "bg-verified/12 border-verified/35 text-verified"
                        }
                      ] as const
                    ).map((card) => {
                      const Icon = card.icon;
                      return (
                        <button
                          key={card.id}
                          onClick={() => openDrawerTab(card.id)}
                          className="glass-card flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:border-accent/50"
                        >
                          <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${card.iconClass}`}>
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-primary">{card.title}</div>
                            <div className="truncate text-[10px] text-muted">{card.sub}</div>
                          </div>
                          <span className="shrink-0 rounded-md bg-elevated px-1.5 py-0.5 font-mono text-[10px] text-muted">
                            {card.badge}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeTab === "rest" && <LiveRestPanel onToast={pushToast} />}

              {activeTab === "hitl" && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-subtle/80 bg-elevated/55 px-2.5 py-1.5 text-[10px]">
                    <span className="font-mono font-semibold text-primary">
                      {hitlFilterTraceId
                        ? `Filtered: ${hitlFilterTraceId}`
                        : `${hitl.length} pending in DB`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {hitlFilterTraceId && (
                        <button
                          type="button"
                          onClick={() => setHitlFilterTraceId(null)}
                          className="rounded-md border border-subtle bg-panel px-2 py-0.5 font-mono text-[9px] text-primary transition hover:border-accent"
                        >
                          Show All ({hitl.length})
                        </button>
                      )}
                      {hitl.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            void api
                              .clearTraces()
                              .then(() => {
                                setHitlFilterTraceId(null);
                                pushToast("info", "Cleared old approvals & traces");
                                return refreshAll();
                              })
                              .catch((e) => pushToast("error", "Clear failed", String(e)));
                          }}
                          className="rounded-md border border-mismatch/35 bg-mismatch/10 px-2 py-0.5 font-mono text-[9px] font-semibold text-mismatch transition hover:bg-mismatch/20"
                        >
                          Clear All
                        </button>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const visible = hitlFilterTraceId
                      ? hitl.filter((h) => h.trace_id === hitlFilterTraceId)
                      : hitl;
                    if (visible.length === 0) {
                      return (
                        <div className="glass-card rounded-xl p-3 text-muted">
                          {hitlFilterTraceId
                            ? "No pending approval for this trace."
                            : "No pending escalations."}
                        </div>
                      );
                    }
                    return visible.map((item) => (
                      <HitlInspectorCard
                        key={item.id}
                        item={item}
                        compact
                        defaultExpanded={Boolean(hitlFilterTraceId)}
                        onResolve={(id, decision, note) =>
                          void handleHitl(id, decision, note)
                        }
                      />
                    ));
                  })()}
                </div>
              )}

              {activeTab === "db" && (
                <div className="space-y-3">
                  {!snapshot ? (
                    <div className="text-muted">No snapshot loaded.</div>
                  ) : (
                    (["orders", "accounts", "subscriptions", "tickets"] as const).map((tbl) => (
                      <div key={tbl} className="glass-card rounded-xl p-2.5">
                        <div className="mb-1 font-mono text-[10px] font-semibold uppercase text-accent">
                          {tbl} ({snapshot[tbl].length})
                        </div>
                        <pre className="max-h-40 overflow-auto rounded-lg bg-canvas p-2 font-mono text-[10px] text-primary/85">
                          {JSON.stringify(snapshot[tbl], null, 2)}
                        </pre>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "traces" && (
                <div className="space-y-1.5">
                  {traces.map((t) => (
                    <button
                      key={t.trace_id}
                      onClick={async () => {
                        const d = await api.getTraceDetail(t.trace_id);
                        setLatestDetail(d);
                        setTerminalOpen(true);
                      }}
                      className="glass-card flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="truncate font-mono text-[10px] text-muted">
                          {t.trace_id}
                        </div>
                        <div className="truncate text-[11px]">{t.user_request}</div>
                      </div>
                      {verdictBadge(t.verdict)}
                    </button>
                  ))}
                </div>
              )}

              {activeTab === "ledger" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-verified">
                      {ledgerStatus?.message ?? "Ledger ready"}
                    </span>
                    <button
                      onClick={() =>
                        void api.verifyLedger().then((res) => {
                          setLedgerStatus(res);
                          pushToast(
                            res.valid ? "success" : "error",
                            res.valid ? "Chain Valid" : "Chain Tampered",
                            res.message
                          );
                        })
                      }
                      className="rounded-lg border border-subtle px-2 py-0.5 text-[10px] hover:border-accent"
                    >
                      Verify
                    </button>
                  </div>
                  {ledger.map((r) => (
                    <div key={r.seq} className="glass-card rounded-xl p-2 font-mono text-[10px]">
                      <div className="flex justify-between">
                        <span className="text-accent">#{r.seq}</span>
                        <span>{r.verdict}</span>
                      </div>
                      <div className="truncate text-muted">{r.record_hash}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      </div>
    </div>
  );
}
