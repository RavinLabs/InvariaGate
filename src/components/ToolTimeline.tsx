import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronRight, type LucideIcon } from "lucide-react";

export interface TimelineStep {
  id: string;
  verb: string;
  chip: string;
  icon: LucideIcon;
  latencyMs?: number;
  status?: "calling" | "ok" | "blocked" | "warn" | "error";
}

export interface TimelineStat {
  label: string;
  added?: number;
  removed?: number;
  tone?: "verified" | "blocked" | "mismatch" | "muted";
}

interface ToolTimelineProps {
  steps: TimelineStep[];
  visibleSteps?: number;
  streaming: boolean;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  activeLabel?: string;
  restingLabel: string;
  stats?: TimelineStat[];
  className?: string;
}

export function ToolTimeline({
  steps,
  visibleSteps,
  streaming,
  open,
  onOpenChange,
  activeLabel = "Working",
  restingLabel,
  stats = [],
  className = ""
}: ToolTimelineProps) {
  const clamped =
    visibleSteps === undefined
      ? steps.length
      : Math.max(0, Math.min(steps.length, Math.floor(visibleSteps)));
  const shown = steps.slice(0, clamped);

  if (steps.length === 0 && !streaming) return null;

  return (
    <div
      data-slot="tool-timeline"
      className={`overflow-hidden rounded-xl border border-subtle/80 bg-canvas/55 ${className}`}
    >
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] font-medium transition hover:bg-elevated/45"
      >
        <span className="flex items-center gap-1.5">
          {open ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
          )}
          <span className={streaming ? "ig-shimmer-text font-semibold" : "text-muted"}>
            {streaming ? activeLabel : restingLabel}
          </span>
        </span>
        {shown.length > 0 && (
          <span className="font-mono text-[9px] text-muted">
            {shown.length} {shown.length === 1 ? "step" : "steps"}
          </span>
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && (shown.length > 0 || stats.length > 0) && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden border-t border-subtle/60 bg-panel/45"
          >
            <div className="space-y-1 px-3 py-2">
              <AnimatePresence initial={false}>
                {shown.map((step, idx) => {
                  const Icon = step.icon;
                  const isLastActive = streaming && idx === shown.length - 1;
                  return (
                    <motion.div
                      key={step.id}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.14 }}
                      className="flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isLastActive
                              ? "text-accent"
                              : step.status === "error" || step.status === "blocked"
                                ? "text-mismatch"
                                : step.status === "warn"
                                  ? "text-blocked"
                                  : "text-muted"
                          }`}
                        />
                        <span
                          className={`shrink-0 font-semibold ${
                            isLastActive ? "ig-shimmer-text" : "text-primary/90"
                          }`}
                        >
                          {step.verb}
                        </span>
                        <span className="truncate rounded-md border border-subtle/80 bg-canvas/80 px-1.5 py-0.5 font-mono text-[10px] text-muted">
                          {step.chip}
                        </span>
                      </div>
                      {step.latencyMs !== undefined && (
                        <span className="shrink-0 font-mono text-[9px] text-muted">
                          {step.latencyMs}ms
                        </span>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {stats.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1.5">
                  {stats.map((st, i) => (
                    <span
                      key={`${st.label}-${i}`}
                      className="inline-flex items-center gap-1 rounded-md border border-subtle bg-canvas/70 px-1.5 py-0.5 font-mono text-[9px]"
                    >
                      <span className="text-primary/85">{st.label}</span>
                      {st.added !== undefined && (
                        <span className="font-semibold text-verified">+{st.added}</span>
                      )}
                      {st.removed !== undefined && (
                        <span className="font-semibold text-mismatch">-{st.removed}</span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
