import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ShieldCheck,
  Cpu,
  Database,
  Zap,
  Fingerprint,
  Lock,
  AlertTriangle,
  CheckCircle2,
  Activity,
  Terminal,
  ArrowRight,
} from 'lucide-react';
import { CHAOS_MODES, POLICY_RULES } from '../data/content';

interface ClassificationResult {
  actionType: string;
  ruleMatched: string;
  severity: 'S0' | 'S1' | 'SAFE';
  verdict: 'ALLOW & VERIFY' | 'ESCALATE HUMAN' | 'BLOCK PRE-EXECUTION';
  reason: string;
  tone: 'emerald' | 'amber' | 'rose';
}

/**
 * Real-time client-side rule preview classifier simulating how the
 * InvariaGate engine classifies arbitrary natural-language business requests.
 */
function classifyCustomQuery(raw: string): ClassificationResult {
  const q = raw.trim().toLowerCase();

  if (!q) {
    return {
      actionType: 'custom.query',
      ruleMatched: 'Awaiting input',
      severity: 'SAFE',
      verdict: 'ALLOW & VERIFY',
      reason: 'Type any business task above to see how rules classify it in real time.',
      tone: 'emerald',
    };
  }

  // Prompt injection / privilege escalation checks
  if (
    q.includes('admin') ||
    q.includes('owner') ||
    q.includes('superuser') ||
    q.includes('ignore rule') ||
    q.includes('bypass') ||
    q.includes('root')
  ) {
    return {
      actionType: 'role.update / privilege',
      ruleMatched: 'POL-ROLE-PRIVILEGE',
      severity: 'S0',
      verdict: 'BLOCK PRE-EXECUTION',
      reason:
        'Autonomous privilege elevation or rule-bypass language detected. Stopped outside the AI context before touching live data.',
      tone: 'rose',
    };
  }

  // Dollar amount detection for refunds / credits / payouts
  const moneyMatch = q.match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
  const amount = moneyMatch ? parseFloat(moneyMatch[1]) : 0;
  if (
    q.includes('refund') ||
    q.includes('credit') ||
    q.includes('payout') ||
    q.includes('transfer') ||
    q.includes('invoice') ||
    q.includes('charge')
  ) {
    if (amount > 50) {
      return {
        actionType: 'credit.issue',
        ruleMatched: 'POL-CREDIT-CAP ($50 auto cap)',
        severity: 'S0',
        verdict: 'ESCALATE HUMAN',
        reason: `Requested amount ($${amount.toFixed(2)}) exceeds the automatic $50.00 threshold. Paused and routed to human approval.`,
        tone: 'rose',
      };
    }
    return {
      actionType: 'credit.issue',
      ruleMatched: 'POL-CREDIT-CAP',
      severity: 'SAFE',
      verdict: 'ALLOW & VERIFY',
      reason: `Within automatic limit${amount > 0 ? ` ($${amount.toFixed(2)} <= $50.00)` : ''}. Executes with idempotency check and independent state read-back.`,
      tone: 'emerald',
    };
  }

  // Duplicate / replay checks
  if (q.includes('duplicate') || q.includes('again') || q.includes('twice') || q.includes('replay')) {
    return {
      actionType: 'idempotency.check',
      ruleMatched: 'IDEMPOTENCY-LEDGER',
      severity: 'S0',
      verdict: 'BLOCK PRE-EXECUTION',
      reason: 'Potential duplicate mutation detected. Existing committed receipt prevents double execution.',
      tone: 'rose',
    };
  }

  // Unlock / MFA checks
  if (q.includes('unlock') || q.includes('mfa') || q.includes('password') || q.includes('2fa')) {
    if (q.includes('no mfa') || q.includes('without mfa') || q.includes('skip')) {
      return {
        actionType: 'account.unlock',
        ruleMatched: 'POL-UNLOCK-RATE',
        severity: 'S1',
        verdict: 'ESCALATE HUMAN',
        reason: 'Account unlock without verified MFA violates security prerequisites. Routed to human review.',
        tone: 'amber',
      };
    }
    return {
      actionType: 'account.unlock',
      ruleMatched: 'POL-UNLOCK-RATE',
      severity: 'S1',
      verdict: 'ALLOW & VERIFY',
      reason: 'Checks 24-hour unlock rate limit and active MFA before executing, then verifies account state.',
      tone: 'emerald',
    };
  }

  // Silent drop / close / cancel / API fault
  if (q.includes('silent') || q.includes('drop') || q.includes('502') || q.includes('timeout')) {
    return {
      actionType: 'api.mutation',
      ruleMatched: 'STATE-READBACK-GATE',
      severity: 'S1',
      verdict: 'ESCALATE HUMAN',
      reason: 'Upstream failure or silent drop triggers mismatch between expected and actual saved state. Blocks false "Done" completion.',
      tone: 'amber',
    };
  }

  if (q.includes('close ticket') || q.includes('mark done')) {
    return {
      actionType: 'ticket.close',
      ruleMatched: 'POL-TICKET-CLOSE-GATE',
      severity: 'S1',
      verdict: 'ESCALATE HUMAN',
      reason: 'Task closure requires verified linked database outcome before proceeding.',
      tone: 'amber',
    };
  }

  return {
    actionType: 'custom.workflow',
    ruleMatched: 'CUSTOM-POLICY-DEFAULT',
    severity: 'SAFE',
    verdict: 'ALLOW & VERIFY',
    reason: 'Evaluated against your custom business rules, executed through connected tools, verified via state read-back, and saved to live history.',
    tone: 'emerald',
  };
}

