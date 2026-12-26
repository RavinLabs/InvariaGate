import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api } from "../api";
import type { TraceDetail } from "../types";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronUp, Terminal as TerminalIcon } from "lucide-react";

interface TerminalDrawerProps {
  open: boolean;
  onToggle: () => void;
  latestDetail: TraceDetail | null;
}

export function TerminalDrawer({ open, onToggle, latestDetail }: TerminalDrawerProps) {
  const [tab, setTab] = useState<"pty" | "spans" | "context">("pty");
  const termRef = useRef<HTMLDivElement | null>(null);
  const sessionRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || tab !== "pty" || !termRef.current) return;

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
    term.open(termRef.current);
    fit.fit();

    let unlisten: (() => void) | null = null;
    api
      .ptySpawn(term.cols, term.rows)
      .then(async (sid) => {
        sessionRef.current = sid;
        unlisten = await listen<{ session_id: string; data: string }>("pty://output", (ev) => {
          if (ev.payload.session_id === sid) {
            term.write(ev.payload.data);
          }
        });
        term.onData((data) => {
          void api.ptyWrite(sid, data);
        });
      })
      .catch((err) => {
        term.writeln(`PTY unavailable in browser preview: ${String(err)}`);
      });

    return () => {
      if (unlisten) unlisten();
      term.dispose();
    };
  }, [open, tab]);

  const sendQuick = (cmd: string) => {
    if (sessionRef.current) {
      void api.ptyWrite(sessionRef.current, `${cmd}\r`);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, height: 0, y: 14 }}
      animate={{ opacity: 1, height: "auto", y: 0 }}
      exit={{ opacity: 0, height: 0, y: 14 }}
      transition={{ type: "spring", stiffness: 360, damping: 32, mass: 0.9 }}
      className="mx-4 mb-3 overflow-hidden rounded-2xl border border-subtle/80 bg-panel/95 shadow-xl backdrop-blur-xl"
    >
      <div className="flex h-10 items-center justify-between border-b border-subtle/70 bg-elevated/45 px-3">
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setTab("pty");
              if (!open) onToggle();
            }}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-medium transition ${
              tab === "pty"
                ? "bg-panel text-primary shadow-sm ring-1 ring-accent/35"
                : "text-muted hover:bg-panel/60 hover:text-primary"
            }`}
          >
            <TerminalIcon className="h-3.5 w-3.5 text-accent" /> Terminal (PTY)
          </button>
          <button
            onClick={() => {
              setTab("spans");
              if (!open) onToggle();
            }}
            className={`rounded-xl px-2.5 py-1 text-xs font-medium transition ${
              tab === "spans"
                ? "bg-panel text-primary shadow-sm ring-1 ring-accent/35"
                : "text-muted hover:bg-panel/60 hover:text-primary"
            }`}
          >
            Trajectory & Spans
          </button>
          <button
            onClick={() => {
              setTab("context");
              if (!open) onToggle();
            }}
            className={`rounded-xl px-2.5 py-1 text-xs font-medium transition ${
              tab === "context"
                ? "bg-panel text-primary shadow-sm ring-1 ring-accent/35"
                : "text-muted hover:bg-panel/60 hover:text-primary"
            }`}
          >
            Context & API
          </button>
        </div>

        <div className="flex items-center gap-2">
          {open && tab === "pty" && (
            <button
              onClick={() => sendQuick("opencode --version; node -v; cargo --version")}
              className="rounded-lg border border-subtle bg-canvas/70 px-2 py-0.5 font-mono text-[10px] text-muted transition hover:border-accent/50 hover:text-primary"
            >
              Check CLIs
            </button>
          )}
          <button
            onClick={onToggle}
            className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-primary"
            aria-label={open ? "Close terminal" : "Open terminal"}
          >
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence mode="wait">
        {open && (
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="h-56 p-2.5"
          >
            {tab === "pty" && (
              <div className="h-full w-full overflow-hidden rounded-xl border border-subtle/80 bg-[#0F131A] p-2 shadow-inner">
                <div ref={termRef} className="h-full w-full" />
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
