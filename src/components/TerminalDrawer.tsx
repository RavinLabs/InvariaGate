import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { api } from "../api";
import type { TraceDetail } from "../types";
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
        background: "#0B0D10",
        foreground: "#E6EDF3",
        cursor: "#10B981"
      },
      fontFamily: "JetBrains Mono, Consolas, monospace",
      fontSize: 12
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
    <div className="border-t border-subtle bg-panel">
      <div className="flex h-9 items-center justify-between px-3">
        <div className="flex items-center gap-1">
          <button
            onClick={() => {
              setTab("pty");
              if (!open) onToggle();
            }}
            className={`flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium ${
              tab === "pty" ? "bg-elevated text-primary" : "text-muted hover:text-primary"
            }`}
          >
            <TerminalIcon className="h-3.5 w-3.5" /> Terminal (PTY)
          </button>
          <button
            onClick={() => {
              setTab("spans");
              if (!open) onToggle();
            }}
            className={`rounded px-2.5 py-1 text-xs font-medium ${
              tab === "spans" ? "bg-elevated text-primary" : "text-muted hover:text-primary"
            }`}
          >
            Trajectory & Spans
          </button>
          <button
            onClick={() => {
              setTab("context");
              if (!open) onToggle();
            }}
            className={`rounded px-2.5 py-1 text-xs font-medium ${
              tab === "context" ? "bg-elevated text-primary" : "text-muted hover:text-primary"
            }`}
          >
            Context & API
          </button>
        </div>

        <div className="flex items-center gap-2">
          {open && tab === "pty" && (
            <>
              <button
                onClick={() => sendQuick("opencode --version; node -v; cargo --version")}
                className="rounded border border-subtle px-2 py-0.5 font-mono text-[10px] text-muted hover:text-primary"
              >
                Check CLIs
              </button>
            </>
          )}
          <button onClick={onToggle} className="text-muted hover:text-primary">
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="h-52 border-t border-subtle bg-canvas">
          {tab === "pty" && <div ref={termRef} className="h-full w-full p-2" />}
          {tab === "spans" && (
            <div className="h-full overflow-auto p-3 font-mono text-xs">
              {!latestDetail ? (
                <div className="text-muted">Execute a run to inspect trajectory spans.</div>
              ) : (
                <div className="space-y-1.5">
                  {latestDetail.spans.map((s) => (
                    <div
                      key={s.span_id}
                      className="flex items-center justify-between rounded border border-subtle bg-panel px-3 py-1.5"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-muted">#{s.step_order}</span>
                        <span className="font-semibold text-primary">{s.span_name}</span>
                        <span className="rounded bg-elevated px-1.5 py-0.5 text-[10px] text-muted">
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
            <div className="grid h-full grid-cols-2 gap-3 overflow-auto p-3 font-mono text-[11px]">
              <div className="rounded border border-subtle bg-panel p-2">
                <div className="mb-1 text-muted">Context Snapshot</div>
                <pre className="whitespace-pre-wrap text-primary/85">
                  {latestDetail?.context_snapshot
                    ? JSON.stringify(latestDetail.context_snapshot, null, 2)
                    : "No context snapshot yet."}
                </pre>
              </div>
              <div className="rounded border border-subtle bg-panel p-2">
                <div className="mb-1 text-muted">API / CLI Calls (Redacted)</div>
                <pre className="whitespace-pre-wrap text-primary/85">
                  {latestDetail?.api_calls.length
                    ? JSON.stringify(latestDetail.api_calls, null, 2)
                    : "No API call records yet."}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
