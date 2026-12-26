import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X } from "lucide-react";
import brandLogo from "../../assets/logo.svg";

interface TitleBarProps {
  liveSync?: "connecting" | "live" | "offline";
}

function safeGetWindow() {
  try {
    return getCurrentWindow();
  } catch {
    return null;
  }
}

export function TitleBar({ liveSync = "offline" }: TitleBarProps) {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = safeGetWindow();
    if (!win) return;
    let unlisten: (() => void) | undefined;

    void win
      .isMaximized()
      .then(setMaximized)
      .catch(() => {});

    void win
      .onResized(() => {
        void win
          .isMaximized()
          .then(setMaximized)
          .catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const handleMinimize = () => {
    void safeGetWindow()?.minimize();
  };

  const handleToggleMaximize = () => {
    const win = safeGetWindow();
    if (!win) return;
    void win.toggleMaximize();
  };

  const handleClose = () => {
    void safeGetWindow()?.close();
  };

  return (
    <header
      data-tauri-drag-region
      onDoubleClick={handleToggleMaximize}
      className="flex h-9 w-full shrink-0 select-none items-center justify-between border-b border-subtle/60 bg-canvas/95 pl-3 pr-1 text-xs backdrop-blur-xl"
    >
      {/* Left: Brand Identity */}
      <div
        data-tauri-drag-region
        className="flex min-w-0 items-center gap-2"
      >
        <img
          data-tauri-drag-region
          src={brandLogo}
          alt="InvariaGate"
          className="h-4.5 w-4.5 shrink-0 select-none object-contain"
          style={{ width: 18, height: 18 }}
        />
        <span
          data-tauri-drag-region
          className="text-[12px] font-semibold tracking-tight text-primary"
        >
          Invaria<span className="text-accent">Gate</span>
        </span>
        <span
          data-tauri-drag-region
          className="hidden rounded-md border border-subtle/70 bg-elevated/70 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase tracking-wider text-muted sm:inline-flex"
        >
          Runtime Verification Console
        </span>
        <span
          data-tauri-drag-region
          className="hidden items-center gap-1 rounded-md border border-subtle/60 bg-panel/70 px-1.5 py-0.5 font-mono text-[9px] text-muted md:inline-flex"
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              liveSync === "live" ? "ig-live-dot bg-verified" : "bg-muted/60"
            }`}
          />
          {liveSync === "live" ? "LIVE" : "LOCAL"}
        </span>
      </div>

      {/* Right: Elegant Window Controls */}
      <div className="flex h-full items-center gap-0.5 py-1">
        <button
          type="button"
          onClick={handleMinimize}
          aria-label="Minimize window"
          className="flex h-7 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleToggleMaximize}
          aria-label={maximized ? "Restore window" : "Maximize window"}
          className="flex h-7 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-elevated hover:text-primary"
        >
          {maximized ? (
            <Copy className="h-3 w-3 rotate-90" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close window"
          className="flex h-7 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-rose-500/90 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
