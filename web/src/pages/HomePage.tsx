import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  FileLock2,
  Zap,
  Fingerprint,
  Database,
  Cpu,
  TerminalSquare,
  Webhook,
  Activity,
  ShieldAlert,
  MessageSquare,
  Mail,
  Hash,
  Headphones,
  HardDrive,
  Lock,
  Sparkles,
  CheckCircle2,
  Cloud,
  KeyRound,
  Workflow,
  Wrench,
} from 'lucide-react';
import { HeroFiberCanvas } from '../components/HeroFiberCanvas';
import {
  BENCHMARK_METRICS,
  BUSINESS_USE_CASES,
  CAPABILITIES,
  TRUST_STACK,
  VERIFICATION_STAGES,
} from '../data/content';

const ICON_MAP: Record<string, React.FC<{ className?: string }>> = {
  ShieldCheck,
  FileLock2,
  Zap,
  Fingerprint,
  Database,
  Cpu,
  TerminalSquare,
  Webhook,
  Activity,
};

/**
 * Open, editorial, high-contrast Landing Overview.
 * Reserves frosted glass strictly for navigation, footer, and interactive surfaces —
 * letting typography, hairline rules, kinetic SVG signal flow, and negative space breathe.
 */
export const HomePage: React.FC = () => {
  const [activeStage, setActiveStage] = useState(0);
  const [hoveredUseCase, setHoveredUseCase] = useState<string | null>(BUSINESS_USE_CASES[0].id);

  return (
    <div className="relative z-10">
      {/* 1. HERO — Full-bleed luminous optical fiber canvas + bold two-tone left headline */}
      <section className="relative overflow-x-clip">
        {/* Full-bleed edge-to-edge live animated fiber & binary edge stream */}
        <HeroFiberCanvas />

        <div className="relative z-10 mx-auto max-w-7xl px-4 pb-16 pt-28 sm:px-6 sm:pt-36 lg:px-8 lg:pt-40">
          <div className="max-w-xl text-left">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
            >
              {/* Breadcrumb / Eyebrow */}
              <div className="mb-5 font-mono text-[11px] uppercase tracking-[0.2em] text-slate-400">
                Platform <span className="mx-1.5 text-slate-600">&gt;</span> InvariaGate
              </div>

              {/* Minimal live status line */}
              <div className="mb-6 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-300">
                <span className="inline-flex items-center gap-2 text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
                  Early Access Open
                </span>
                <span className="text-slate-600">/</span>
                <span>Any Business</span>
                <span className="text-slate-600">/</span>
                <span>Real-Time History</span>
              </div>

              {/* Iconic bold two-tone wordmark headline */}
              <h1 className="text-5xl font-extrabold leading-[0.98] tracking-[-0.04em] sm:text-6xl lg:text-[4.85rem]">
                <span className="text-white">Invaria</span>
                <span className="text-gradient-accent">Gate</span>
              </h1>

              {/* Punchy two-line value prop with blinking cursor */}
              <div className="mt-6 text-2xl font-bold leading-snug tracking-tight sm:text-3xl">
                <div className="text-slate-400">Stop guessing what agents did.</div>
                <div className="text-white">
                  Start verifying every task
                  <span className="ml-1 inline-block h-[3px] w-4 animate-pulse rounded-full bg-emerald-400 align-baseline shadow-[0_0_10px_#34d399]" />
                </div>
              </div>

              <p className="mt-5 max-w-md text-sm leading-relaxed text-slate-400 sm:text-base">
                A multipurpose verification layer for startups and enterprises. Run any query,
                protect any workflow, and keep real execution history—never fixed templates.
              </p>

              {/* Two crisp pill CTAs */}
              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <Link
                  to="/pricing"
                  className="btn-primary-glass inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold"
                >
                  Request Early Access
                </Link>
                <Link
                  to="/docs"
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-[#090d14]/80 px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider text-slate-200 backdrop-blur-md transition hover:border-emerald-400/45 hover:text-white"
                >
                  Explore Visual Docs
                  <ArrowUpRight className="h-3.5 w-3.5 text-emerald-300" />
                </Link>
              </div>
              {/* Second row: direct jump into the main frontend workspace login */}
              <div className="mt-3.5 flex items-center">
                <a
                  href={import.meta.env.VITE_APP_URL || 'http://localhost:1420'}
                  className="inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-6 py-2.5 text-xs font-semibold text-emerald-200 backdrop-blur-md transition hover:border-emerald-400/65 hover:bg-emerald-500/20 hover:text-white"
                >
                  Enter Workspace · Login
                  <ArrowRight className="h-3.5 w-3.5 text-emerald-300" />
                </a>
              </div>
            </motion.div>
          </div>

          {/* Sleek low-profile hairline bottom strip with glowing top rim */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.18 }}
            className="relative mt-20 overflow-hidden rounded-2xl border border-white/10 bg-[#070a10]/75 backdrop-blur-xl"
          >
            {/* Luminous top-edge rim accent */}
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px]"
              style={{
                background:
                  'linear-gradient(90deg, #10b981 0%, #22d3ee 48%, #3b82f6 85%, transparent 100%)',
              }}
            />
            <div className="grid grid-cols-2 divide-y divide-white/10 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
              {[
                { label: 'Scope', value: 'Any Task' },
                { label: 'Rule Check', value: '< 1 ms' },
                { label: 'Silent Failures', value: '0.0%*' },
                { label: 'Audit History', value: 'Live Only' },
                { label: 'Access', value: 'Free Beta' },
              ].map((stat) => (
                <div key={stat.label} className="px-5 py-5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">
                    {stat.label}
                  </div>
                  <div className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl">
                    {stat.value}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Hairline Horizontal Ticker — Open, no box */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="overflow-hidden border-b border-white/10 py-4">
          <div className="flex w-max animate-marquee items-center gap-10 whitespace-nowrap">
            {[...TRUST_STACK, ...TRUST_STACK].map((item, idx) => (
              <span
                key={`${item}-${idx}`}
                className="inline-flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.14em] text-slate-400"
              >
                <span className="h-1 w-1 rounded-full bg-emerald-400/70" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 2. EDITORIAL LEDGER: One Platform, Every Business Use Case (NO Card Grid!) */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-emerald-300">
              Multipurpose By Design
            </span>
            <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
              Adapts to how every company works.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              Different businesses run completely different workflows—some handle customer
              tickets, others protect billing or run multiple concurrent jobs at once. Every
              request runs dynamically and writes real, live history.
            </p>
          </div>

          <div className="lg:col-span-8">
            <div className="border-t border-white/12">
              {BUSINESS_USE_CASES.map((uc, idx) => {
                const expanded = hoveredUseCase === uc.id;
                return (
                  <button
                    key={uc.id}
                    type="button"
                    onMouseEnter={() => setHoveredUseCase(uc.id)}
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
                      e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
                    }}
                    onClick={() => setHoveredUseCase(expanded ? null : uc.id)}
                    className="spotlight-row group block w-full border-b border-white/10 py-5 text-left transition-colors hover:border-emerald-400/35"
                  >
                    <div className="grid items-baseline gap-2 sm:grid-cols-12 sm:gap-4">
                      <span className="font-mono text-xs text-slate-500 transition group-hover:text-emerald-300 sm:col-span-1">
                        0{idx + 1}
                      </span>
                      <span
                        className={`text-lg font-bold tracking-tight transition sm:col-span-5 ${
                          expanded ? 'text-white' : 'text-slate-300 group-hover:text-white'
                        }`}
                      >
                        {uc.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 sm:col-span-4">
                        {uc.audience}
                      </span>
                      <span className="hidden text-right sm:col-span-2 sm:block">
                        <ArrowUpRight
                          className={`ml-auto h-4 w-4 transition ${
                            expanded
                              ? 'translate-x-0.5 -translate-y-0.5 text-emerald-300'
                              : 'text-slate-600 group-hover:text-slate-300'
                          }`}
                        />
                      </span>
                    </div>
                    <motion.div
                      initial={false}
                      animate={{
                        height: expanded ? 'auto' : 0,
                        opacity: expanded ? 1 : 0,
                      }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="mt-3 grid gap-3 sm:grid-cols-12">
                        <div className="sm:col-start-2 sm:col-span-11">
                          <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                            {uc.description}
                          </p>
                          <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[11px] text-emerald-300/90">
                            {uc.examples.map((ex) => (
                              <span key={ex}>— {ex}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* 3. OPEN SPLIT CONTRAST: Unverified vs. Verified (Single Vertical Hairline) */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl">
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-cyan-300">
            The Reliability Gap
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Stop trusting AI agents to confirm their own work.
          </h2>
        </div>

        <div className="grid gap-12 border-t border-white/10 pt-10 md:grid-cols-2 md:gap-0">
          {/* Left: Without */}
          <div className="md:pr-12">
            <div className="font-mono text-xs uppercase tracking-widest text-rose-300">
              Without InvariaGate
            </div>
            <h3 className="mt-3 text-2xl font-bold text-white">Silent failure slips through.</h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              When an upstream system returns an error or quietly drops a write, an unverified
              agent assumes it worked, reports “Done,” and closes the task while nothing changed.
            </p>
            <ol className="mt-6 space-y-3 border-l border-rose-400/25 pl-4 font-mono text-xs text-slate-300">
              <li>01 · Automated workflow submits action</li>
              <li className="text-rose-300">02 · Upstream drops or fails silently</li>
              <li className="text-amber-200">03 · Agent claims completion anyway</li>
              <li className="text-rose-400">04 · Customer data stays unchanged</li>
            </ol>
          </div>

          {/* Right: With */}
          <div className="md:border-l md:border-white/10 md:pl-12">
            <div className="font-mono text-xs uppercase tracking-widest text-emerald-300">
              With InvariaGate
            </div>
            <h3 className="mt-3 text-2xl font-bold text-white">Every outcome is proven real.</h3>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Rules are checked before execution, the real saved state is read back afterward, and
              any mismatch halts completion and records a tamper-evident receipt.
            </p>
            <ol className="mt-6 space-y-3 border-l border-emerald-400/35 pl-4 font-mono text-xs text-slate-300">
              <li>01 · Checked against your live company rules</li>
              <li className="text-cyan-300">02 · Real saved state read back independently</li>
              <li className="text-emerald-300">03 · Mismatch caught &amp; sent to human review</li>
              <li className="text-emerald-200">04 · Live audit history sealed cleanly</li>
            </ol>
          </div>
        </div>
      </section>

      {/* 4. OPEN 5-STEP TIMELINE RAIL (No Boxed Steps!) */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
              How Every Query Runs
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Five steps from request to verified history.
            </h2>
          </div>
          <Link
            to="/architecture"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-300 transition hover:text-emerald-200"
          >
            Deep dive architecture
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Continuous horizontal rail */}
        <div className="mt-10 grid grid-cols-2 gap-y-6 border-t border-white/12 sm:grid-cols-5">
          {VERIFICATION_STAGES.map((stage, idx) => {
            const isActive = idx === activeStage;
            return (
              <button
                key={stage.step}
                type="button"
                onClick={() => setActiveStage(idx)}
                className="relative pt-5 pr-4 text-left focus:outline-none"
              >
                {isActive && (
                  <motion.span
                    layoutId="timeline-active-bar"
                    transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                    className="absolute inset-x-0 -top-[1.5px] h-[2.5px] bg-gradient-to-r from-emerald-400 to-cyan-400"
                  />
                )}
                <div
                  className={`font-mono text-[11px] transition ${
                    isActive ? 'text-emerald-300' : 'text-slate-500'
                  }`}
                >
                  {stage.step} · {stage.latency}
                </div>
                <div
                  className={`mt-1.5 text-sm font-bold transition ${
                    isActive ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {stage.title}
                </div>
              </button>
            );
          })}
        </div>

        <motion.div
          key={activeStage}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="mt-8 grid items-center gap-6 border-b border-white/10 pb-10 sm:grid-cols-12"
        >
          <div className="sm:col-span-9">
            <p className="max-w-3xl text-lg leading-relaxed text-slate-200">
              {VERIFICATION_STAGES[activeStage].desc}
            </p>
          </div>
          <div className="sm:col-span-3 sm:text-right">
            <span className="font-mono text-xs text-slate-400">
              {VERIFICATION_STAGES[activeStage].actor}
            </span>
          </div>
        </motion.div>
      </section>

      {/* 5. OPEN CAPABILITIES INDEX (Clean Top-Rule Matrix — ZERO Cards!) */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mb-14 max-w-2xl">
          <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-blue-300">
            Built Into The Platform
          </span>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Everything businesses need, without bloat.
          </h2>
        </div>

        <div className="grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((item, idx) => {
            const Icon = ICON_MAP[item.icon] || ShieldCheck;
            return (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ delay: (idx % 3) * 0.05, duration: 0.4 }}
                className="group border-t border-white/12 pt-6 transition-colors hover:border-emerald-400/45"
              >
                <div className="flex items-center justify-between">
                  <Icon className="h-5 w-5 text-emerald-300/90 transition group-hover:text-emerald-200" />
                  <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    {item.category}
                  </span>
                </div>
                <h3 className="mt-4 text-lg font-bold text-white">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{item.description}</p>
              </motion.div>
            );
          })}
        </div>
      </section>

      {/* 6. OPEN STRESS-TEST PROOF (Clean Typographic Metrics + Slim Bars) */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-12 border-t border-white/12 pt-14 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-emerald-300">
              Verified Stress Test
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white">
              Measured against real failure modes.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              One 20-case stress test exercised API drops, policy breaches, duplicates, and prompt
              attacks. In production, you run your own live queries, rules, and workflows.
            </p>
            <div className="mt-8 flex items-baseline gap-10">
              <div>
                <div className="font-mono text-4xl font-extrabold tracking-tight text-white">
                  100%
                </div>
                <div className="mt-1 text-xs text-slate-400">Escalation accuracy</div>
              </div>
              <div>
                <div className="font-mono text-4xl font-extrabold tracking-tight text-emerald-300">
                  &lt; 1ms
                </div>
                <div className="mt-1 text-xs text-slate-400">Rule evaluation</div>
              </div>
            </div>
          </div>

          <div className="space-y-6 lg:col-span-7">
            {BENCHMARK_METRICS.map((m) => (
              <div key={m.label}>
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">{m.label}</span>
                  <span className="font-mono text-slate-400">
                    Unverified <span className="text-rose-300">{m.baseline}%</span>
                    <span className="mx-2 text-slate-600">/</span>
                    InvariaGate <span className="font-bold text-emerald-300">{m.invaria}%</span>
                  </span>
                </div>
                <div className="space-y-1.5">
                  <div className="h-[3px] w-full bg-white/[0.07]">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${m.baseline}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7 }}
                      className="h-full bg-rose-400/70"
                    />
                  </div>
                  <div className="h-[3px] w-full bg-white/[0.07]">
                    <motion.div
                      initial={{ width: 0 }}
                      whileInView={{ width: `${Math.max(m.invaria, 2)}%` }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.85, delay: 0.08 }}
                      className="h-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6.5 UNIQUE SHOWCASE: Rust-First Control Plane, Security Gateway & Omnichannel Dispatch */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="border-t border-white/12 pt-14">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                <Sparkles className="h-3 w-3" />
                Rust First // LLM Second
              </div>
              <h2 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                Deterministic Rust owns truth.
                <span className="ig-accent-headline block bg-gradient-to-r from-emerald-300 via-cyan-300 to-violet-300 bg-clip-text text-transparent">
                  The AI only proposes &amp; polishes language.
                </span>
              </h2>
            </div>
            <Link
              to="/docs"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 font-mono text-xs font-semibold text-slate-200 transition hover:border-emerald-400/50 hover:text-emerald-300"
            >
              Inspect All 22 Tools
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* 3 Vibrant Feature Cards with Hover Lift & Glow */}
          <div className="grid gap-5 lg:grid-cols-3">
            <motion.div
              whileHover={{ y: -4 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="ig-card-rose group relative overflow-hidden rounded-2xl border border-rose-400/25 bg-gradient-to-b from-rose-500/[0.08] via-slate-950/70 to-slate-950/90 p-6 backdrop-blur-md"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/15 text-rose-300 shadow-[0_0_24px_rgba(244,63,94,0.2)]">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-rose-400/30 bg-rose-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                  15/15 PROBES
                </span>
              </div>
              <h3 className="text-lg font-bold text-white">Security Gateway &amp; Kill Switch</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Fail-closed global, tenant, and tool freeze wired directly into the monitor loop.
                Blocks prompt injection, destructive SQL, SSRF, and secret leaks before execution.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="rounded-md bg-rose-500/10 px-2 py-0.5 text-rose-200">guard_gateway.rs</span>
                <span className="rounded-md bg-amber-500/10 px-2 py-0.5 text-amber-200">Ed25519 + HMAC</span>
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-slate-300">120s Permit</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={{ y: -4 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="ig-card-emerald group relative overflow-hidden rounded-2xl border border-emerald-400/30 bg-gradient-to-b from-emerald-500/[0.09] via-slate-950/70 to-slate-950/90 p-6 backdrop-blur-md"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.22)]">
                  <Lock className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  0.065 ms VERIFY
                </span>
              </div>
              <h3 className="text-lg font-bold text-white">Pure Rust Core &amp; 22 Typed Tools</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                23 native Rust modules enforce SHA-256 identity checksums, tenant isolation,
                rate limits, and ground-truth SQLite read-back with zero Docker and zero GC pauses.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="rounded-md bg-emerald-500/10 px-2 py-0.5 text-emerald-200">69/69 Unit</span>
                <span className="rounded-md bg-cyan-500/10 px-2 py-0.5 text-cyan-200">11/11 E2E</span>
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-slate-300">27/27 Vitest</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={{ y: -4 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="ig-card-violet group relative overflow-hidden rounded-2xl border border-violet-400/25 bg-gradient-to-b from-violet-500/[0.09] via-slate-950/70 to-slate-950/90 p-6 backdrop-blur-md"
            >
              <div className="mb-4 flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-violet-400/35 bg-violet-500/15 text-violet-300 shadow-[0_0_24px_rgba(139,92,246,0.22)]">
                  <Webhook className="h-5 w-5" />
                </div>
                <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-0.5 font-mono text-[10px] font-bold text-violet-300">
                  6 CHANNELS
                </span>
              </div>
              <h3 className="text-lg font-bold text-white">Omnichannel Reply &amp; Auto-Resume</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Auto-routes verified updates back to the origin channel. Optional LLM polish is
                locked by a Rust receipt-hash guard, plus automatic resume after HITL approval.
              </p>
              <div className="mt-4 flex flex-wrap gap-1.5 font-mono text-[10px]">
                <span className="rounded-md bg-violet-500/10 px-2 py-0.5 text-violet-200">outbound_reply.rs</span>
                <span className="rounded-md bg-sky-500/10 px-2 py-0.5 text-sky-200">Fact Guard</span>
                <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-slate-300">HITL Resume</span>
              </div>
            </motion.div>
          </div>

          {/* 6 Live Outbound Channel Pills */}
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.16em] text-slate-500">
              Native Dispatch:
            </span>
            {[
              { name: 'HMAC Webhook', icon: Webhook, cls: 'border-violet-400/30 bg-violet-500/10 text-violet-200' },
              { name: 'Zendesk', icon: Headphones, cls: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' },
              { name: 'Intercom', icon: MessageSquare, cls: 'border-sky-400/30 bg-sky-500/10 text-sky-200' },
              { name: 'Slack', icon: Hash, cls: 'border-amber-400/30 bg-amber-500/10 text-amber-200' },
              { name: 'Email API', icon: Mail, cls: 'border-cyan-400/30 bg-cyan-500/10 text-cyan-200' },
              { name: 'S3 / R2 / Drive', icon: Cloud, cls: 'border-indigo-400/30 bg-indigo-500/10 text-indigo-200' },
              { name: 'Ed25519 Permits', icon: KeyRound, cls: 'border-rose-400/30 bg-rose-500/10 text-rose-200' },
              { name: 'Workflows UI', icon: Workflow, cls: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200' },
              { name: 'Tools Explorer (22)', icon: Wrench, cls: 'border-amber-400/30 bg-amber-500/10 text-amber-200' },
              { name: 'SQLite In-App', icon: HardDrive, cls: 'border-white/20 bg-white/[0.05] text-slate-200' },
            ].map((ch) => {
              const Icon = ch.icon;
              return (
                <span
                  key={ch.name}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[11px] font-medium ${ch.cls}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {ch.name}
                </span>
              );
            })}
          </div>

          {/* Live Verified Telemetry Strip */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-3.5 font-mono text-[11px]">
            {[
              { label: 'Benchmark', val: '11/11 PASS', color: 'text-emerald-300' },
              { label: 'Rust Tests', val: '69/69 + 11 E2E', color: 'text-cyan-300' },
              { label: 'Security Suite', val: '15/15 PASS', color: 'text-rose-300' },
              { label: 'Faithfulness', val: '1.000 (0% Halluc.)', color: 'text-violet-300' },
              { label: 'Desktop Pages', val: 'OpenGround + MCP', color: 'text-amber-300' },
            ].map((stat) => (
              <div key={stat.label} className="inline-flex items-center gap-2">
                <CheckCircle2 className={`h-3.5 w-3.5 ${stat.color}`} />
                <span className="text-slate-400">{stat.label}:</span>
                <span className={`font-bold ${stat.color}`}>{stat.val}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. MINIMAL EDITORIAL DIRECTORY (Explore Deeper — Hairline Links, Zero Cards) */}
      {/* 6B. MCP MARKETPLACE & HUMAN VS AUTONOMOUS DECISION FLOW */}
      <section className="mx-auto max-w-7xl px-4 pb-6 pt-10 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/12 bg-white/[0.03] p-6 backdrop-blur-xl sm:p-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-300">
                <Zap className="h-3 w-3" />
                MCP Marketplace · @composio/core
              </span>
              <h2 className="mt-3 text-2xl font-extrabold tracking-[-0.02em] text-white sm:text-3xl">
                1,000+ Connected Apps.{' '}
                <span className="text-gradient-accent">Autonomous by Default, Paused on Risk.</span>
              </h2>
              <p className="mt-2 max-w-2xl text-sm text-slate-400">
                Connect Gmail, Outlook, Slack, GitHub, Notion, Calendar, Linear, Zendesk, or local
                MCP <code className="text-cyan-300">stdio</code> servers once. Every autonomous
                Worker discovers tools dynamically and knows exactly when to act vs when to wait
                for a human.
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Link
                to="/docs"
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
              >
                Read MCP Guide
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link
                to="/faq"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-white/30 hover:text-white"
              >
                FAQ &amp; Q&amp;A
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="mt-7 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.06] p-5">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  Without Human Approval (Auto-Run)
                </div>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-200">
                  LOW RISK
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Runs end-to-end with zero friction when Guard Gateway returns <code className="text-emerald-300">ALLOW</code>:
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-200">
                {[
                  'Read & summarize personal or business emails (Gmail / Outlook)',
                  'Discover schemas via MCP tools/list & query read-only records',
                  'Inspect GitHub PRs, Linear issues, Calendar availability & Notion docs',
                  'Draft grounded replies & log SHA-256 receipts automatically',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.06] p-5">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-amber-300">
                  <ShieldAlert className="h-4 w-4" />
                  With Human Approval (HITL Pause)
                </div>
                <span className="rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  HIGH RISK
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-300">
                Worker pauses idle in <code className="text-amber-300">hitl_queue</code> until a human clicks Approve or Reject:
              </p>
              <ul className="mt-3 space-y-2 text-xs text-slate-200">
                {[
                  'Sending external emails, Slack posts, or customer-facing mutations',
                  'Refunds/credits over cap, deletes, or critical database updates',
                  'Unverified senders, prompt-injection text, SSRF, or leaked secrets',
                  'Silent API failures where DB read-back does not match expected state',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Visual Always-On Data Flow Strip: PUSH · PULL · WATCH */}
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {[
              {
                tag: 'PUSH · INSTANT',
                title: 'Signed Webhooks',
                desc: '14 built-in normalizers + custom slugs hit POST /api/v1/ingest/{channel} with HMAC verification and instant SSE enqueue.',
                tone: 'border-cyan-400/25 bg-cyan-500/[0.06] text-cyan-300',
              },
              {
                tag: 'PULL · SCHEDULED',
                title: 'Cron Pollers (scheduler.db)',
                desc: '15s Tokio loop polls Composio Gmail/Outlook or recurring Worker tasks with (channel, thread_id) deduplication.',
                tone: 'border-emerald-400/25 bg-emerald-500/[0.06] text-emerald-300',
              },
              {
                tag: 'WATCH · CONTINUOUS',
                title: 'Live Heartbeat Engine',
                desc: 'Watches SHA-256 ledger integrity, Kill Switch, overdue HITL SLAs, and MCP server errors with real-time SSE alerts.',
                tone: 'border-amber-400/25 bg-amber-500/[0.06] text-amber-300',
              },
            ].map((card) => (
              <div key={card.title} className={`rounded-2xl border p-4 ${card.tone}`}>
                <div className="font-mono text-[10px] font-bold tracking-[0.14em]">{card.tag}</div>
                <div className="mt-1.5 text-sm font-bold text-white">{card.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{card.desc}</p>
              </div>
            ))}
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {[
              'Gmail (Composio)',
              'Outlook (Composio)',
              'Slack',
              'GitHub',
              'Notion',
              'Google Calendar',
              'Linear',
              'Zendesk',
              'MCP stdio: Filesystem',
              'MCP stdio: Memory',
              'MCP stdio: Fetch',
              'MCP stdio: Postgres',
            ].map((label) => (
              <span
                key={label}
                className="rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 font-mono text-[11px] text-slate-300"
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 6C. MULTIPURPOSE USE CASES & WHY INVARIAGATE BEATS A CHATBOT */}
      <section className="mx-auto max-w-7xl px-4 pb-6 pt-10 sm:px-6 lg:px-8">
        <div className="rounded-3xl border border-white/12 bg-white/[0.025] p-6 backdrop-blur-xl sm:p-8">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-widest text-cyan-300">
              <Sparkles className="h-3 w-3" />
              Zero-Trust AI Operations Cockpit
            </div>
            <h2 className="mt-4 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              Built for real business and personal work, not just chat.
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              InvariaGate lets autonomous AI agents execute real tasks end to end while a deterministic Rust Safety Gate blocks mistakes, catches fake success responses, checks the real database after every write, and pauses for human approval only when something is risky.
            </p>
          </div>

          <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              {
                icon: Headphones,
                accent: 'text-emerald-300 border-emerald-400/25 bg-emerald-400/10',
                title: 'Customer Support & Refunds',
                input: 'Tickets, email, Zendesk, Intercom, Slack, Resend',
                action:
                  'Reads order and account state, enforces refund caps, runs the action, reads the DB back to verify it changed, and drafts the reply.',
              },
              {
                icon: Mail,
                accent: 'text-cyan-300 border-cyan-400/25 bg-cyan-400/10',
                title: 'Personal Email & Life Admin',
                input: 'Personal email, Composio Gmail, Calendar polls',
                action:
                  'Summarizes, classifies, checks context, and drafts replies automatically. Pauses only for unknown senders, money, or deletions.',
              },
              {
                icon: TerminalSquare,
                accent: 'text-amber-300 border-amber-400/25 bg-amber-400/10',
                title: 'DevOps & Incident Ops',
                input: 'PagerDuty, GitHub, infrastructure alert webhooks',
                action:
                  'Checks live system health, runs guarded read-only SQL and terminal diagnostics, and escalates destructive commands to HITL.',
              },
              {
                icon: Database,
                accent: 'text-violet-300 border-violet-400/25 bg-violet-400/10',
                title: 'Finance & Multi-Company Ops',
                input: 'Invoices, credits, billing anomalies',
                action:
                  'Enforces per-company credit caps and tenant isolation while recording tamper-evident SHA-256 audit receipts.',
              },
              {
                icon: Activity,
                accent: 'text-rose-300 border-rose-400/25 bg-rose-400/10',
                title: 'AI Team Eval & Debugging',
                input: 'Live agent runs and OpenGround prompts',
                action:
                  'Streams OpenTelemetry spans to Future AGI Cloud (invariagate-hackathon) and scores with Turing Large and trajectory_match.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex flex-col rounded-2xl border border-white/10 bg-black/25 p-4 transition hover:border-white/20"
                >
                  <div className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border ${item.accent}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-white">{item.title}</h3>
                  <div className="mt-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 font-mono text-[10px] leading-snug text-slate-400">
                    {item.input}
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-300">{item.action}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-7 border-t border-white/10 pt-6">
            <div className="mb-4 font-mono text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              Why it beats a normal AI chatbot
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {[
                {
                  title: 'Autonomy by Default',
                  desc: 'Low-risk reads and drafts run with zero nagging. High-risk writes, prompt injections, and failed read-backs pause cleanly in Approval Queue.',
                },
                {
                  title: 'Catches Silent Success',
                  desc: 'If an API returns HTTP 200 or an HTML 502 page without changing the DB, InvariaGate catches the mismatch instead of misleading customers.',
                },
                {
                  title: 'Pluggable Engine',
                  desc: 'Switch live from the top header between InvariaGate Native (Rust, 22 tools, MCP/Composio) and Future AGI Omega (parallel sidecar with approvals).',
                },
                {
                  title: 'OpenGround (17 Components)',
                  desc: 'Native OpenUI Lang answers featuring animated BarChart, DataTable, StepTimeline, MetricGrid, and clickable QuickActions.',
                },
                {
                  title: 'Always Watching',
                  desc: 'PUSH (14 HMAC webhook normalizers), PULL (Cron pollers), and WATCH (Heartbeat ledger, SLA, and MCP monitor) working together.',
                },
              ].map((adv) => (
                <div
                  key={adv.title}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-white">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    <span>{adv.title}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{adv.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-8 pt-12 sm:px-6 lg:px-8">
        <div className="border-t border-white/12 pt-10">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                to: '/architecture',
                num: '01',
                title: 'Architecture Deep Dive',
                desc: 'Custom rules, failure handling & tamper-evident history.',
              },
              {
                to: '/docs',
                num: '02',
                title: 'Visual Docs Portal',
                desc: 'Left full contents with dedicated visual preview per topic.',
              },
              {
                to: '/pricing',
                num: '03',
                title: 'Early Access',
                desc: 'Currently free · limited cohort for selected agents.',
              },
              {
                to: '/faq',
                num: '04',
                title: 'Searchable FAQ',
                desc: 'Instant answers across business, security & setup.',
              },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="group block focus:outline-none"
              >
                <div className="font-mono text-[10px] text-slate-500">{item.num}</div>
                <div className="mt-2 flex items-center justify-between text-base font-bold text-white transition group-hover:text-emerald-300">
                  <span>{item.title}</span>
                  <ArrowRight className="h-4 w-4 text-slate-600 transition group-hover:translate-x-1 group-hover:text-emerald-300" />
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
