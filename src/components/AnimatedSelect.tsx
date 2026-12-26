import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";

export interface AnimatedSelectOption {
  value: string;
  label: string;
  badge?: string;
  disabled?: boolean;
}

interface AnimatedSelectProps {
  value: string;
  options: AnimatedSelectOption[];
  onChange: (value: string) => void;
  prefix?: string;
  direction?: "up" | "down";
  align?: "left" | "right";
  title?: string;
  className?: string;
}

export function AnimatedSelect({
  value,
  options,
  onChange,
  prefix,
  direction = "up",
  align = "left",
  title,
  className = ""
}: AnimatedSelectProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const current = options.find((o) => o.value === value) ?? options[0];

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <button
        type="button"
        title={title}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-7 max-w-full items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-medium transition ${
          open
            ? "border-accent/60 bg-elevated text-primary shadow-sm"
            : "border-subtle bg-panel/90 text-primary hover:border-accent/45"
        }`}
      >
        {prefix && <span className="shrink-0 text-muted">{prefix}</span>}
        <span className="truncate font-mono text-[11px]">
          {current?.label ?? value}
        </span>
        <ChevronDown
          className={`h-3 w-3 shrink-0 text-muted transition-transform duration-150 ${
            open ? "rotate-180 text-accent" : ""
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: direction === "up" ? 6 : -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: direction === "up" ? 6 : -6, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
            className={`glass-surface absolute z-50 min-w-[200px] overflow-hidden rounded-2xl border border-subtle bg-panel/95 p-1.5 shadow-2xl backdrop-blur-xl ${
              direction === "up" ? "bottom-full mb-2" : "top-full mt-2"
            } ${align === "right" ? "right-0" : "left-0"}`}
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left font-mono text-[11px] transition disabled:opacity-45 ${
                    active
                      ? "bg-accent/15 font-semibold text-accent"
                      : "text-primary/90 hover:bg-elevated"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {opt.badge && (
                      <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[9px] uppercase text-muted">
                        {opt.badge}
                      </span>
                    )}
                    {active && <Check className="h-3 w-3 text-accent" />}
                  </span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
