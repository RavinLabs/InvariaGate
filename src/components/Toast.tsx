import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

export type ToastKind = "success" | "warning" | "error" | "info";

export interface ToastMessage {
  id: string;
  kind: ToastKind;
  title: string;
  detail?: string;
}

export function ToastStack({
  toasts,
  onDismiss
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="pointer-events-none fixed bottom-12 right-4 z-50 flex w-80 flex-col gap-2">
      <AnimatePresence initial={false}>
        {toasts.map((t) => {
          const Icon =
            t.kind === "success"
              ? CheckCircle2
              : t.kind === "warning"
                ? AlertTriangle
                : t.kind === "error"
                  ? XCircle
                  : Info;
          const tone =
            t.kind === "success"
              ? "text-verified border-verified/40"
              : t.kind === "warning"
                ? "text-blocked border-blocked/40"
                : t.kind === "error"
                  ? "text-mismatch border-mismatch/40"
                  : "text-accent border-accent/40";

          return (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.95 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className={`glass-surface pointer-events-auto flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-xs ${tone}`}
            >
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-primary">{t.title}</div>
                {t.detail && <div className="mt-0.5 truncate text-[11px] text-muted">{t.detail}</div>}
              </div>
              <button
                onClick={() => onDismiss(t.id)}
                className="text-muted transition hover:text-primary"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
