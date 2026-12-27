import React, { useMemo, useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Search,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  FileCode2,
  Clock,
  Menu,
  X,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { DOC_ITEMS } from '../data/content';

/**
 * Visual Docs Portal:
 * - Left pane: Full searchable Contents tree with keyboard ↑ / ↓ navigation.
 * - Right pane: Dedicated visual preview for ONLY the selected doc item,
 *   complete with reading progress rail and animated diagram flow pulses.
 */
export const DocsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialId = searchParams.get('doc') || DOC_ITEMS[0].id;
  const [selectedId, setSelectedId] = useState(
    DOC_ITEMS.some((d) => d.id === initialId) ? initialId : DOC_ITEMS[0].id
  );
  const [filter, setFilter] = useState('');
  const [copied, setCopied] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    const paramDoc = searchParams.get('doc');
    if (paramDoc && DOC_ITEMS.some((d) => d.id === paramDoc)) {
      setSelectedId(paramDoc);
    }
  }, [searchParams]);

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setSearchParams({ doc: id }, { replace: true });
    setCopied(false);
    setMobileDrawerOpen(false);
  };

  // Keyboard ↑ / ↓ navigation between documentation items
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;

      const idx = DOC_ITEMS.findIndex((d) => d.id === selectedId);
      if (idx === -1) return;
      e.preventDefault();
      if (e.key === 'ArrowDown' && idx < DOC_ITEMS.length - 1) {
        handleSelect(DOC_ITEMS[idx + 1].id);
      } else if (e.key === 'ArrowUp' && idx > 0) {
        handleSelect(DOC_ITEMS[idx - 1].id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const map = new Map<string, typeof DOC_ITEMS>();
    for (const item of DOC_ITEMS) {
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.group.toLowerCase().includes(q) &&
        !item.summary.toLowerCase().includes(q)
      ) {
        continue;
      }
      const list = map.get(item.group) || [];
      list.push(item);
      map.set(item.group, list);
    }
    return Array.from(map.entries());
  }, [filter]);

  const currentIndex = Math.max(
    0,
    DOC_ITEMS.findIndex((d) => d.id === selectedId)
  );
  const currentDoc = DOC_ITEMS[currentIndex];
  const prevDoc = currentIndex > 0 ? DOC_ITEMS[currentIndex - 1] : null;
  const nextDoc = currentIndex < DOC_ITEMS.length - 1 ? DOC_ITEMS[currentIndex + 1] : null;
  const progressPct = ((currentIndex + 1) / DOC_ITEMS.length) * 100;

  const handleCopy = async () => {
    if (!currentDoc.code) return;
    try {
      await navigator.clipboard.writeText(currentDoc.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 pb-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-300" />
          <span className="font-mono text-xs font-bold uppercase tracking-wider text-white">
            Contents
          </span>
        </div>
        <span className="font-mono text-[10px] text-slate-500">↑ ↓ navigate</span>
      </div>

      <div className="mb-4 flex items-center gap-2 border-b border-white/15 pb-2 focus-within:border-emerald-400">
        <Search className="h-3.5 w-3.5 text-slate-500" />
        <input
          type="text"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter contents..."
          className="w-full bg-transparent text-xs text-white placeholder-slate-500 outline-none"
        />
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto pr-1" aria-label="Documentation Contents">
        {groups.map(([groupName, items]) => (
          <div key={groupName}>
            <div className="mb-2 px-2 font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              {groupName}
            </div>
            <div className="space-y-0.5">
              {items.map((item) => {
                const active = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`relative flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs font-medium transition ${
                      active ? 'text-emerald-200' : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="docs-sidebar-active"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-y-1 left-0 w-[2px] rounded-full bg-emerald-400"
                      />
                    )}
                    <span className="truncate pl-1.5">{item.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 pb-16 pt-28 sm:px-6 sm:pt-32 lg:px-8">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-300">
            Visual Documentation Portal
          </span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Interactive Docs &amp; Live Previews
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="glass-chip inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-white lg:hidden"
        >
          <Menu className="h-4 w-4 text-emerald-300" />
          Browse Contents
        </button>
      </div>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileDrawerOpen(false)}
          >
            <motion.aside
              initial={{ x: -300 }}
              animate={{ x: 0 }}
              exit={{ x: -300 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-nav h-full w-80 max-w-[85vw] rounded-none border-r border-white/15 p-5"
            >
              <div className="mb-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="glass-chip rounded-lg p-1.5 text-slate-300"
                  aria-label="Close contents"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {SidebarContent}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Split Pane: Left Contents | Right Individual Preview */}
      <div className="grid items-start gap-8 lg:grid-cols-12">
        <aside className="hidden lg:sticky lg:top-24 lg:col-span-3 lg:block">
          <div className="max-h-[calc(100vh-140px)] overflow-y-auto pr-2">{SidebarContent}</div>
        </aside>

        <main className="lg:border-l lg:border-white/10 lg:pl-10 lg:col-span-9">
          {/* Reading Progress Rail */}
          <div className="mb-6 flex items-center gap-3">
            <div className="h-[2px] flex-1 overflow-hidden bg-white/10">
              <motion.div
                animate={{ width: `${progressPct}%` }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="h-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-400"
              />
            </div>
            <span className="font-mono text-[10px] text-slate-400">
              {String(currentIndex + 1).padStart(2, '0')} / {String(DOC_ITEMS.length).padStart(2, '0')}
            </span>
          </div>

          <AnimatePresence mode="wait">
            <motion.article
              key={currentDoc.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            >
              {/* Meta Line */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10px] uppercase tracking-wider">
                  <span className="text-emerald-300">{currentDoc.badge}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">{currentDoc.group}</span>
                </div>
                <div className="flex items-center gap-4 font-mono text-[11px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {currentDoc.readTime}
                  </span>
                  <span className="inline-flex items-center gap-1 text-cyan-300">
                    <FileCode2 className="h-3 w-3" />
                    {currentDoc.fileRef}
                  </span>
                </div>
              </div>

              <h2 className="mt-6 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                {currentDoc.title}
              </h2>
              <p className="mt-3 max-w-3xl text-base leading-relaxed text-slate-300">
                {currentDoc.summary}
              </p>

              {/* Metrics Strip */}
              {currentDoc.metrics && (
                <div className="mt-8 grid grid-cols-2 gap-6 border-y border-white/10 py-6 sm:grid-cols-4">
                  {currentDoc.metrics.map((m) => (
                    <div key={m.label}>
                      <div
                        className={`font-mono text-2xl font-bold ${
                          m.tone === 'cyan'
                            ? 'text-cyan-300'
                            : m.tone === 'blue'
                              ? 'text-blue-300'
                              : 'text-emerald-300'
                        }`}
                      >
                        {m.value}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">{m.label}</div>
                    </div>
                  ))}
                </div>
              )}

              {/* Animated Visual Flow Diagram with Travelling Pulses */}
              {currentDoc.diagramSteps && (
                <div className="mt-8 border-y border-white/10 py-6">
                  <div className="mb-5 font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-500">
                    Live Flow Preview
                  </div>
                  <div className="flex flex-col gap-3 md:flex-row md:items-center">
                    {currentDoc.diagramSteps.map((step, i) => (
                      <React.Fragment key={step.label}>
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.08 }}
                          className="flex-1 border-t-2 border-emerald-400/50 bg-white/[0.025] px-3 py-3 text-center"
                        >
                          <div className="font-mono text-[9px] font-semibold text-emerald-300">
                            {step.status}
                          </div>
                          <div className="mt-1 text-xs font-bold text-white">{step.label}</div>
                          <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                            {step.sub}
                          </div>
                        </motion.div>
                        {i < currentDoc.diagramSteps!.length - 1 && (
                          <motion.div
                            animate={{ opacity: [0.35, 1, 0.35], x: [0, 3, 0] }}
                            transition={{
                              duration: 1.6,
                              repeat: Infinity,
                              delay: i * 0.25,
                            }}
                            className="mx-auto shrink-0"
                          >
                            <ArrowRight className="h-4 w-4 rotate-90 text-emerald-300 md:rotate-0" />
                          </motion.div>
                        )}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              )}

              {/* Key Highlights */}
              <div className="mt-8">
                <h3 className="font-mono text-[11px] font-semibold uppercase tracking-widest text-slate-400">
                  Key Guarantees
                </h3>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {currentDoc.keyPoints.map((kp) => (
                    <li
                      key={kp}
                      className="flex items-start gap-2.5 border-b border-white/10 pb-3 text-sm text-slate-300"
                    >
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      <span>{kp}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Clean Table */}
              {currentDoc.tableHeaders && currentDoc.tableRows && (
                <div className="mt-8 overflow-x-auto rounded-2xl border border-white/10">
                  <table className="w-full min-w-[480px] text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/15 bg-white/[0.04]">
                        {currentDoc.tableHeaders.map((h) => (
                          <th key={h} className="px-5 py-3.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {currentDoc.tableRows.map((row, idx) => (
                        <tr
                          key={idx}
                          className="border-b border-white/10 transition last:border-b-0 hover:bg-white/[0.03]"
                        >
                          {row.map((cell, ci) => (
                            <td
                              key={ci}
                              className={`px-5 py-3.5 leading-relaxed ${
                                ci === 0
                                  ? 'whitespace-nowrap font-mono font-semibold text-emerald-300'
                                  : 'text-slate-300'
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Code Snippet */}
              {currentDoc.code && (
                <div className="mt-8 overflow-hidden rounded-xl border border-white/10 bg-black/45">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                    <span className="font-mono text-[11px] text-slate-300">
                      {currentDoc.codeTitle || 'Snippet'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 font-mono text-[10px] text-emerald-300 transition hover:text-emerald-200"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3 w-3" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-emerald-100">
                    {currentDoc.code}
                  </pre>
                </div>
              )}

              {/* Prev / Next Navigation */}
              <div className="mt-10 flex flex-col justify-between gap-4 border-t border-white/10 pt-6 sm:flex-row">
                {prevDoc ? (
                  <button
                    type="button"
                    onClick={() => handleSelect(prevDoc.id)}
                    className="group flex items-center gap-2 text-left text-xs transition hover:text-emerald-300"
                  >
                    <ChevronLeft className="h-4 w-4 text-emerald-300" />
                    <div>
                      <div className="font-mono text-[9px] uppercase text-slate-500">Previous</div>
                      <div className="font-semibold text-white group-hover:text-emerald-200">
                        {prevDoc.title}
                      </div>
                    </div>
                  </button>
                ) : (
                  <div />
                )}

                {nextDoc && (
                  <button
                    type="button"
                    onClick={() => handleSelect(nextDoc.id)}
                    className="group flex items-center justify-end gap-2 text-right text-xs transition hover:text-emerald-300"
                  >
                    <div>
                      <div className="font-mono text-[9px] uppercase text-slate-500">Next</div>
                      <div className="font-semibold text-white group-hover:text-emerald-200">
                        {nextDoc.title}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-emerald-300" />
                  </button>
                )}
              </div>
            </motion.article>
          </AnimatePresence>
        </main>
      </div>
    </div>
  );
};
