import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useScroll, useSpring } from 'motion/react';
import {
  Activity,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Cpu,
  Database,
  FileLock2,
  Flame,
  Layers,
  Menu,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  Workflow,
  X
} from 'lucide-react';
import { GitHubStarButton } from './GitHubStarButton';

interface MegaItem {
  to: string;
  title: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}

const MEGA_MENUS: Record<
  'architecture' | 'docs',
  {
    items: MegaItem[];
    ctaTitle: string;
    ctaSub: string;
    ctaLabel: string;
    ctaTo: string;
  }
> = {
  architecture: {
    items: [
      {
        to: '/architecture',
        title: 'System Architecture',
        sub: '3-layer zero-trust topology & boundaries',
        icon: Layers,
        color: 'text-emerald-300'
      },
      {
        to: '/docs?doc=reference-monitor',
        title: 'Reference Monitor',
        sub: 'Out-of-context Rust policy firewall',
        icon: ShieldCheck,
        color: 'text-cyan-300'
      },
      {
        to: '/docs?doc=chaos-injection',
        title: 'Chaos Engine',
        sub: '502_HTML, silent drops & partial writes',
        icon: Flame,
        color: 'text-amber-300'
      },
      {
        to: '/docs?doc=crypto-ledger',
        title: 'Cryptographic Ledger',
        sub: 'Tamper-evident SHA-256 hash chain',
        icon: FileLock2,
        color: 'text-sky-300'
      },
      {
        to: '/docs?doc=future-agi-tracing',
        title: 'OTel Tracing',
        sub: '@traceai/fi-core 5-span waterfall',
        icon: Activity,
        color: 'text-violet-300'
      },
      {
        to: '/docs?doc=rust-core',
        title: 'Rust Core Engine',
        sub: 'Fast offline binary, zero Docker',
        icon: Cpu,
        color: 'text-emerald-300'
      }
    ],
    ctaTitle: 'Zero-Trust Proof Layer',
    ctaSub: 'Enforce rules in Rust, re-read real state, and export signed SHA-256 audit receipts.',
    ctaLabel: 'Explore architecture',
    ctaTo: '/architecture'
  },
  docs: {
    items: [
      {
        to: '/docs',
        title: 'Visual Docs Portal',
        sub: 'Full searchable engineering handbook',
        icon: BookOpen,
        color: 'text-emerald-300'
      },
      {
        to: '/docs?doc=db-connectors',
        title: 'Universal DB Connectors',
        sub: 'SQLite, REST, Postgres, MySQL & Redis',
        icon: Database,
        color: 'text-sky-300'
      },
      {
        to: '/docs?doc=custom-workflows',
        title: 'Custom Workflows',
        sub: 'Domain-agnostic rules & live history',
        icon: Workflow,
        color: 'text-cyan-300'
      },
      {
        to: '/docs?doc=headless-proxy',
        title: 'Headless Proxy & SDK',
        sub: 'POST /api/v1/verify-action & TS client',
        icon: Layers,
        color: 'text-indigo-300'
      },
      {
        to: '/docs?doc=evals-benchmarks',
        title: 'Evals & Benchmarks',
        sub: '20-case suite, Wilson CI & SLA gates',
        icon: Activity,
        color: 'text-amber-300'
      },
      {
        to: '/faq',
        title: 'FAQ & Q&A',
        sub: 'Answers on security, scope & setup',
        icon: ShieldCheck,
        color: 'text-emerald-300'
      }
    ],
    ctaTitle: 'Build With Real Proof',
    ctaSub: 'Read live docs, copy exact CLI commands, and run verified benchmarks offline in seconds.',
    ctaLabel: 'Open visual docs',
    ctaTo: '/docs'
  }
};

