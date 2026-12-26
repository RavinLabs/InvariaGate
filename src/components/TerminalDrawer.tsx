import { useEffect, useRef, useState } from "react";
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
  SplitSquareHorizontal,
  Terminal as TerminalIcon,
  Trash2,
  X
} from "lucide-react";
import { api } from "../api";
import type { TraceDetail } from "../types";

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
}

const APP_QUICK_COMMANDS: Array<{ label: string; cmd: string }> = [
  { label: "Check CLIs & Versions", cmd: "opencode --version; node -v; cargo --version" },
  { label: "Run 20-Case Benchmark", cmd: "npm --prefix agent-bridge run benchmark" },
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
  onFocus: () => void;
  registerSession: (paneId: string, sid: string | null) => void;
}

function TerminalPane({ pane, active, onFocus, registerSession }: TerminalPaneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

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

    api
      .ptySpawn(term.cols, term.rows, pane.shellId)
      .then(async (sessionId) => {
        sid = sessionId;
        registerSession(pane.id, sessionId);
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
      ro.disconnect();
      if (unlisten) unlisten();
      if (sid) {
        void api.ptyKill(sid).catch(() => {});
      }
      registerSession(pane.id, null);
      term.dispose();
    };
  }, [pane.id, pane.shellId, registerSession]);

  return (
    <div
      onMouseDown={onFocus}
      className={`relative flex h-full min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-[#0F131A] p-2 shadow-inner transition ${
        active ? "border-accent/55" : "border-subtle/75"
      }`}
    >
      <div className="mb-1 flex shrink-0 items-center justify-between px-1 font-mono text-[9px] uppercase tracking-wider text-muted/80">
        <span className={active ? "text-accent" : ""}>{pane.label}</span>
        <span>{active ? "active" : "idle"}</span>
      </div>
      <div ref={hostRef} className="min-h-0 w-full flex-1" />
    </div>
  );
}

