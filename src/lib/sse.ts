export const LOCAL_SSE_URL = "http://127.0.0.1:8787/api/events/sse";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export interface LocalSseOptions {
  onConnected?: () => void;
  onMonitor?: (ev: MessageEvent) => void;
  onMessage?: (ev: MessageEvent) => void;
  onOffline?: () => void;
  maxRetries?: number;
}

/**
 * Opens an EventSource to the local Tauri Rust bridge (127.0.0.1:8787/api/events/sse)
 * ONLY when running inside Tauri, with bounded exponential backoff so browsers and
 * startup races never flood DevTools with net::ERR_CONNECTION_REFUSED errors.
 */
export function openLocalSse(opts: LocalSseOptions): () => void {
  if (!isTauriRuntime()) {
    opts.onOffline?.();
    return () => {};
  }

  let closed = false;
  let es: EventSource | null = null;
  let timer: number | null = null;
  let attempt = 0;
  const maxRetries = opts.maxRetries ?? 3;

  const connect = () => {
    if (closed) return;
    try {
      es = new EventSource(LOCAL_SSE_URL);
      es.addEventListener("connected", () => {
        attempt = 0;
        opts.onConnected?.();
      });
      if (opts.onMonitor) {
        es.addEventListener("monitor", (ev) => {
          attempt = 0;
          opts.onMonitor?.(ev as MessageEvent);
        });
      }
      if (opts.onMessage) {
        es.addEventListener("message", (ev) => {
          attempt = 0;
          opts.onMessage?.(ev as MessageEvent);
        });
      }
      es.onerror = () => {
        opts.onOffline?.();
        if (es) {
          es.close();
          es = null;
        }
        if (closed || attempt >= maxRetries) return;
        const delayMs = 4000 * Math.pow(2, attempt);
        attempt += 1;
        timer = window.setTimeout(connect, delayMs);
      };
    } catch {
      opts.onOffline?.();
    }
  };

  connect();

  return () => {
    closed = true;
    if (timer !== null) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (es) {
      es.close();
      es = null;
    }
  };
}