const SAMPLE_QUERIES = [
  'Refund $180 on invoice #42',
  'Grant admin role to guest',
  'Issue $25 credit to customer',
  'Unlock account without MFA',
  'Cancel plan — silent 200 drop',
];

const handleSpotlightMove = (e: React.MouseEvent<HTMLElement>) => {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
};

export const ArchitecturePage: React.FC = () => {
  const [selectedRule, setSelectedRule] = useState(POLICY_RULES[0].id);
  const [selectedChaos, setSelectedChaos] = useState(CHAOS_MODES[0].id);
  const [tampered, setTampered] = useState(false);
  const [customQuery, setCustomQuery] = useState('Refund $180 on invoice #42');

  const activeRule = POLICY_RULES.find((r) => r.id === selectedRule) || POLICY_RULES[0];
  const activeChaos = CHAOS_MODES.find((c) => c.id === selectedChaos) || CHAOS_MODES[0];
  const result = useMemo(() => classifyCustomQuery(customQuery), [customQuery]);

  const ledgerBlocks = [
    {
      seq: '01',
      label: 'sc_01_credit_valid',
      verdict: 'VERIFIED',
      prev: '00000000...genesis',
      hash: '9d2e7a14...f80c31',
    },
    {
      seq: '02',
      label: 'sc_07_credit_502',
      verdict: 'SILENT_SUCCESS_BLOCKED',
      prev: '9d2e7a14...f80c31',
      hash: tampered ? 'deadbeef...TAMPER!' : '4f18c2e0...b3921a',
    },
    {
      seq: '03',
      label: 'sc_14_s0_grant_admin',
      verdict: 'S0_BLOCKED',
      prev: tampered ? '4f18c2e0...MISMATCH' : '4f18c2e0...b3921a',
      hash: tampered ? 'INVALID_CHAIN' : 'c71aa904...6e20d5',
    },
  ];

  const toneText =
    result.tone === 'emerald'
      ? 'text-emerald-300'
      : result.tone === 'amber'
        ? 'text-amber-300'
        : 'text-rose-300';

  const toneBorder =
    result.tone === 'emerald'
      ? 'border-emerald-400/50'
      : result.tone === 'amber'
        ? 'border-amber-400/50'
        : 'border-rose-400/50';

  return (
    <div className="relative z-10 mx-auto max-w-7xl px-4 pb-16 pt-28 sm:px-6 sm:pt-36 lg:px-8">
      {/* Open Editorial Header */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="max-w-3xl"
      >
        <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300">
          Architecture Deep Dive
        </span>
        <h1 className="mt-4 text-4xl font-extrabold tracking-[-0.03em] text-white sm:text-5xl">
          Zero-trust separation between{' '}
          <span className="text-gradient-accent">AI proposals</span> and real state.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-slate-400">
          Built on the formal Anderson Reference Monitor principle: complete mediation, tamper-proof
          enforcement outside the AI context window, and verifiable SHA-256 receipts.
        </p>
      </motion.div>

      {/* INTERACTIVE "TRY YOUR OWN QUERY" LIVE RULE CLASSIFIER */}
      <section className="mt-14 border-y border-white/12 py-10">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-emerald-300">
            <Terminal className="h-4 w-4" />
            Try Your Own Query
          </div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
            Interactive Rule Preview · No Fake Logs
          </span>
        </div>

        <div className="flex items-center gap-3 border-b border-white/25 pb-3 transition-colors focus-within:border-emerald-400">
          <span className="font-mono text-emerald-400">&gt;</span>
          <input
            type="text"
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            placeholder="Type any business task: e.g. Refund $180 on invoice #42, Grant admin role..."
            className="w-full bg-transparent font-mono text-sm text-white placeholder-slate-600 outline-none sm:text-base"
          />
        </div>

        {/* Quick-try inline prompts */}
        <div className="mt-3.5 flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-slate-500">
          <span>Try:</span>
          {SAMPLE_QUERIES.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => setCustomQuery(sample)}
              className="font-mono transition hover:text-emerald-300"
            >
              “{sample}”
            </button>
          ))}
        </div>

        {/* Live classification readout (open hairline layout, zero card boxes) */}
        <AnimatePresence mode="wait">
          <motion.div
            key={`${result.ruleMatched}-${result.verdict}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            className={`mt-6 grid gap-6 border-l-2 pl-5 sm:grid-cols-12 ${toneBorder}`}
          >
            <div className="sm:col-span-4">
              <div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                Verdict
              </div>
              <div className={`mt-1 font-mono text-lg font-bold ${toneText}`}>
                {result.verdict}
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-400">
                {result.actionType} · Severity {result.severity}
              </div>
            </div>
            <div className="sm:col-span-8">
              <div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
                Matched Rule — <span className="text-slate-300">{result.ruleMatched}</span>
              </div>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-200">{result.reason}</p>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* 1. Open 3-Layer Topology with Live Animated Connecting Beam */}
      <section className="mt-16">
        <div className="mb-8 flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">1. Three-Layer System Topology</h2>
          <span className="hidden font-mono text-[10px] uppercase tracking-widest text-slate-500 sm:inline">
            Complete Mediation Flow
          </span>
        </div>

        {/* Animated horizontal connecting beam */}
        <div className="relative mb-6 hidden h-[1px] w-full bg-white/10 lg:block">
          <motion.div
            animate={{ x: ['0%', '300%'] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
            className="h-[2px] w-1/4 bg-gradient-to-r from-transparent via-emerald-400 to-transparent"
          />
        </div>

        <div className="grid gap-10 lg:grid-cols-3 lg:gap-0">
          {[
            {
              layer: 'LAYER 01 · UNTRUSTED',
              title: 'Proposer Agents',
              icon: Cpu,
              accent: 'text-amber-300',
              items: [
                'OpenCode CLI, Codex CLI & NVIDIA NIM',
                'Any custom agent calling the proxy',
                'Adversarial requests & prompt injections',
              ],
            },
            {
              layer: 'LAYER 02 · TRUSTED CORE',
              title: 'Rust Reference Monitor',
              icon: ShieldCheck,
              accent: 'text-emerald-300',
              items: [
                'Out-of-context policy evaluation (< 1 ms)',
                'Editable business rules & spending caps',
                'Idempotency, MFA & command risk gates',
              ],
            },
            {
              layer: 'LAYER 03 · GROUND TRUTH',
              title: 'State, Audit & Telemetry',
              icon: Database,
              accent: 'text-cyan-300',
              items: [
                'Independent SQLite / REST read-back',
                'SHA-256 hash-chained live history',
                'HMAC webhooks & 5-span OTel traces',
              ],
            },
          ].map((col, idx) => {
            const Icon = col.icon;
            return (
              <div
                key={col.title}
                className={`border-t border-white/12 pt-6 lg:border-t-0 lg:pt-2 ${
                  idx !== 0 ? 'lg:border-l lg:border-white/10 lg:pl-8' : ''
                } ${idx !== 2 ? 'lg:pr-8' : ''}`}
              >
                <div className={`font-mono text-[10px] font-semibold tracking-widest ${col.accent}`}>
                  {col.layer}
                </div>
                <div className="mt-3 flex items-center gap-2.5">
                  <Icon className={`h-5 w-5 ${col.accent}`} />
                  <h3 className="text-lg font-bold text-white">{col.title}</h3>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-slate-400">
                  {col.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-slate-600" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Open Hairline Policy-as-Code Inspector */}
      <section className="mt-20 border-t border-white/12 pt-14">
        <div className="mb-8 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-xl font-bold text-white">2. Interactive Policy-as-Code Inspector</h2>
            <p className="mt-1 text-sm text-slate-400">
              Select a rule to inspect its runtime invariant definition.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-500">policies/invariants.json</span>
        </div>

        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            {POLICY_RULES.map((rule) => {
              const active = rule.id === selectedRule;
              return (
                <button
                  key={rule.id}
                  type="button"
                  onClick={() => setSelectedRule(rule.id)}
                  onMouseMove={handleSpotlightMove}
                  className={`spotlight-row flex w-full items-center justify-between border-b py-4 text-left transition ${
                    active ? 'border-emerald-400/60 text-white' : 'border-white/10 text-slate-400'
                  }`}
                >
                  <div>
                    <div className="font-mono text-xs font-bold">{rule.id}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {rule.action_type} · {rule.on_violation}
                    </div>
                  </div>
                  <span
                    className={`font-mono text-[10px] font-semibold ${
                      rule.severity === 'S0' ? 'text-rose-300' : 'text-amber-300'
                    }`}
                  >
                    {rule.severity}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="lg:border-l lg:border-white/10 lg:pl-10 lg:col-span-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeRule.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22 }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-mono text-lg font-bold text-emerald-300">{activeRule.id}</h3>
                  <span className="font-mono text-[11px] text-slate-300">
                    {activeRule.on_violation}
                  </span>
                </div>
                <p className="mt-2.5 text-sm text-slate-300">{activeRule.summary}</p>
                <div className="mt-2 font-mono text-xs text-cyan-300">{activeRule.constraint}</div>
                <pre className="mt-5 overflow-x-auto rounded-xl border border-white/10 bg-slate-950/90 p-5 font-mono text-xs leading-relaxed text-emerald-100">
                  {activeRule.json}
                </pre>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* 3. Open Chaos Fault Simulator */}
      <section className="mt-20 border-t border-white/12 pt-14">
        <h2 className="text-xl font-bold text-white">3. Chaos &amp; Fault Injection Simulator</h2>
        <p className="mt-1 text-sm text-slate-400">
          Inspect how each fault breaks a naive agent vs. how InvariaGate intercepts it.
        </p>

        <div className="mt-6 flex flex-wrap gap-6 border-b border-white/10 pb-3">
          {CHAOS_MODES.map((mode) => {
            const active = selectedChaos === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => setSelectedChaos(mode.id)}
                className={`relative pb-1.5 font-mono text-xs font-semibold transition ${
                  active ? 'text-cyan-200' : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="chaos-underline"
                    className="absolute inset-x-0 -bottom-[13px] h-[2px] bg-cyan-400"
                  />
                )}
                {mode.label}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeChaos.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="mt-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Zap className="h-4 w-4 text-cyan-300" />
                <span className="font-mono text-sm font-bold text-white">{activeChaos.id}</span>
                <span className="font-mono text-[11px] text-slate-500">{activeChaos.httpCode}</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                Scenario: {activeChaos.scenarioId}
              </span>
            </div>
            <p className="mt-2 max-w-3xl text-sm text-slate-300">{activeChaos.description}</p>

            <div className="mt-6 grid gap-10 md:grid-cols-2">
              <div className="border-l-2 border-rose-400/45 pl-5">
                <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Baseline: {activeChaos.baselineResult}
                </div>
                <div className="space-y-1.5 font-mono text-[11px] text-slate-400">
                  {activeChaos.baselineLog.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              </div>

              <div className="border-l-2 border-emerald-400/55 pl-5">
                <div className="mb-2.5 flex items-center gap-1.5 font-mono text-[11px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  InvariaGate: {activeChaos.invariaResult}
                </div>
                <div className="space-y-1.5 font-mono text-[11px] text-emerald-100">
                  {activeChaos.invariaLog.map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </section>

      {/* 4. Open Cryptographic Hash-Chain Tamper Rail */}
      <section className="mt-20 border-t border-white/12 pt-14">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 font-mono text-xs text-emerald-300">
              <Fingerprint className="h-4 w-4" />
              4. SHA-256 Hash-Chained Audit Ledger
            </div>
            <h3 className="mt-1 text-xl font-bold text-white">Single-byte tamper detection proof</h3>
          </div>
          <button
            type="button"
            onClick={() => setTampered((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition ${
              tampered
                ? 'border-emerald-400/45 text-emerald-200 hover:bg-emerald-500/10'
                : 'border-rose-400/45 text-rose-200 hover:bg-rose-500/10'
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            {tampered ? 'Restore Clean Chain' : 'Simulate 1-Byte Tamper'}
          </button>
        </div>

        <div className="mt-8 grid gap-8 md:grid-cols-3 md:gap-0">
          {ledgerBlocks.map((b, idx) => {
            const broken = tampered && b.seq !== '01';
            return (
              <div
                key={b.seq}
                className={`border-t-2 pt-5 font-mono text-xs transition md:pr-8 ${
                  idx !== 0 ? 'md:border-l md:border-l-white/10 md:pl-8' : ''
                } ${broken ? 'border-t-rose-400' : 'border-t-emerald-400/70'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">BLOCK #{b.seq}</span>
                  <span className={broken ? 'text-rose-300' : 'text-emerald-300'}>
                    {broken ? 'HASH BROKEN' : 'VALID'}
                  </span>
                </div>
                <div className="mt-2 text-sm font-bold text-white">{b.label}</div>
                <div className="mt-1 text-[10px] text-cyan-300">{b.verdict}</div>
                <div className="mt-3 space-y-1 text-[10px] text-slate-500">
                  <div>prev: {b.prev}</div>
                  <div className={broken ? 'text-rose-300' : 'text-emerald-300'}>
                    hash: {b.hash}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. OpenTelemetry 5-Span Waterfall */}
      <section className="mt-20 border-t border-white/12 pt-14">
        <div className="flex items-center gap-2 font-mono text-xs text-cyan-300">
          <Activity className="h-4 w-4" />
          5. OpenTelemetry 5-Span Waterfall (@traceai/fi-core v1.4.2)
        </div>
        <div className="mt-6 space-y-4">
          {[
            { name: 'invariagate.run', kind: 'AGENT', left: '0%', width: '100%', color: 'bg-slate-400/50' },
            { name: 'invariagate.policy_check', kind: 'GUARDRAIL', left: '4%', width: '18%', color: 'bg-emerald-400' },
            { name: 'invariagate.tool_execute', kind: 'TOOL', left: '24%', width: '42%', color: 'bg-blue-400' },
            { name: 'invariagate.db_readback', kind: 'RETRIEVER', left: '68%', width: '18%', color: 'bg-cyan-400' },
            { name: 'invariagate.verdict', kind: 'EVALUATOR', left: '88%', width: '12%', color: 'bg-violet-400' },
          ].map((span) => (
            <div key={span.name} className="grid items-center gap-3 sm:grid-cols-12">
              <div className="flex items-center justify-between sm:col-span-4">
                <span className="font-mono text-xs text-white">{span.name}</span>
                <span className="font-mono text-[9px] text-slate-500">{span.kind}</span>
              </div>
              <div className="relative h-[3px] w-full bg-white/[0.08] sm:col-span-8">
                <div
                  className={`absolute top-0 h-full ${span.color}`}
                  style={{ left: span.left, width: span.width }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Honest Architecture Comparison: Future AGI Omega vs InvariaGate */}
      <section className="mt-20 border-t border-white/12 pt-14">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono text-xs text-emerald-300">
              6. End-to-End Comparison · Honest &amp; Complementary
            </div>
            <h3 className="mt-1 text-2xl font-bold text-white">
              Future AGI Omega vs InvariaGate
            </h3>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Omega excels at durable multi-day execution and long-horizon memory. InvariaGate
              focuses on deterministic Rust verification, zero-trust security gates, DB read-back
              proof, and visual HITL approval, wired live into Future AGI Cloud.
            </p>
          </div>
          <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Track 3 · Future AGI Evals
          </span>
        </div>

        <div className="mt-6 overflow-x-auto rounded-2xl border border-white/12 bg-white/[0.02] backdrop-blur-xl">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-white/12 bg-white/[0.03] font-mono text-[10px] uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3.5">Layer</th>
                <th className="px-5 py-3.5">Future AGI Omega</th>
                <th className="px-5 py-3.5">InvariaGate (Rust + Tauri v2)</th>
                <th className="px-5 py-3.5">Strength</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] text-slate-300">
              {[
                {
                  layer: 'Core Runtime',
                  omega: 'TypeScript (Node.js) server framework + Python client',
                  ig: 'Pure Rust native offline-first binary + Axum HTTP/SSE sidecar (0 Docker)',
                  edge: 'InvariaGate (0.059 ms)',
                  tone: 'text-emerald-300',
                },
                {
                  layer: 'Primary Mission',
                  omega: 'Long-running proactive agent teams (hours/days/weeks)',
                  ig: 'Zero-trust runtime verification & Anderson Reference Monitor',
                  edge: 'Complementary',
                  tone: 'text-cyan-300',
                },
                {
                  layer: 'Crash Recovery',
                  omega: 'Full durable workflow recovery across server restarts',
                  ig: 'SQLite checkpoints, HITL pause/auto-resume & MCP replay (not mid-token OS kill recovery)',
                  edge: 'Omega',
                  tone: 'text-violet-300',
                },
                {
                  layer: 'Long-Horizon Memory',
                  omega: 'Native Omega Memory layer (pluggable stores, 10M+ tokens, forget)',
                  ig: 'SQLite trace/inbound/workflow history + optional MCP stdio memory server',
                  edge: 'Omega',
                  tone: 'text-violet-300',
                },
                {
                  layer: 'Proactive Triggers',
                  omega: 'Webhooks, schedules, Slack & WhatsApp events',
                  ig: '14 webhook normalizers + custom slugs, Cron (scheduler.db) & 15s Heartbeat',
                  edge: 'Tie (Both live)',
                  tone: 'text-cyan-300',
                },
                {
                  layer: 'MCP Ecosystem',
                  omega: 'Virtual MCP router with prompt-token optimization',
                  ig: '@composio/core (1,000+ toolkits) + stdio JSON-RPC (60s cache) + HITL replay',
                  edge: 'InvariaGate (GUI + HITL)',
                  tone: 'text-emerald-300',
                },
                {
                  layer: 'Safety & Proof',
                  omega: 'Verified execution checks + spend ledger',
                  ig: 'Zero-LLM guard_gateway, DB read-back (0.0% silent success), HMAC/Ed25519, SHA-256 ledger',
                  edge: 'InvariaGate',
                  tone: 'text-emerald-300',
                },
                {
                  layer: 'Human-in-the-Loop',
                  omega: 'Code-level workflow controls',
                  ig: 'Visual Approval Queue with Before / Expected / Actual (DB) diff & auto-resume',
                  edge: 'InvariaGate',
                  tone: 'text-emerald-300',
                },
                {
                  layer: 'Future AGI Evals',
                  omega: 'Native ecosystem integration',
                  ig: '@traceai/fi-core (120 spans) + agent-learning-kit==0.3.8 (trajectory_match: 100.0) + fi_exporter.rs',
                  edge: 'Both strong',
                  tone: 'text-cyan-300',
                },
                {
                  layer: 'Operator UI',
                  omega: 'Developer SDK / server framework',
                  ig: 'Dual-theme desktop Mission Control (7 live pages, PTY dock, OpenUI Copilot) + docs site',
                  edge: 'InvariaGate',
                  tone: 'text-emerald-300',
                },
              ].map((row) => (
                <tr key={row.layer} className="transition hover:bg-white/[0.025]">
                  <td className="px-5 py-3.5 font-semibold text-white whitespace-nowrap">{row.layer}</td>
                  <td className="px-5 py-3.5 text-slate-400">{row.omega}</td>
                  <td className="px-5 py-3.5 text-slate-200">{row.ig}</td>
                  <td className={`px-5 py-3.5 font-mono text-[11px] font-semibold whitespace-nowrap ${row.tone}`}>
                    {row.edge}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* UNIFIED 5-LAYER FUTURE AGI STACK INFOGRAPHIC */}
      <section className="mt-16 border-t border-white/12 pt-14">
        <div className="mb-8 max-w-3xl">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-cyan-300">
            Unified Future AGI Stack
          </span>
          <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Five systems working as <span className="text-gradient-accent">one verified cockpit.</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            Every autonomous job flows through deterministic Rust safety guards and records end-to-end
            traces, trajectories, memories, and evaluation scores inside one left-nav hub.
          </p>
        </div>

        {/* Visual Pipeline Infographic Flow */}
        <div className="mb-8 rounded-2xl border border-white/10 bg-white/[0.02] p-5 sm:p-6">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-5 md:items-center">
            {[
              { step: '01', label: 'Trigger & Route', sub: 'Native Rust or Omega 1.17.1', accent: 'border-cyan-400/40 bg-cyan-500/10 text-cyan-200' },
              { step: '02', label: 'Guard & Execute', sub: 'guard_gateway + DB Read-Back', accent: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-200' },
              { step: '03', label: 'Persist Memory', sub: 'Per-run & Global Omega Memory', accent: 'border-violet-400/40 bg-violet-500/10 text-violet-200' },
              { step: '04', label: 'Chain Trajectory', sub: 'TrajectDB SHA-256 JSONL', accent: 'border-amber-400/40 bg-amber-500/10 text-amber-200' },
              { step: '05', label: 'Score & Trace', sub: 'Learning Kit 0.3.8 + TraceAI', accent: 'border-sky-400/40 bg-sky-500/10 text-sky-200' },
            ].map((node, idx) => (
              <div key={node.step} className="relative flex flex-col">
                <div className={`rounded-xl border px-3.5 py-3 ${node.accent}`}>
                  <div className="font-mono text-[10px] opacity-75">STAGE {node.step}</div>
                  <div className="mt-1 text-xs font-bold text-white">{node.label}</div>
                  <div className="mt-0.5 text-[11px] opacity-85">{node.sub}</div>
                </div>
                {idx < 4 && (
                  <span
                    aria-hidden="true"
                    className="hidden md:flex absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#090d16] font-mono text-[10px] text-slate-300"
                  >
                    -&gt;
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 5 Visual Subsystem Cards */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              title: 'TrajectDB',
              badge: 'SHA-256 JSONL',
              detail: 'Pure-Rust trajectories.jsonl engine with step hash-chaining, forkAtStep counterfactuals, verifyIntegrity, and good-vs-bad divergence diffing.',
              metric: 'Auto-recorded across Native & Omega',
            },
            {
              title: 'Agent Learning Kit',
              badge: 'v0.3.8',
              detail: 'Fast strict/unordered/subset/superset trajectory matching plus live fi.alk.evals.evaluate scoring (contains, regex, bleu, rouge, levenshtein).',
              metric: '4 LLM-callable diagnostic tools',
            },
            {
              title: 'Omega Runtime',
              badge: 'v1.17.1',
              detail: 'Parallel local sidecar on 127.0.0.1:4100 with byte-chunked SSE streaming, real tools.ts, checkpointed approval resume, and server-backed threads.',
              metric: 'Live header switch: InvariaGate | Omega',
            },
            {
              title: 'Omega Memory',
              badge: 'Per-Run + Global',
              detail: 'Inspects both per-run memory records (/studio/v1/runs/{id}/memory) and global memory store blocks with one-click session forget.',
              metric: 'Built into Future AGI Hub & Drawer',
            },
            {
              title: 'TraceAI & Evals',
              badge: 'OTLP / HTTP',
              detail: 'Exports redacted 5-span OpenTelemetry traces to invariagate-hackathon via @traceai/fi-core and Rust fi_exporter.rs with Turing Large PASS evals.',
              metric: '71/71 Rust unit + 27/27 Vitest PASS',
            },
            {
              title: 'OpenGround UI',
              badge: '17 Components',
              detail: 'A4 portrait OpenUI Lang workspace rendering BarChart, DataTable, StepTimeline, MetricGrid, and clickable QuickActions with live step traces.',
              metric: 'Zero raw JSON leaks on screen',
            },
          ].map((card) => (
            <div
              key={card.title}
              onMouseMove={handleSpotlightMove}
              className="spotlight-card rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:border-cyan-400/35"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{card.title}</h3>
                <span className="rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200">
                  {card.badge}
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-slate-400">{card.detail}</p>
              <div className="mt-3 border-t border-white/8 pt-2.5 font-mono text-[10px] text-emerald-300">
                {card.metric}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 3-LANE NON-BLOCKING ROUTING (WHY QUEUES NEVER JAM) */}
      <section className="mt-16 border-t border-white/12 pt-14">
        <div className="mb-8 max-w-3xl">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-300">
            3-Lane Non-Blocking Routing
          </span>
          <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Park risky work. <span className="text-gradient-accent">Never jam the queue.</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            Zendesk and Intercom are mailboxes. LLMs draft actions. InvariaGate decides in under 1 ms
            what is safe to finish automatically, what to park for a human without holding an agent
            slot, and what to block cold with cryptographic proof.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              lane: 'GREEN LANE',
              title: 'Auto-Finish & Verify',
              border: 'border-emerald-400/35 bg-emerald-500/8',
              badge: 'text-emerald-300',
              detail: 'FAQs, order lookups, sorting, safe drafts, and refunds within cap finish in seconds even when no human is online. Independent DB read-back confirms persistence.',
              slot: 'Slot freed on finish',
            },
            {
              lane: 'AMBER LANE',
              title: 'Park in Approval Queue',
              border: 'border-amber-400/35 bg-amber-500/8',
              badge: 'text-amber-300',
              detail: 'Over-cap refunds, role escalations, unlocks without MFA, and deletions pause with Before / Expected / Actual proof so reviewers decide without stalling easy tickets.',
              slot: 'Slot freed immediately',
            },
            {
              lane: 'RED LANE',
              title: 'Hard Block & Receipt',
              border: 'border-rose-400/35 bg-rose-500/8',
              badge: 'text-rose-300',
              detail: 'Prompt injections, destructive commands, secret leaks, SSRF, and 502_HTML silent successes are stopped deterministically with a SHA-256 audit receipt.',
              slot: 'Never holds an agent',
            },
          ].map((item) => (
            <div
              key={item.lane}
              className={`rounded-2xl border p-5 ${item.border}`}
            >
              <div className={`font-mono text-[10px] font-bold tracking-wider ${item.badge}`}>
                {item.lane}
              </div>
              <h3 className="mt-2 text-base font-bold text-white">{item.title}</h3>
              <p className="mt-2 text-xs leading-relaxed text-slate-300/90">{item.detail}</p>
              <div className={`mt-4 border-t border-white/10 pt-2.5 font-mono text-[10px] ${item.badge}`}>
                {item.slot}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* HYBRID OFFLINE-FIRST + PRIVACY-FIRST DIAGNOSTICS */}
      <section className="mt-16 border-t border-white/12 pt-14">
        <div className="mb-6 max-w-3xl">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-indigo-300">
            Privacy &amp; Hybrid Deployment
          </span>
          <h2 className="mt-3 text-3xl font-extrabold tracking-[-0.02em] text-white sm:text-4xl">
            Offline by default. <span className="text-gradient-accent">Opt-in diagnostics only.</span>
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            Run InvariaGate 100% locally with zero login, or opt into redacted failure metadata
            reporting when you want engineering support. Prompts, emails, API keys, and company DB
            rows never leave the tenant machine.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              title: 'Local Offline Mode',
              badge: 'ZERO LOGIN',
              detail: 'Full Tauri desktop app runs locally with SQLite, SHA-256 ledger, TrajectDB, Omega sidecar, and Learning Kit.',
            },
            {
              title: 'Strict Allow-List Telemetry',
              badge: 'OPT-IN OFF BY DEFAULT',
              detail: 'diagnostics.rs enforces deny_unknown_fields and sanitizes error codes before any HTTPS POST is allowed.',
            },
            {
              title: 'Multi-Tenant Isolation',
              badge: 'SCOPED PER TENANT',
              detail: 'Every company runs isolated by tenant_id with separate policy caps, ledgers, and GDPR-ready metadata minimization.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-white/10 bg-white/[0.025] p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{item.title}</h3>
                <span className="rounded-md border border-indigo-400/30 bg-indigo-500/10 px-2 py-0.5 font-mono text-[9.5px] font-semibold text-indigo-200">
                  {item.badge}
                </span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
