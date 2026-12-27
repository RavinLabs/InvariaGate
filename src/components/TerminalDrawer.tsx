import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import {
  ChevronDown,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Plus,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  SplitSquareHorizontal,
  Terminal as TerminalIcon,
  Trash2,
  X
} from "lucide-react";
import { api, type CommandClassification } from "../api";
import type { HitlItem, TraceDetail } from "../types";

interface ShellInfo {
  id: string;
  label: string;
  path: string;
  os: string;
  is_default: boolean;
}

interface PaneState {
  id: string;
  shellId?: string;
  label: string;
}

interface TerminalDrawerProps {
  open: boolean;
  onToggle: () => void;
  latestDetail: TraceDetail | null;
  traceCount?: number;
  hitlItems?: HitlItem[];
  onResolveHitl?: (id: string, decision: "approve" | "reject" | "retry") => void;
}

const APP_QUICK_COMMANDS: Array<{ label: string; cmd: string }> = [
  { label: "Check CLIs & Versions", cmd: "opencode --version; node -v; cargo --version" },
  { label: "Run Benchmark Suite", cmd: "npm --prefix agent-bridge run benchmark" },
  { label: "Run Evals Suite", cmd: "npm --prefix agent-bridge run evals" },
  { label: "Run CI Reliability Gate", cmd: "npm --prefix agent-bridge run ci-gate" },
  { label: "Export Traces (Future AGI)", cmd: "npm --prefix agent-bridge run export-trace" },
  { label: "Verify Ledger (HTTP Sidecar)", cmd: "curl http://127.0.0.1:8787/api/ledger/verify" },
  { label: "Run Vitest Unit Tests", cmd: "npx vitest run" },
  { label: "Run Rust Unit Tests", cmd: "cargo test --manifest-path src-tauri/Cargo.toml --lib" }
];

interface TerminalPaneProps {
  pane: PaneState;
  active: boolean;
  canClose: boolean;
  onFocus: () => void;
  onClose: () => void;
  registerSession: (paneId: string, sid: string | null) => void;
}

