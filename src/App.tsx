import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Renderer } from "@openuidev/react-lang";
import {
  Activity,
  CheckCircle2,
  Compass,
  Cpu,
  Database as DbIcon,
  FileLock2,
  Globe,
  HardDrive,
  ListChecks,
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
  Terminal as TerminalIcon,
  Workflow,
  X,
  XCircle
} from "lucide-react";
import { api } from "./api";
import { AnimatedSelect } from "./components/AnimatedSelect";
import { ComposerModelPicker } from "./components/ComposerModelPicker";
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
import { ScenarioSidebarList } from "./components/ScenarioSidebarList";
import {
  clearCustomScenarios,
  loadCustomScenarios,
  parseScenarioDataset,
  saveCustomScenarios
} from "./lib/scenario-import";
import { StateDiff } from "./components/StateDiff";
import { TerminalDrawer } from "./components/TerminalDrawer";
import { TitleBar } from "./components/TitleBar";
import { ToastStack, type ToastKind, type ToastMessage } from "./components/Toast";
import { Tooltip } from "./components/Tooltip";
import { invariaGateLibrary } from "./lib/openui-invariagate";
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

type DrawerTab = "hitl" | "openui" | "rest" | "db" | "traces" | "ledger";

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
  const [scenariosPaneOpen, setScenariosPaneOpen] = useState(true);
  const [settingsTab, setSettingsTab] = useState<"providers" | "policy" | "data">(
    "providers"
  );
  const [terminalOpen, setTerminalOpen] = useState(false);

  const [mode, setMode] = useState<"baseline" | "invariagate">("invariagate");
  const [provider, setProvider] = useState("");
  const [chaosMode, setChaosMode] = useState("502_HTML");
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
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
      const [sc, h, tr, ld, lv, pr, pol, snap] = await Promise.all([
        api.listScenarios(),
        api.listHitlQueue("pending"),
        api.listTraces(40),
        api.listLedgerEntries(100),
        api.verifyLedger(),
        api.detectProviders(),
        api.getPolicy(),
        api.getStateSnapshot()
      ]);
      setScenarios(sc);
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
          const parsed = JSON.parse((ev as MessageEvent).data) as { event?: string };
          if (parsed.event) setLastLiveEvent(parsed.event);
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
    for (const job of waitingJobs) {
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
          const sc = job.scenario;
          const res = await api.executeRun({
            scenario_id: sc ? sc.id : null,
            user_request: job.userRequest,
            mode,
            provider: workerProvider,
            chaos_mode: job.chaosMode,
            scenario_override: sc
              ? {
                  action_type: sc.action_type,
                  target_id: sc.target_id,
                  ticket_id: sc.ticket_id ?? null,
                  params: sc.params,
                  idempotency_key: `${sc.idempotency_key}_${Date.now()}_${slot}`,
                  claimed_summary: `Completed ${sc.title}`
                }
              : null
          });
          setRunResult(res);
          setSlotHistory((prev) => ({
            ...prev,
            [slot]: {
              title: job.title,
              verdict: res.verdict,
              latencyMs: res.total_latency_ms,
              traceId: res.trace_id
            }
          }));
          const detail = await api.getTraceDetail(res.trace_id);
          setLatestDetail(detail);
          pushToast(
            res.verdict === "VERIFIED"
              ? "success"
              : res.verdict === "S0_BLOCKED"
                ? "warning"
                : "error",
            res.verdict,
            `${job.title} · ${res.verify_latency_ms}ms`
          );
          await refreshAll();
        } catch (err) {
          pushToast("error", "Worker failed", String(err));
        } finally {
          setActiveWorkers((prev) => prev.filter((w) => w.job.id !== job.id));
        }
      })();
    }
  }, [queuePaused, waitingJobs, activeWorkers, maxWorkers, mode, provider]);

  const enqueueScenarioJob = (sc?: Scenario) => {
    const target = sc ?? selected ?? allScenarios[Math.floor(Math.random() * Math.max(1, allScenarios.length))];
    if (!target) return;
    const job: QueuedJob = {
      id: `job_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      title: target.title,
      chaosMode: sc ? sc.default_chaos : chaosMode,
      userRequest: target.user_request,
      scenario: target,
      enqueuedAt: Date.now()
    };
    setWaitingJobs((prev) => [...prev, job]);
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

  const handleHitl = async (id: string, decision: "approve" | "reject") => {
    await api.resolveHitlItem(id, decision, `Resolved in workbench (${decision})`);
    pushToast(decision === "approve" ? "success" : "warning", `HITL ${decision}`, id);
    await refreshAll();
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
                  onClick={() => setScenariosPaneOpen(true)}
                  className="flex w-full items-center justify-between rounded-xl border border-accent/35 bg-accent/10 px-2.5 py-2 font-medium text-primary transition"
                >
                  <span className="flex items-center gap-2.5">
                    <Workflow className="h-3.5 w-3.5 text-accent" />
                    <span>Queue &amp; Workers</span>
                  </span>
                  {activeWorkers.length + waitingJobs.length > 0 && (
                    <span className="rounded-md bg-accent/20 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-accent">
                      {activeWorkers.length + waitingJobs.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setScenariosPaneOpen((v) => !v)}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    scenariosPaneOpen
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <ListChecks className="h-3.5 w-3.5 text-sky-400" />
                    <span>Scenarios</span>
                  </span>
                  <span className="rounded-md border border-subtle bg-canvas/70 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                    {allScenarios.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => openDrawerTab("hitl")}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    activeTab === "hitl"
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                    <span>Approval Queue</span>
                  </span>
                  {hitl.length > 0 && (
                    <span className="rounded-md bg-blocked/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-blocked">
                      {hitl.length}
                    </span>
                  )}
                </button>
              </div>

              {/* INTEGRATIONS */}
              <div className="space-y-0.5">
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/80">
                  Integrations
                </div>
                <button
                  type="button"
                  onClick={() => openDrawerTab("rest")}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium transition ${
                    activeTab === "rest"
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <Globe className="h-3.5 w-3.5 text-sky-400" />
                  <span>Live REST Target</span>
                </button>
                <button
                  type="button"
                  onClick={() => openDrawerTab("db")}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium transition ${
                    activeTab === "db"
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <DbIcon className="h-3.5 w-3.5 text-verified" />
                  <span>Database State</span>
                </button>
                <button
                  type="button"
                  onClick={() => openDrawerTab("openui")}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium transition ${
                    activeTab === "openui"
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-accent" />
                  <span>OpenUI Live</span>
                </button>
              </div>

              {/* GOVERNANCE */}
              <div className="space-y-0.5">
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/80">
                  Governance
                </div>
                <button
                  type="button"
                  onClick={() => openDrawerTab("ledger")}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium transition ${
                    activeTab === "ledger"
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <FileLock2 className="h-3.5 w-3.5 text-verified" />
                    <span>Audit Ledger</span>
                  </span>
                  <span className="font-mono text-[9px] text-muted">
                    #{ledgerStatus?.total_records ?? 0}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab("providers");
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-muted transition hover:bg-elevated/60 hover:text-primary"
                >
                  <Cpu className="h-3.5 w-3.5 text-accent" />
                  <span>Providers</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab("policy");
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-muted transition hover:bg-elevated/60 hover:text-primary"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Policy Rules</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab("data");
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium text-muted transition hover:bg-elevated/60 hover:text-primary"
                >
                  <HardDrive className="h-3.5 w-3.5 text-muted" />
                  <span>Data &amp; Reset</span>
                </button>
              </div>

              {/* SYSTEM */}
              <div className="space-y-0.5">
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/80">
                  System
                </div>
                <button
                  type="button"
                  onClick={() => setTerminalOpen((v) => !v)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 font-medium transition ${
                    terminalOpen
                      ? "bg-elevated/80 text-primary"
                      : "text-muted hover:bg-elevated/60 hover:text-primary"
                  }`}
                >
                  <TerminalIcon className="h-3.5 w-3.5 text-muted" />
                  <span>Terminal</span>
                </button>
              </div>
            </nav>

            {/* Pinned Sidebar Footer (FreeHand style) */}
            <footer className="flex shrink-0 items-center justify-between border-t border-subtle px-3 py-2.5 text-xs">
              <button
                onClick={() => setSettingsOpen(true)}
                className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-muted hover:bg-elevated hover:text-primary"
              >
                <Settings className="h-3.5 w-3.5" /> Settings
              </button>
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
        <header className="relative z-30 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-subtle/70 px-4">
          <div className="flex min-w-0 items-center gap-2">
            {!sidebarOpen && (
              <button
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                aria-label="Show sidebar"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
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
              <span className="hidden sm:inline">Scenarios</span>
            </button>
            <h1 className="truncate text-sm font-semibold">
              {selected ? selected.title : "Queue Control Center"}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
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

        {/* Middle Panel Body: Inner Scenarios Left Rail + Live Queue Control Center */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <AnimatePresence initial={false}>
            {scenariosPaneOpen && (
              <motion.div
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: 256 }}
                exit={{ opacity: 0, width: 0 }}
                transition={{ duration: 0.16 }}
                className="flex min-h-0 shrink-0 flex-col overflow-hidden border-r border-subtle/70 bg-canvas/25"
              >
                <div className="flex min-h-0 w-[256px] flex-1 flex-col">
                  <ScenarioSidebarList
                    scenarios={allScenarios}
                    selectedId={selected?.id}
                    customCount={customScenarios.length}
                    onSelect={(sc) => {
                      setSelected(sc);
                      setChaosMode(sc.default_chaos);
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
                          pushToast(
                            "success",
                            `Imported ${res.scenarios.length} scenarios`,
                            res.errors.length > 0 ? `${res.errors.length} row warnings` : file.name
                          );
                        } else {
                          pushToast(
                            "error",
                            "Import Failed",
                            res.errors[0] ?? "No valid rows found."
                          );
                        }
                      });
                    }}
                    onClearCustom={() => {
                      clearCustomScenarios();
                      setCustomScenarios([]);
                      pushToast("info", "Cleared imported scenarios");
                    }}
                    onResetDb={() => void api.resetSeedState().then(() => refreshAll())}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Real-Time Queue + Worker Pool + Sparkline + Approval Desk */}
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-4">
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
            onResolveHitl={(id, decision, reviewerNote) => {
              void api.resolveHitlItem(id, decision, reviewerNote).then(() => {
                pushToast(
                  decision === "approve" ? "success" : "warning",
                  `Job ${decision.toUpperCase()}`,
                  id
                );
                void refreshAll();
              });
            }}
          />
          </main>
        </div>

        <TerminalDrawer
          open={terminalOpen}
          onToggle={() => setTerminalOpen((v) => !v)}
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
                    hitl: { label: `HITL (${hitl.length})`, icon: ShieldAlert },
                    openui: { label: "OpenUI", icon: Sparkles },
                    db: { label: "DB State", icon: DbIcon },
                    rest: { label: "Live REST", icon: Globe },
                    traces: { label: "Traces", icon: Activity },
                    ledger: { label: "Ledger", icon: FileLock2 }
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
                        <Icon className="h-3 w-3 text-accent" />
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
                        { id: "openui", title: "OpenUI Live", sub: "Inspect live LLM-generated OpenUI Lang", badge: "LIVE", icon: Sparkles },
                        { id: "rest", title: "Live REST Target", sub: "POST action + GET read-back on any staging API", badge: "HTTP", icon: Globe },
                        { id: "db", title: "Database State", sub: "Browse live SQLite orders, accounts, tickets", badge: "SQL", icon: DbIcon },
                        { id: "ledger", title: "Audit Ledger", sub: "SHA-256 tamper-evident receipts", badge: `#${ledgerStatus?.total_records ?? 0}`, icon: FileLock2 }
                      ] as const
                    ).map((card) => {
                      const Icon = card.icon;
                      return (
                        <button
                          key={card.id}
                          onClick={() => openDrawerTab(card.id)}
                          className="glass-card flex w-full items-center gap-3 rounded-2xl px-3.5 py-3 text-left transition hover:-translate-y-0.5 hover:border-accent/50"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-elevated text-accent">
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
                <div className="space-y-2">
                  {hitl.length === 0 ? (
                    <div className="glass-card rounded-xl p-3 text-muted">
                      No pending escalations.
                    </div>
                  ) : (
                    hitl.map((item) => (
                      <div key={item.id} className="glass-card rounded-xl p-3">
                        <div className="flex items-center justify-between">
                          <span className="rounded-md bg-blocked/15 px-1.5 py-0.5 font-mono text-[10px] text-blocked">
                            {item.severity}
                          </span>
                          <span className="font-mono text-[10px] text-muted">
                            {item.reason_code}
                          </span>
                        </div>
                        <div className="mt-1.5 font-mono text-[10px] text-muted">
                          {item.trace_id}
                        </div>
                        <div className="mt-2.5 flex gap-1.5">
                          <button
                            onClick={() => void handleHitl(item.id, "approve")}
                            className="flex-1 rounded-lg bg-verified/20 py-1 font-medium text-verified hover:bg-verified/30"
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => void handleHitl(item.id, "reject")}
                            className="flex-1 rounded-lg bg-mismatch/20 py-1 font-medium text-mismatch hover:bg-mismatch/30"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {activeTab === "openui" && (
                <div className="space-y-3">
                  {!runResult?.openui_lang ? (
                    <div className="glass-card rounded-xl p-3 text-muted">
                      No LLM-generated OpenUI Lang yet. Run a request using a live provider (OpenCode CLI, Codex CLI, or NVIDIA NIM API) to render live AI-generated UI here. No pre-fed templates are used.
                    </div>
                  ) : (
                    <>
                      <Renderer
                        library={invariaGateLibrary}
                        response={runResult.openui_lang}
                      />
                      <pre className="overflow-auto rounded-xl border border-subtle bg-canvas p-2.5 font-mono text-[10px] text-primary/85">
                        {runResult.openui_lang}
                      </pre>
                    </>
                  )}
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

      {/* 2-PANE SETTINGS MODAL (Left Nav + Right Focused Pane) */}
      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-6 backdrop-blur-sm"
            onClick={() => setSettingsOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="flex h-[82vh] w-full max-w-5xl overflow-hidden rounded-2xl border border-subtle bg-panel shadow-2xl"
            >
              {/* Left Settings Nav */}
              <aside className="flex w-52 shrink-0 flex-col border-r border-subtle bg-elevated/45 p-3">
                <div className="mb-3 px-2 text-sm font-semibold text-primary">Settings</div>
                <nav className="space-y-1 text-xs">
                  {(
                    [
                      { id: "providers", label: "Providers" },
                      { id: "policy", label: "Policy Rules" },
                      { id: "data", label: "Data & Reset" }
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      onClick={() => setSettingsTab(item.id)}
                      className={`w-full rounded-xl px-3 py-2 text-left font-medium transition ${
                        settingsTab === item.id
                          ? "bg-panel text-primary shadow-sm ring-1 ring-accent/40"
                          : "text-muted hover:bg-panel/60 hover:text-primary"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </nav>
                <div className="mt-auto px-2 pt-3 font-mono text-[10px] text-muted">
                  InvariaGate v0.1.0
                </div>
              </aside>

              {/* Right Settings Content Pane */}
              <section className="flex min-w-0 flex-1 flex-col">
                <div className="flex h-13 shrink-0 items-center justify-between border-b border-subtle px-6">
                  <h2 className="text-sm font-semibold text-primary">
                    {settingsTab === "providers"
                      ? "Connected Providers"
                      : settingsTab === "policy"
                        ? "Policy-as-Code (invariants.json)"
                        : "Data & Local Storage"}
                  </h2>
                  <button
                    onClick={() => setSettingsOpen(false)}
                    className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-primary"
                    aria-label="Close settings"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto p-6 text-xs">
                  {settingsTab === "providers" && (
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
                          Validate & Save Policy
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
                        <div className="font-semibold text-mismatch">Clear Local Traces & HITL Queue</div>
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
          </motion.div>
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
