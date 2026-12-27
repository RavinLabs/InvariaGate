import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

interface AnimatedSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: string;
  className?: string;
}

/**
 * Custom rounded-square frosted-glass dropdown with smooth Motion open/close
 * animations, active checkmark, click-outside dismissal, and keyboard navigation.
 */
export const AnimatedSelect: React.FC<AnimatedSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  label,
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  // Close on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <label className="mb-2 block font-mono text-[10px] uppercase tracking-widest text-slate-400">
          {label}
        </label>
      )}

      {/* Rounded-square trigger */}
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm backdrop-blur-xl transition-all duration-200 focus:outline-none ${
          open
            ? 'border-emerald-400/55 bg-[#0c1420]/90 text-white shadow-[0_0_24px_rgba(16,185,129,0.16)]'
            : 'border-white/15 bg-white/[0.045] text-white hover:border-white/25 hover:bg-white/[0.07]'
        }`}
      >
        <span className={`truncate font-medium ${selected ? 'text-white' : 'text-slate-400'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="shrink-0 text-slate-400"
        >
          <ChevronDown className={`h-4 w-4 ${open ? 'text-emerald-300' : ''}`} />
        </motion.span>
      </button>

      {/* Smooth animated floating rounded-square menu */}
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.97 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-white/15 bg-[#0a1019]/95 p-1.5 shadow-[0_22px_56px_rgba(0,0,0,0.62)] backdrop-blur-2xl"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <li key={opt.value} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-200'
                        : 'text-slate-200 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{opt.label}</div>
                      {opt.description && (
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          {opt.description}
                        </div>
                      )}
                    </div>
                    {active && <Check className="h-4 w-4 shrink-0 text-emerald-300" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
};