export function TerminalDrawer({ open, onToggle, latestDetail }: TerminalDrawerProps) {
  const [tab, setTab] = useState<"pty" | "spans" | "context">("pty");
  const [shells, setShells] = useState<ShellInfo[]>([]);
  const [panes, setPanes] = useState<PaneState[]>([{ id: "pane-1", label: "System Shell" }]);
  const [activePaneId, setActivePaneId] = useState("pane-1");
  const [maximized, setMaximized] = useState(false);
  const [shellMenuOpen, setShellMenuOpen] = useState(false);
  const [cmdMenuOpen, setCmdMenuOpen] = useState(false);
  const sessionsRef = useRef<Record<string, string | null>>({});
  const shellMenuRef = useRef<HTMLDivElement | null>(null);
  const cmdMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api
      .ptyListShells()
      .then((list) => {
        setShells(list);
        const def = list.find((s) => s.is_default) ?? list[0];
        if (def) {
          setPanes((prev) =>
            prev.length === 1 && !prev[0].shellId
              ? [{ id: prev[0].id, shellId: def.id, label: def.label }]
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

  const registerSession = (paneId: string, sid: string | null) => {
    sessionsRef.current[paneId] = sid;
  };

  const addPane = (shell?: ShellInfo) => {
    const target = shell ?? shells.find((s) => s.is_default) ?? shells[0];
    const id = `pane-${Date.now()}`;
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

  const killActivePane = () => {
    const sid = sessionsRef.current[activePaneId];
    if (sid) {
      void api.ptyKill(sid).catch(() => {});
    }
    setPanes((prev) => {
      if (prev.length <= 1) {
        // Recreate default pane cleanly instead of leaving an empty box
        const def = shells.find((s) => s.is_default) ?? shells[0];
        const freshId = `pane-${Date.now()}`;
        setActivePaneId(freshId);
        return [{ id: freshId, shellId: def?.id, label: def?.label ?? "System Shell" }];
      }
      const next = prev.filter((p) => p.id !== activePaneId);
      setActivePaneId(next[next.length - 1].id);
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
    <motion.div
      initial={{ opacity: 0, height: 0, y: 14 }}
      animate={{ opacity: 1, height: "auto", y: 0 }}
      exit={{ opacity: 0, height: 0, y: 14 }}
      transition={{ type: "spring", stiffness: 360, damping: 32, mass: 0.9 }}
      className="mx-4 mb-3 overflow-hidden rounded-2xl border border-subtle/80 bg-panel/95 shadow-xl backdrop-blur-xl"
    >
      {/* Toolbar */}
      <div className="flex h-10 items-center justify-between gap-2 border-b border-subtle/70 bg-elevated/45 px-3">
        {/* Left: Smooth layoutId Sliding Tabs */}
        <div className="relative flex items-center gap-0.5 rounded-xl border border-subtle/60 bg-canvas/55 p-0.5">
          {(
            [
              { id: "pty", label: "Terminal (PTY)", icon: true },
              { id: "spans", label: "Trajectory & Spans", icon: false },
              { id: "context", label: "Context & API", icon: false }
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  if (!open) onToggle();
                }}
                className={`relative z-10 flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active ? "text-primary" : "text-muted hover:text-primary"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="terminal-tab-slider"
                    transition={{ type: "spring", stiffness: 500, damping: 36 }}
                    className="absolute inset-0 -z-10 rounded-lg bg-panel shadow-sm ring-1 ring-accent/35"
                  />
                )}
                {item.icon && <TerminalIcon className="h-3.5 w-3.5 text-accent" />}
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right: Universal VS Code-Style Controls */}
        <div className="flex items-center gap-1">
          {open && tab === "pty" && (
            <>
              <span className="hidden items-center gap-1 rounded-lg px-2 py-0.5 font-mono text-[10px] text-muted lg:inline-flex">
                <TerminalIcon className="h-3 w-3 text-accent/80" /> {activePaneLabel}
              </span>

              {/* New Terminal + Shell Picker */}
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
                  onClick={() => setShellMenuOpen((v) => !v)}
                  disabled={panes.length >= 3}
                  title="Choose shell (PowerShell / CMD / Bash / Zsh)"
                  className="flex h-7 items-center justify-center rounded-r-lg border border-l-0 border-subtle/70 bg-canvas/60 px-1 text-muted transition hover:border-accent/50 hover:text-primary disabled:opacity-40"
                >
                  <ChevronDown className="h-3 w-3" />
                </button>
                <AnimatePresence>
                  {shellMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.14 }}
                      className="glass-surface absolute bottom-full right-0 z-50 mb-1.5 w-52 overflow-hidden rounded-xl border border-subtle bg-panel/95 p-1 shadow-2xl"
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
                              <span className="rounded bg-accent/15 px-1 py-0.5 font-mono text-[9px] text-accent">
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
                onClick={killActivePane}
                title="Kill active terminal session"
                className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-mismatch/15 hover:text-mismatch"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>

              {/* Quick App Commands (...) */}
              <div ref={cmdMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setCmdMenuOpen((v) => !v)}
                  title="InvariaGate quick commands"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
                <AnimatePresence>
                  {cmdMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.96 }}
                      transition={{ duration: 0.14 }}
                      className="glass-surface absolute bottom-full right-0 z-50 mb-1.5 w-60 overflow-hidden rounded-xl border border-subtle bg-panel/95 p-1 shadow-2xl"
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

          {/* Close Terminal */}
          <button
            type="button"
            onClick={onToggle}
            title="Close terminal drawer"
            aria-label="Close terminal drawer"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Viewport */}
      <AnimatePresence mode="wait">
        {open && (
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className={`p-2.5 transition-[height] duration-200 ${
              maximized ? "h-[56vh]" : "h-56"
            }`}
          >
            {tab === "pty" && (
              <div className="flex h-full w-full gap-2">
                {panes.map((pane) => (
                  <TerminalPane
                    key={pane.id}
                    pane={pane}
                    active={pane.id === activePaneId}
                    onFocus={() => setActivePaneId(pane.id)}
                    registerSession={registerSession}
                  />
                ))}
              </div>
            )}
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
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
