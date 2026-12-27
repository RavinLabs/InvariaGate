import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Check, ArrowRight, CheckCircle2 } from 'lucide-react';
import { AnimatedSelect } from '../components/AnimatedSelect';

const AGENT_OPTIONS = [
  {
    value: '1–2 agents',
    label: '1–2 agents (Focused)',
    description: 'Ideal for startups & pilot workflows',
  },
  {
    value: '3–5 agents',
    label: '3–5 agents (Ops Team)',
    description: 'Multiple concurrent operations',
  },
  {
    value: '6+ agents',
    label: '6+ agents (Enterprise Waitlist)',
    description: 'Multi-department & custom SLA',
  },
];

const USE_CASE_OPTIONS = [
  {
    value: 'Multi-Workflow / Custom',
    label: 'Multiple Concurrent Workflows / Custom',
    description: 'Run different tasks & policies in parallel',
  },
  {
    value: 'Support Tickets & Customer Ops',
    label: 'Support Tickets & Customer Ops',
    description: 'Refunds, credits, plan updates & unlocks',
  },
  {
    value: 'Finance, Billing & Payouts',
    label: 'Finance, Billing & Payouts',
    description: 'Spending caps & duplicate protection',
  },
  {
    value: 'Access Control & Security',
    label: 'Access Control & Security',
    description: 'Role guards, MFA & command checks',
  },
  {
    value: 'E-Commerce, CRM & Data Ops',
    label: 'E-Commerce, CRM & Data Ops',
    description: 'Order, inventory & database verification',
  },
];

const TIERS = [
  {
    name: 'Open Source Core',
    price: '$0',
    subtitle: 'Free forever · MIT License',
    status: 'Available Now',
    highlight: false,
    cta: 'Use Open Source',
    note: 'Offline-first · Zero Docker',
  },
  {
    name: 'Early Access Cohort',
    price: 'Free',
    subtitle: 'Currently $0 · Limited entries',
    status: 'Selected Agents Only',
    highlight: true,
    cta: 'Apply Below',
    note: 'Few selected slots open',
  },
  {
    name: 'Enterprise Assurance',
    price: 'Soon',
    subtitle: 'Custom deployment & SLA',
    status: 'Waitlist',
    highlight: false,
    cta: 'Join Waitlist',
    note: 'Pricing announced post-beta',
  },
];

const COMPARISON_ROWS = [
  { feature: 'Desktop Console (Win / macOS / Linux)', oss: true, beta: true, ent: true },
  { feature: 'Customizable Business Rules & Limits', oss: true, beta: true, ent: true },
  { feature: 'Real Tamper-Evident Audit History', oss: true, beta: true, ent: true },
  { feature: 'Pre-Launch Fault Simulation (5 modes)', oss: true, beta: true, ent: true },
  { feature: 'Headless API & Lightweight SDK', oss: true, beta: true, ent: true },
  { feature: 'Priority Onboarding for Registered Agents', oss: false, beta: true, ent: true },
  { feature: 'Live Staging REST & DB Connector Review', oss: false, beta: true, ent: true },
  { feature: 'Direct Engineering Channel', oss: false, beta: true, ent: true },
  { feature: 'Native SaaS OAuth Guards & Multi-Cluster HA', oss: false, beta: false, ent: true },
  { feature: 'SSO, RBAC & Dedicated SLA', oss: false, beta: false, ent: true },
];

const handleSpotlightMove = (e: React.MouseEvent<HTMLElement>) => {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
};

