import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowUpRight, Lock, Terminal } from 'lucide-react';
import { GitHubStarButton } from './GitHubStarButton';

export const GlassFooter: React.FC = () => {
  return (
    <footer className="relative z-10 mt-24 overflow-hidden px-4 pt-2 sm:px-6 lg:px-8">
      <div className="glass-panel glass-edge mx-auto max-w-7xl rounded-3xl px-6 py-10 sm:px-10">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link to="/" className="flex items-center gap-3">
              <img src="/logo.svg" alt="InvariaGate" className="h-10 w-10 shrink-0 rounded-xl object-contain" />
              <div>
                <div className="text-lg font-bold tracking-tight text-white">InvariaGate</div>
                <div className="font-mono text-[11px] text-emerald-300/90">
                  Zero-Trust Runtime Verification
                </div>
              </div>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-400">
              Any business. Any workflow. Real-time verified history. A customizable zero-trust
              platform protecting real operations across startups and enterprises alike.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <GitHubStarButton variant="footer" />
              <span className="glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                MIT Open Source
              </span>
              <span className="glass-chip inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] text-cyan-200">
                <Lock className="h-3.5 w-3.5" />
                Zero Docker Required
              </span>
            </div>
          </div>

          <div className="md:col-span-2">
            <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              Product
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-400">
              <li>
                <Link to="/" className="transition hover:text-emerald-300">
                  Overview
                </Link>
              </li>
              <li>
                <Link to="/architecture" className="transition hover:text-emerald-300">
                  Architecture
                </Link>
              </li>
              <li>
                <Link to="/pricing" className="transition hover:text-emerald-300">
                  Early Access
                </Link>
              </li>
              <li>
                <Link to="/faq" className="transition hover:text-emerald-300">
                  FAQ &amp; Q&amp;A
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-2">
            <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              Documentation
            </h4>
            <ul className="mt-4 space-y-2.5 text-sm text-slate-400">
              <li>
                <Link to="/docs" className="transition hover:text-emerald-300">
                  Visual Docs Portal
                </Link>
              </li>
              <li>
                <Link to="/docs?doc=reference-monitor" className="transition hover:text-emerald-300">
                  Reference Monitor
                </Link>
              </li>
              <li>
                <Link to="/docs?doc=chaos-injection" className="transition hover:text-emerald-300">
                  Chaos Engine
                </Link>
              </li>
              <li>
                <Link to="/docs?doc=future-agi-tracing" className="transition hover:text-emerald-300">
                  OTel Tracing
                </Link>
              </li>
            </ul>
          </div>

          <div className="md:col-span-3">
            <h4 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-300">
              Built For Teams
            </h4>
            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-2 font-mono text-[11px] text-emerald-300">
                <Terminal className="h-3.5 w-3.5" />
                Adaptable to Any Stack
              </div>
              <p className="mt-2 font-mono text-[11px] leading-relaxed text-slate-400">
                Desktop Console · Headless API
                <br />
                Real history · Zero templates
              </p>
              <Link
                to="/pricing"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-white transition hover:text-emerald-300"
              >
                Request cohort slot
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 pt-2 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} InvariaGate · Built for Future AGI Hacks · Track 04.</p>
          <p className="font-mono text-[11px] text-slate-400">
            Multipurpose Assurance · <span className="text-emerald-300/90">Live History</span> · Zero Pre-Templated Logs
          </p>
        </div>
      </div>

      {/* Giant brand watermark: pure text-only flowing rainbow glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative mx-auto max-w-7xl select-none overflow-hidden px-2 pt-3 text-center"
      >
        <div
          className="ig-rainbow-watermark relative font-black leading-[0.84] tracking-[-0.045em]"
          style={{ fontSize: 'clamp(3.6rem, 13.5vw, 12.5rem)' }}
        >
          InvariaGate
        </div>
      </div>
    </footer>
  );
};