function TerminalPane({
  pane,
  active,
  canClose,
  onFocus,
  onClose,
  registerSession
}: TerminalPaneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const registerRef = useRef(registerSession);
  registerRef.current = registerSession;

  // Spawn PTY strictly once per pane (NEVER respawn when clicking/focusing other panes!)
  useEffect(() => {
    if (!hostRef.current) return;
    const container = hostRef.current;

    const term = new Terminal({
      theme: {
        background: "#0F131A",
        foreground: "#E6EDF3",
        cursor: "#F97316",
        cursorAccent: "#0F131A",
        selectionBackground: "rgba(249, 115, 22, 0.25)"
      },
      fontFamily: "JetBrains Mono, Consolas, monospace",
      fontSize: 12,
      lineHeight: 1.35,
      cursorBlink: true
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(container);
    fit.fit();

    let sid: string | null = null;
    let unlisten: (() => void) | null = null;
    let disposed = false;

    api
      .ptySpawn(term.cols, term.rows, pane.shellId)
      .then(async (sessionId) => {
        if (disposed) {
          void api.ptyKill(sessionId).catch(() => {});
          return;
        }
        sid = sessionId;
        registerRef.current(pane.id, sessionId);
        unlisten = await listen<{ session_id: string; data: string }>("pty://output", (ev) => {
          if (ev.payload.session_id === sessionId) {
            term.write(ev.payload.data);
          }
        });
        term.onData((data) => {
          void api.ptyWrite(sessionId, data);
        });
      })
      .catch((err) => {
        term.writeln(`PTY unavailable in browser preview: ${String(err)}`);
      });

    const ro = new ResizeObserver(() => {
      if (container.clientWidth === 0 || container.clientHeight === 0) return;
      try {
        fit.fit();
        if (sid) {
          void api.ptyResize(sid, term.cols, term.rows);
        }
      } catch {
        // ignore transient layout measurements
      }
    });
    ro.observe(container);

    return () => {
      disposed = true;
      ro.disconnect();
      if (unlisten) unlisten();
      if (sid) {
        void api.ptyKill(sid).catch(() => {});
      }
      registerRef.current(pane.id, null);
      term.dispose();
    };
  }, [pane.id, pane.shellId]);

  return (
    <div
      onMouseDown={onFocus}
      className={`relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-[#0F131A] p-2 shadow-inner transition ${
        active ? "border-accent/65" : "border-subtle/75"
      }`}
    >
      <div className="mb-1 flex shrink-0 items-center justify-between px-1 font-mono text-[9px] uppercase tracking-wider text-muted/80">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              active ? "bg-accent" : "bg-muted/40"
            }`}
          />
          <span className={active ? "font-semibold text-accent" : ""}>{pane.label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span>{active ? "active" : "live"}</span>
          {canClose && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              title="Close this terminal pane"
              aria-label={`Close ${pane.label} pane`}
              className="flex h-4 w-4 items-center justify-center rounded text-muted transition hover:bg-rose-500/80 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
      <div ref={hostRef} className="min-h-0 w-full flex-1" />
    </div>
  );
}

export function TerminalDrawer({
  open,
  onToggle,
  latestDetail,
  traceCount = 0,
  hitlItems = [],
  onResolveHitl
}: TerminalDrawerProps) {
  const [tab, setTab] = useState<"pty" | "spans" | "context" | "queue">("pty");
  const [hasOpened, setHasOpened] = useState(open);
  const [shells, setShells] = useState<ShellInfo[]>([]);
  const [panes, setPanes] = useState<PaneState[]>([{ id: "pane-1", label: "System Shell" }]);
  const [activePaneId, setActivePaneId] = useState("pane-1");
  const [maximized, setMaximized] = useState(false);
  const [shellMenuOpen, setShellMenuOpen] = useState(false);
  const [cmdMenuOpen, setCmdMenuOpen] = useState(false);
  const [guardInput, setGuardInput] = useState("");
  const [guardResult, setGuardResult] = useState<CommandClassification | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const sessionsRef = useRef<Record<string, string | null>>({});
  const shellMenuRef = useRef<HTMLDivElement | null>(null);
  const cmdMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && !hasOpened) setHasOpened(true);
  }, [open, hasOpened]);

  useEffect(() => {
    api
      .ptyListShells()
      .then((list) => {
        setShells(list);
        const def = list.find((s) => s.is_default) ?? list[0];
        if (def) {
          // Update display label only (do NOT change shellId so initial pane never respawns)
          setPanes((prev) =>
            prev.length === 1 && prev[0].label === "System Shell"
              ? [{ ...prev[0], label: def.label }]
              : prev
          );
        }
      })
      .catch(() => setShells([]));
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (shellMenuRef.current && !shellMenuRef.current.contains(e.target as Node)) {
        setShellMenuOpen(false);
      }
      if (cmdMenuRef.current && !cmdMenuRef.current.contains(e.target as Node)) {
        setCmdMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const registerSession = useCallback((paneId: string, sid: string | null) => {
    sessionsRef.current[paneId] = sid;
  }, []);

  const addPane = (shell?: ShellInfo) => {
    const target = shell ?? shells.find((s) => s.is_default) ?? shells[0];
    const id = `pane-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setPanes((prev) => {
      if (prev.length >= 3) return prev;
      return [
        ...prev,
        {
          id,
          shellId: target?.id,
          label: target?.label ?? "System Shell"
        }
      ];
    });
    setActivePaneId(id);
    setShellMenuOpen(false);
    setTab("pty");
  };

  const closePane = (paneId: string) => {
    const sid = sessionsRef.current[paneId];
    if (sid) {
      void api.ptyKill(sid).catch(() => {});
    }
    setPanes((prev) => {
      if (prev.length <= 1) {
        onToggle();
        return prev;
      }
      const next = prev.filter((p) => p.id !== paneId);
      if (activePaneId === paneId && next.length > 0) {
        setActivePaneId(next[next.length - 1].id);
      }
      return next;
    });
  };

  const runQuickCommand = (cmd: string) => {
    const sid = sessionsRef.current[activePaneId];
    if (sid) {
      void api.ptyWrite(sid, `${cmd}\r`);
    }
    setCmdMenuOpen(false);
    setTab("pty");
  };

  const activePaneLabel = panes.find((p) => p.id === activePaneId)?.label ?? "shell";

  return (
    <div className="relative z-20 mx-4 mb-2.5 shrink-0 rounded-2xl border border-subtle/80 bg-panel/95 shadow-lg backdrop-blur-xl">
      {/* Horizontal Bottom Dock Bar (Always Visible, FreeHand / VS Code style) */}
      <div className="relative z-30 flex h-10 items-center justify-between gap-2 px-2.5">
        {/* Left: Smooth layoutId Sliding Tabs with Live Counts */}
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="relative flex items-center gap-0.5">
            {(
              [
                { id: "pty", label: "Terminal", icon: true, count: null, highlight: false },
                { id: "spans", label: "Spans", icon: false, count: latestDetail?.spans.length ?? 0, highlight: false },
                { id: "context", label: "Traces", icon: false, count: traceCount, highlight: false },
                { id: "queue", label: "Queue", icon: false, count: hitlItems.length, highlight: hitlItems.length > 0 }
              ] as const
            ).map((item) => {
              const active = open && tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (tab === item.id && open) {
                      onToggle();
                    } else {
                      setTab(item.id);
                      if (!open) onToggle();
                    }
                  }}
                  className={`relative z-10 flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active ? "text-primary" : "text-muted hover:text-primary"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="terminal-tab-slider"
                      transition={{ type: "spring", stiffness: 500, damping: 36 }}
                      className="absolute inset-0 -z-10 rounded-xl border border-accent/40 bg-elevated shadow-sm"
                    />
                  )}
                  {item.icon && <TerminalIcon className="h-3.5 w-3.5 text-accent" />}
                  <span>{item.label}</span>
                  {item.count !== null && (
                    <span
                      className={`rounded-md bg-canvas/80 px-1.5 py-0.5 font-mono text-[9px] ${
                        item.highlight ? "font-semibold text-verified" : "text-muted"
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <span className="ml-1 hidden truncate font-mono text-[9px] uppercase tracking-wider text-muted/70 xl:inline">
            TERMINAL · {activePaneLabel}
          </span>
        </div>

        {/* Right: Universal VS Code-Style Controls */}
        <div className="flex items-center gap-1">
          {open && tab === "pty" && (
            <>
              <span className="hidden items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] text-muted lg:inline-flex">
                <TerminalIcon className="h-3 w-3 text-accent/80" /> {activePaneLabel}
              </span>

              {/* New Terminal + Shell Picker (opens cleanly downward over viewport) */}
              <div ref={shellMenuRef} className="relative flex items-center">
                <button
                  type="button"
                  onClick={() => addPane()}
                  disabled={panes.length >= 3}
                  title="New terminal (auto-detects OS shell)"
                  className="flex h-7 items-center justify-center rounded-l-lg border border-subtle/70 bg-canvas/60 px-1.5 text-muted transition hover:border-accent/50 hover:text-primary disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCmdMenuOpen(false);
                    setShellMenuOpen((v) => !v);
                  }}
                  disabled={panes.length >= 3}
                  title="Choose shell (PowerShell / CMD / Bash / Zsh)"
                  className="flex h-7 items-center justify-center rounded-r-lg border border-l-0 border-subtle/70 bg-canvas/60 px-1 text-muted transition hover:border-accent/50 hover:text-primary disabled:opacity-40"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
                <AnimatePresence>
                  {shellMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.96 }}
                      transition={{ duration: 0.14 }}
                      className="glass-surface absolute right-0 top-full z-[70] mt-1.5 max-h-48 w-56 overflow-y-auto rounded-xl border border-subtle bg-panel p-1.5 shadow-2xl"
                    >
                      <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-muted">
                        System Shells ({shells[0]?.os ?? "local"})
                      </div>
                      {shells.length === 0 ? (
                        <div className="px-2 py-1.5 text-[11px] text-muted">
                          Default OS shell
                        </div>
                      ) : (
                        shells.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => addPane(s)}
                            className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[11px] text-primary transition hover:bg-elevated"
                          >
                            <span>{s.label}</span>
                            {s.is_default && (
                              <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[9px] text-accent">
                                default
                              </span>
                            )}
                          </button>
                        ))
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Split Terminal */}
              <button
                type="button"
                onClick={() => addPane()}
                disabled={panes.length >= 3}
                title="Split terminal pane (max 3)"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-40"
              >
                <SplitSquareHorizontal className="h-3.5 w-3.5" />
              </button>

              {/* Kill Active Pane */}
              <button
                type="button"
                onClick={() => closePane(activePaneId)}
                title="Kill active terminal session"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-mismatch/15 hover:text-mismatch"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>

              {/* Quick App Commands (...) */}
              <div ref={cmdMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShellMenuOpen(false);
                    setCmdMenuOpen((v) => !v);
                  }}
                  title="InvariaGate quick commands"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
                <AnimatePresence>
                  {cmdMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: -4, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -4, scale: 0.96 }}
                      transition={{ duration: 0.14 }}
                      className="glass-surface absolute right-0 top-full z-[70] mt-1.5 max-h-48 w-64 overflow-y-auto rounded-xl border border-subtle bg-panel p-1.5 shadow-2xl"
                    >
                      <div className="px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-muted">
                        InvariaGate Commands
                      </div>
                      {APP_QUICK_COMMANDS.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={() => runQuickCommand(item.cmd)}
                          className="block w-full rounded-lg px-2 py-1.5 text-left transition hover:bg-elevated"
                        >
                          <div className="text-[11px] font-medium text-primary">
                            {item.label}
                          </div>
                          <div className="truncate font-mono text-[9px] text-muted">
                            {item.cmd}
                          </div>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              <span className="mx-0.5 h-4 w-px bg-subtle/80" />
            </>
          )}

          {/* Maximize / Restore */}
          <button
            type="button"
            onClick={() => setMaximized((v) => !v)}
            title={maximized ? "Restore panel size" : "Maximize panel"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
          >
            {maximized ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>

          {/* Expand / Collapse Dock */}
          <button
            type="button"
            onClick={onToggle}
            title={open ? "Collapse bottom panel" : "Expand bottom panel"}
            aria-label={open ? "Collapse terminal drawer" : "Expand terminal drawer"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-200 ${
                open ? "rotate-0" : "rotate-180"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Expandable Viewport (mounts PTY lazily on first open, keeps alive when collapsed/tab-switched!) */}
      {hasOpened && (
        <div
          className={`overflow-hidden border-t border-subtle/60 transition-[height,opacity] duration-200 ease-out ${
            open
              ? maximized
                ? "h-[56vh] opacity-100"
                : "h-56 opacity-100"
              : "pointer-events-none h-0 border-t-0 opacity-0"
          }`}
        >
          <div className="h-full p-2.5">
            <div className={tab === "pty" ? "flex h-full w-full flex-col gap-2" : "hidden"}>
              {/* Guarded AI Command Bar (terminal_guard.rs -> live PTY) */}
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-subtle/70 bg-panel/80 px-2 py-1.5">
                <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  <ShieldCheck className="h-3 w-3 text-emerald-400" /> Guard
                </span>
                <input
                  value={guardInput}
                  onChange={(e) => {
                    setGuardInput(e.target.value);
                    setGuardError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && guardInput.trim()) {
                      e.preventDefault();
                      setGuardError(null);
                      void api
                        .classifyTerminalCommand(guardInput.trim())
                        .then(setGuardResult)
                        .catch((err) => setGuardError(String(err)));
                    }
                  }}
                  placeholder="Propose AI command (e.g. git status, rm -rf /)..."
                  className="min-w-[160px] flex-1 bg-transparent font-mono text-[11px] text-primary outline-none placeholder:text-muted/70"
                />
                <button
                  type="button"
                  disabled={!guardInput.trim()}
                  onClick={() => {
                    setGuardError(null);
                    void api
                      .classifyTerminalCommand(guardInput.trim())
                      .then(setGuardResult)
                      .catch((err) => setGuardError(String(err)));
                  }}
                  className="rounded-lg border border-subtle bg-elevated px-2.5 py-0.5 text-[10px] font-semibold text-primary transition hover:border-accent/50 disabled:opacity-45"
                >
                  Check
                </button>
                {guardResult && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      title={guardResult.reason}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[9px] font-semibold ${
                        guardResult.risk === "SAFE_READ"
                          ? "border-verified/40 bg-verified/12 text-verified"
                          : guardResult.risk === "WRITE_NEEDS_APPROVAL"
                            ? "border-amber-500/40 bg-amber-500/12 text-amber-400"
                            : "border-mismatch/40 bg-mismatch/12 text-mismatch"
                      }`}
                    >
                      {guardResult.risk === "SAFE_READ" ? (
                        <ShieldCheck className="h-3 w-3" />
                      ) : guardResult.risk === "WRITE_NEEDS_APPROVAL" ? (
                        <ShieldAlert className="h-3 w-3" />
                      ) : (
                        <ShieldX className="h-3 w-3" />
                      )}
                      {guardResult.risk}
                      <span className="text-muted">#{guardResult.command_sha256.slice(0, 6)}</span>
                    </span>
                    {guardResult.risk !== "BLOCKED_DANGEROUS" && (
                      <button
                        type="button"
                        onClick={() => {
                          const sid = sessionsRef.current[activePaneId];
                          if (!sid) {
                            setGuardError("No active PTY session yet.");
                            return;
                          }
                          void api
                            .executeGuardedTerminalCommand(
                              sid,
                              guardResult.command,
                              guardResult.requires_approval
                            )
                            .then(() => {
                              setGuardInput("");
                              setGuardResult(null);
                              setGuardError(null);
                            })
                            .catch((err) => setGuardError(String(err)));
                        }}
                        className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold transition ${
                          guardResult.risk === "SAFE_READ"
                            ? "bg-verified/20 text-verified hover:bg-verified/30"
                            : "bg-amber-500/20 text-amber-400 hover:bg-amber-500/30"
                        }`}
                      >
                        {guardResult.risk === "SAFE_READ" ? "Run Live" : "Approve & Run"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setGuardResult(null);
                        setGuardError(null);
                      }}
                      className="rounded p-0.5 text-muted hover:text-primary"
                      aria-label="Clear command check"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}
                {guardError && (
                  <span className="font-mono text-[9px] text-mismatch">{guardError}</span>
                )}
              </div>

              <div className="flex min-h-0 w-full flex-1 gap-2">
                {panes.map((pane) => (
                  <TerminalPane
                    key={pane.id}
                    pane={pane}
                    active={pane.id === activePaneId}
                    canClose={panes.length > 1}
                    onFocus={() => setActivePaneId(pane.id)}
                    onClose={() => closePane(pane.id)}
                    registerSession={registerSession}
                  />
                ))}
              </div>
            </div>

            {tab === "spans" && (
              <div className="h-full overflow-auto rounded-xl border border-subtle/70 bg-canvas/60 p-2.5 font-mono text-xs">
                {!latestDetail ? (
                  <div className="text-muted">Execute a run to inspect trajectory spans.</div>
                ) : (
                  <div className="space-y-1.5">
                    {latestDetail.spans.map((s) => (
                      <div
                        key={s.span_id}
                        className="flex items-center justify-between rounded-xl border border-subtle bg-panel px-3 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-muted">#{s.step_order}</span>
                          <span className="font-semibold text-primary">{s.span_name}</span>
                          <span className="rounded-md bg-elevated px-1.5 py-0.5 text-[10px] text-muted">
                            {s.span_kind}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          <span
                            className={
                              s.status === "OK"
                                ? "text-verified"
                                : s.status === "BLOCKED"
                                  ? "text-blocked"
                                  : "text-mismatch"
                            }
                          >
                            {s.status}
                          </span>
                          <span className="text-muted">{s.latency_ms}ms</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "queue" && (
              <div className="h-full space-y-1.5 overflow-auto rounded-xl border border-subtle/70 bg-canvas/60 p-2.5 text-xs">
                {hitlItems.length === 0 ? (
                  <div className="text-muted">No pending escalations in the HITL queue.</div>
                ) : (
                  hitlItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-subtle bg-panel px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-blocked/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-blocked">
                            {item.severity}
                          </span>
                          <span className="truncate font-mono text-[10px] text-muted">
                            {item.id} · {item.policy_rule_id ?? item.reason_code}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-primary">
                          {item.reason_code} {item.ticket_id ? `· ${item.ticket_id}` : ""}
                        </div>
                      </div>
                      {onResolveHitl && (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onResolveHitl(item.id, "approve")}
                            className="rounded-lg bg-verified/15 px-2 py-1 text-[10px] font-semibold text-verified transition hover:bg-verified/25"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveHitl(item.id, "reject")}
                            className="rounded-lg bg-mismatch/15 px-2 py-1 text-[10px] font-semibold text-mismatch transition hover:bg-mismatch/25"
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {tab === "context" && (
              <div className="grid h-full grid-cols-2 gap-2.5 overflow-auto font-mono text-[11px]">
                <div className="rounded-xl border border-subtle bg-canvas/70 p-2.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Context Snapshot
                  </div>
                  <pre className="whitespace-pre-wrap text-primary/85">
                    {latestDetail?.context_snapshot
                      ? JSON.stringify(latestDetail.context_snapshot, null, 2)
                      : "No context snapshot yet."}
                  </pre>
                </div>
                <div className="rounded-xl border border-subtle bg-canvas/70 p-2.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    API / CLI Calls (Redacted)
                  </div>
                  <pre className="whitespace-pre-wrap text-primary/85">
                    {latestDetail?.api_calls.length
                      ? JSON.stringify(latestDetail.api_calls, null, 2)
                      : "No API call records yet."}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