export const PricingPage: React.FC = () => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [company, setCompany] = useState('');
  const [agents, setAgents] = useState('1–2 agents');
  const [useCase, setUseCase] = useState('Multi-Workflow / Custom');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitted(true);
  };

  return (
    <div className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-28 sm:px-6 sm:pt-36 lg:px-8">
      {/* Open Editorial Header */}
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
        <div className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-300">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
          Free Currently · Early Access · Coming Soon
        </div>
        <h1 className="mt-4 max-w-3xl text-4xl font-extrabold tracking-[-0.03em] text-white sm:text-5xl">
          Start free today.{' '}
          <span className="text-gradient-accent">Limited early access</span> for live agents.
        </h1>
        <p className="mt-4 max-w-2xl text-base text-slate-400">
          InvariaGate is currently free while we onboard a small, curated cohort. Commercial and
          enterprise plans are coming soon—only a few selected agent registrations are accepted
          per wave.
        </p>
      </motion.div>

      {/* Open 3-Column Tier Ledger (Zero Heavy Card Boxes) */}
      <section className="mt-14 grid gap-0 border-t border-white/12 md:grid-cols-3">
        {TIERS.map((tier, idx) => (
          <div
            key={tier.name}
            className={`relative flex flex-col justify-between py-9 md:px-8 ${
              idx !== 0 ? 'border-t border-white/10 md:border-l md:border-t-0' : 'md:pl-0'
            } ${idx === 2 ? 'md:pr-0' : ''}`}
          >
            {/* Subtle luminous top rim ONLY on Early Access Cohort */}
            {tier.highlight && (
              <div
                className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                style={{
                  background:
                    'linear-gradient(90deg, #10b981 0%, #22d3ee 60%, #3b82f6 100%)',
                }}
              />
            )}

            <div>
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-widest">
                <span className={tier.highlight ? 'text-emerald-300' : 'text-slate-500'}>
                  {tier.status}
                </span>
                <span className="text-slate-600">0{idx + 1}</span>
              </div>
              <h2 className="mt-3 text-xl font-bold text-white">{tier.name}</h2>
              <div className="mt-6 text-5xl font-extrabold tracking-tight text-white">
                {tier.price}
              </div>
              <p className="mt-2 text-xs text-slate-400">{tier.subtitle}</p>
            </div>

            <div className="mt-8">
              <a
                href="#early-access-form"
                className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-bold transition ${
                  tier.highlight
                    ? 'btn-primary-glass'
                    : 'border border-white/15 text-white hover:border-emerald-400/45 hover:text-emerald-200'
                }`}
              >
                {tier.cta}
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
              <p className="mt-2.5 text-center font-mono text-[10px] text-slate-500">
                {tier.note}
              </p>
            </div>
          </div>
        ))}
      </section>

      {/* Side-by-Side Comparison Ledger */}
      <section className="mt-10 border-t border-white/12 pt-10">
        <div className="mb-4 font-mono text-[11px] uppercase tracking-[0.18em] text-slate-400">
          Capability Comparison
        </div>
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/12 bg-white/[0.04] font-mono text-[11px] uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Capability</th>
                <th className="px-4 py-3.5 text-center">Open Source</th>
                <th className="px-4 py-3.5 text-center text-emerald-300">Early Access</th>
                <th className="px-5 py-3.5 text-center">Enterprise</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => (
                <tr
                  key={row.feature}
                  onMouseMove={handleSpotlightMove}
                  className="spotlight-row border-b border-white/10 last:border-b-0"
                >
                  <td className="px-5 py-3.5 text-slate-200">{row.feature}</td>
                  <td className="px-4 py-3.5 text-center">
                    {row.oss ? (
                      <Check className="mx-auto h-4 w-4 text-emerald-300" />
                    ) : (
                      <span className="text-slate-700">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    {row.beta ? (
                      <Check className="mx-auto h-4 w-4 text-emerald-300" />
                    ) : (
                      <span className="text-slate-700">—</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-center">
                    {row.ent ? (
                      <Check className="mx-auto h-4 w-4 text-cyan-300" />
                    ) : (
                      <span className="text-slate-700">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Open Hairline Early Access Registration Form */}
      <section
        id="early-access-form"
        className="mt-20 scroll-mt-28 border-t border-white/12 pt-14"
      >
        <div className="grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-emerald-300">
              Cohort Application
            </span>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-white">
              Register your agent for Early Access.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              Every selected team gets hands-on workflow and rule review—so entries remain
              intentionally limited per wave.
            </p>
          </div>

          <div className="lg:col-span-7">
            {submitted ? (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="border-l-2 border-emerald-400 pl-6"
              >
                <CheckCircle2 className="h-8 w-8 text-emerald-300" />
                <h3 className="mt-3 text-xl font-bold text-white">Request logged locally</h3>
                <p className="mt-2 text-sm text-slate-300">
                  Thank you{name ? `, ${name}` : ''}. Your interest for{' '}
                  <span className="font-mono text-emerald-200">{email}</span> ({agents} · {useCase})
                  is captured in this preview form.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setEmail('');
                  }}
                  className="mt-5 font-mono text-xs text-emerald-300 underline underline-offset-4"
                >
                  Submit another request
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-7">
                <div className="grid gap-7 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-slate-500">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="mt-2 w-full border-b border-white/20 bg-transparent pb-2.5 text-sm text-white placeholder-slate-600 outline-none transition focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-slate-500">
                      Work Email *
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="alex@company.com"
                      className="mt-2 w-full border-b border-white/20 bg-transparent pb-2.5 text-sm text-white placeholder-slate-600 outline-none transition focus:border-emerald-400"
                    />
                  </div>
                </div>

                <div className="grid gap-7 sm:grid-cols-2">
                  <div>
                    <label className="block font-mono text-[10px] uppercase tracking-widest text-slate-500">
                      Company / Team
                    </label>
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Acme Ops"
                      className="mt-2 w-full border-b border-white/20 bg-transparent pb-2.5 text-sm text-white placeholder-slate-600 outline-none transition focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <AnimatedSelect
                      label="Agents to Register"
                      value={agents}
                      onChange={setAgents}
                      options={AGENT_OPTIONS}
                    />
                  </div>
                </div>

                <div>
                  <AnimatedSelect
                    label="Primary Use Case / Workflows"
                    value={useCase}
                    onChange={setUseCase}
                    options={USE_CASE_OPTIONS}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
                  <button
                    type="submit"
                    className="btn-primary-glass inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-bold"
                  >
                    Request Early Access Slot
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <span className="text-[11px] text-slate-500">
                    Preview UI notice: handled client-side in this static demo.
                  </span>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