const NAV_LINKS: Array<{
  to: string;
  label: string;
  megaKey?: 'architecture' | 'docs';
}> = [
  { to: '/', label: 'Overview' },
  { to: '/architecture', label: 'Architecture', megaKey: 'architecture' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faq', label: 'FAQ' },
  { to: '/docs', label: 'Docs', megaKey: 'docs' }
];

export const GlassNavbar: React.FC = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [hoveredMenu, setHoveredMenu] = useState<'architecture' | 'docs' | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return window.localStorage.getItem('invariagate-web-theme') === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    window.localStorage.setItem('invariagate-web-theme', theme);
  }, [theme]);

  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next: 'dark' | 'light' = theme === 'dark' ? 'light' : 'dark';
    const x = e.clientX;
    const y = e.clientY;
    const endRadius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y)
    );

    const apply = () => {
      document.documentElement.classList.toggle('light', next === 'light');
      setTheme(next);
    };

    const docAny = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };

    if (!docAny.startViewTransition) {
      apply();
      return;
    }

    const transition = docAny.startViewTransition(apply);
    transition.ready.then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`
          ]
        },
        {
          duration: 520,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          pseudoElement: '::view-transition-new(root)'
        }
      );
    });
  };
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 280, damping: 34, restDelta: 0.001 });

  const activeMega = hoveredMenu ? MEGA_MENUS[hoveredMenu] : null;

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4 sm:px-6 lg:px-8">
      <div
        onMouseLeave={() => setHoveredMenu(null)}
        className="glass-nav relative mx-auto max-w-7xl overflow-hidden rounded-2xl transition-shadow duration-200"
      >
        {/* Scroll-linked top progress hairline */}
        <motion.div
          style={{ scaleX, transformOrigin: '0% 50%' }}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 h-[1.5px] bg-gradient-to-r from-emerald-400 via-cyan-400 to-blue-500"
        />
        <div className="flex h-16 items-center justify-between px-4 sm:px-5">
          {/* Brand */}
          <Link
            to="/"
            onClick={() => {
              setOpen(false);
              setHoveredMenu(null);
            }}
            className="group flex items-center gap-3 focus:outline-none"
          >
            <img src="/logo.svg" alt="InvariaGate" className="h-9 w-9 shrink-0 rounded-xl object-contain" />
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-[15px] font-bold tracking-tight text-white">InvariaGate</span>
                <span className="hidden rounded-full border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-emerald-300 sm:inline-block">
                  v0.1
                </span>
              </div>
              <p className="hidden font-mono text-[10px] text-slate-400 sm:block">
                Zero-Trust Agent Assurance
              </p>
            </div>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary Navigation">
            {NAV_LINKS.map((link) => {
              const active =
                link.to === '/' ? pathname === '/' : pathname.startsWith(link.to);
              const isExpanded = link.megaKey && hoveredMenu === link.megaKey;
              return (
                <Link
                  key={link.to}
                  to={link.to}
                  onMouseEnter={() => setHoveredMenu(link.megaKey ?? null)}
                  onClick={() => setHoveredMenu(null)}
                  className="group relative flex items-center gap-1 rounded-xl px-4 py-2 text-sm font-semibold transition-colors"
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 -z-10 rounded-xl border border-white/15 bg-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]"
                    />
                  )}
                  <span
                    className={`transition-opacity duration-150 ${
                      active || isExpanded
                        ? 'nav-text-accent'
                        : 'nav-link-idle nav-text-hover-accent'
                    }`}
                  >
                    {link.label}
                  </span>
                  {link.megaKey && (
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-all duration-200 ${
                        isExpanded
                          ? 'rotate-180 text-amber-500'
                          : active
                            ? 'text-amber-500'
                            : 'text-slate-500 group-hover:text-amber-500'
                      }`}
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="hidden items-center gap-2 md:flex">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="glass-chip flex h-8 w-8 items-center justify-center rounded-xl text-slate-200 transition hover:border-emerald-400/40 hover:text-emerald-300"
            >
              <motion.span
                key={theme}
                initial={{ rotate: -90, scale: 0.6, opacity: 0 }}
                animate={{ rotate: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                className="flex items-center justify-center"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-indigo-500" />
                )}
              </motion.span>
            </button>
            <GitHubStarButton variant="nav" />
            <Link
              to="/pricing"
              onClick={() => setHoveredMenu(null)}
              className="glass-chip flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-emerald-300 transition hover:border-emerald-400/40 hover:bg-emerald-500/10"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Early Access
            </Link>
            <Link
              to="/docs"
              onClick={() => setHoveredMenu(null)}
              className="btn-primary-glass flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold tracking-tight"
            >
              Visual Docs
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Mobile Menu Button */}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="glass-chip flex h-10 w-10 items-center justify-center rounded-xl text-slate-200 md:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Auto-Expanding Hover Mega Menu (Desktop) */}
        <AnimatePresence initial={false}>
          {activeMega && (
            <motion.div
              key={hoveredMenu}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="hidden overflow-hidden border-t border-white/10 md:block"
            >
              <div className="grid gap-5 p-5 lg:grid-cols-12">
                <div className="grid grid-cols-2 gap-2 lg:col-span-8">
                  {activeMega.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.title}
                        to={item.to}
                        onClick={() => setHoveredMenu(null)}
                        className="group flex items-start gap-3 rounded-2xl border border-transparent p-3 transition hover:border-white/10 hover:bg-white/[0.05]"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] transition group-hover:border-emerald-400/35">
                          <Icon className={`h-4 w-4 ${item.color}`} />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white group-hover:text-emerald-200">
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[11px] leading-snug text-slate-400">
                            {item.sub}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {/* Right Featured Gradient Card */}
                <Link
                  to={activeMega.ctaTo}
                  onClick={() => setHoveredMenu(null)}
                  className="mega-cta-card group flex flex-col justify-between rounded-[22px] border border-emerald-300/35 bg-gradient-to-br from-emerald-500/85 via-teal-500/80 to-cyan-500/80 p-5 text-slate-950 transition hover:brightness-105 lg:col-span-4"
                >
                  <div>
                    <div className="text-base font-bold tracking-tight text-slate-950">
                      {activeMega.ctaTitle}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-900/90">
                      {activeMega.ctaSub}
                    </p>
                  </div>
                  <div className="mt-5 inline-flex items-center gap-1 text-xs font-bold text-slate-950">
                    {activeMega.ctaLabel}
                    <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                  </div>
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Dropdown */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.98 }}
            transition={{ duration: 0.2 }}
            className="glass-nav mx-auto mt-2.5 max-w-7xl rounded-2xl p-3 md:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => {
                const active =
                  link.to === '/' ? pathname === '/' : pathname.startsWith(link.to);
                return (
                  <Link
                    key={link.to}
                    to={link.to}
                    onClick={() => setOpen(false)}
                    className={`rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                      active
                        ? 'border border-white/15 bg-white/10 text-white'
                        : 'text-slate-300 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
              <div className="mt-2 space-y-2 border-t border-white/10 pt-3">
                <GitHubStarButton variant="nav" className="w-full justify-center" />
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/pricing"
                    onClick={() => setOpen(false)}
                    className="glass-chip flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold text-emerald-300"
                  >
                    Early Access
                  </Link>
                  <Link
                    to="/docs"
                    onClick={() => setOpen(false)}
                    className="btn-primary-glass flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold"
                  >
                    Visual Docs
                  </Link>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};
