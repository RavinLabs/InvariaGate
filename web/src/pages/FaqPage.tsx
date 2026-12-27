import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Search, X, Plus, Minus, ArrowRight, BookOpen } from 'lucide-react';
import { FAQ_ITEMS } from '../data/content';

const CATEGORIES = [
  'All',
  'Product & B2B',
  'Architecture & Safety',
  'Pricing & Early Access',
  'Integrations',
  'Security',
] as const;

const handleSpotlightMove = (e: React.MouseEvent<HTMLElement>) => {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
};

export const FaqPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [openId, setOpenId] = useState<string | null>(FAQ_ITEMS[0].id);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement !== inputRef.current) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      const catOk = category === 'All' || item.category === category;
      if (!catOk) return false;
      if (!q) return true;
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.tag && item.tag.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  return (
    <div className="relative z-10 mx-auto max-w-5xl px-4 pb-16 pt-28 sm:px-6 sm:pt-36 lg:px-8">
      {/* Open Editorial Header */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-300">
          Knowledge Base · FAQ &amp; Q&amp;A
        </span>
        <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.03em] text-white sm:text-5xl">
          Questions, answered <span className="text-gradient-accent">transparently.</span>
        </h1>
        <p className="mt-4 max-w-2xl text-base text-slate-400">
          Search across multipurpose workflows, live execution history, security guarantees,
          early access, and custom integrations for any business.
        </p>
      </motion.div>

      {/* Clean Open Search Underline Bar */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.06 }}
        className="mt-10 flex items-center gap-3 border-b border-white/20 pb-3.5 transition-colors focus-within:border-emerald-400"
      >
        <Search className="h-5 w-5 shrink-0 text-emerald-300" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search e.g. templates, history, silent drop, early access, Docker..."
          className="w-full bg-transparent text-base text-white placeholder-slate-500 outline-none sm:text-lg"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="rounded-lg p-1 text-slate-400 transition hover:text-white"
            aria-label="Clear search"
          >
            <X className="h-4 w-4" />
          </button>
        ) : (
          <kbd className="hidden rounded border border-white/15 px-2 py-0.5 font-mono text-[10px] text-slate-400 sm:inline-block">
            /
          </kbd>
        )}
      </motion.div>

      {/* Minimal Underline Category Filter Tabs */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
        <div className="flex flex-wrap gap-5">
          {CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`relative pb-1.5 text-xs font-medium transition ${
                  active ? 'text-white' : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="faq-cat-underline"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-gradient-to-r from-emerald-400 to-cyan-400"
                  />
                )}
                {cat}
              </button>
            );
          })}
        </div>
        <div className="font-mono text-[11px] text-slate-500">
          <span className="text-emerald-300">{filtered.length}</span> / {FAQ_ITEMS.length}
        </div>
      </div>

      {/* Open Hairline Accordion Ledger with Oversized Index Numbers & Spotlight */}
      <div className="mt-2">
        <AnimatePresence mode="popLayout">
          {filtered.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="border-b border-white/10 py-16 text-center"
            >
              <p className="text-base font-semibold text-white">No matching questions found</p>
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setCategory('All');
                }}
                className="mt-3 font-mono text-xs text-emerald-300 underline underline-offset-4"
              >
                Reset search &amp; filters
              </button>
            </motion.div>
          ) : (
            filtered.map((item, idx) => {
              const isOpen = openId === item.id;
              return (
                <motion.div
                  key={item.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.22 }}
                  onMouseMove={handleSpotlightMove}
                  className={`spotlight-row border-b border-white/10 transition-colors ${
                    isOpen ? 'border-emerald-400/35' : 'hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="grid w-full grid-cols-12 items-start gap-4 py-6 text-left"
                  >
                    <span
                      className={`col-span-2 font-mono text-2xl font-light tracking-tight transition sm:col-span-1 sm:text-3xl ${
                        isOpen ? 'text-emerald-300' : 'text-slate-600'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    <div className="col-span-9 sm:col-span-10">
                      <div className="mb-1.5 flex flex-wrap items-center gap-3 font-mono text-[10px] uppercase tracking-wider">
                        <span className={isOpen ? 'text-emerald-300' : 'text-slate-500'}>
                          {item.category}
                        </span>
                        {item.tag && <span className="text-slate-500">· {item.tag}</span>}
                      </div>
                      <h3 className="text-base font-bold text-white sm:text-lg">{item.question}</h3>
                    </div>

                    <div className="col-span-1 flex justify-end pt-1">
                      {isOpen ? (
                        <Minus className="h-4 w-4 text-emerald-300" />
                      ) : (
                        <Plus className="h-4 w-4 text-slate-500" />
                      )}
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="grid grid-cols-12 pb-6">
                          <div className="col-span-10 col-start-3 text-sm leading-relaxed text-slate-300 sm:col-span-9 sm:col-start-2 sm:text-[15px]">
                            {item.answer}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>

      {/* Minimal Bottom Help Line */}
      <div className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-8 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-lg font-bold text-white">Still exploring?</h3>
          <p className="mt-1 text-sm text-slate-400">
            Jump straight into the Visual Docs or request an Early Access cohort slot.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Link
            to="/docs"
            className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-300 transition hover:text-emerald-200"
          >
            <BookOpen className="h-4 w-4" />
            Visual Docs
          </Link>
          <Link
            to="/pricing"
            className="btn-primary-glass inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold"
          >
            Request Early Access
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
};
