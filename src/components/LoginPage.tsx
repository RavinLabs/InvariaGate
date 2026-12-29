import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import brandLogo from "../../assets/logo.svg";

export interface DemoSession {
  email: string;
  name: string;
  role: string;
  signedInAt: string;
}

const DEMO_EMAIL = "operator@invariagate.local";
const DEMO_PASS = "invaria-demo-2026";
export const SESSION_STORAGE_KEY = "invariagate_session_v1";

interface Props {
  onLogin: (session: DemoSession) => void;
}

export function LoginPage({ onLogin }: Props) {
  const [email, setEmail] = useState(DEMO_EMAIL);
  const [password, setPassword] = useState(DEMO_PASS);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password.trim()) {
      setError("Enter both email and password to continue.");
      return;
    }
    setSubmitting(true);
    const session: DemoSession = {
      email: trimmedEmail,
      name: trimmedEmail === DEMO_EMAIL ? "AverQel Operator" : trimmedEmail.split("@")[0],
      role: trimmedEmail === DEMO_EMAIL ? "Lead Operator · Track 04" : "Workspace Operator",
      signedInAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      // ignore storage quota errors
    }
    window.setTimeout(() => {
      onLogin(session);
      setSubmitting(false);
    }, 180);
  };

  return (
    <div className="ambient-backdrop flex min-h-screen items-center justify-center p-4 text-primary">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25 }}
        className="glass-surface w-full max-w-md rounded-2xl border border-subtle p-7 shadow-2xl"
      >
        <div className="flex items-center gap-3">
          <img
            src={brandLogo}
            alt="InvariaGate"
            className="h-10 w-10 shrink-0 select-none object-contain"
          />
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-primary">InvariaGate</h1>
            <p className="text-xs text-muted">Zero-Trust Operations &amp; MCP Workspace</p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-xl border border-verified/30 bg-verified/10 px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-2 font-medium text-verified">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            Demo account pre-filled &amp; ready
          </span>
          <span className="rounded-md bg-verified/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-verified">
            DEMO
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">Workspace Email</span>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 text-sm text-primary placeholder:text-muted focus:border-accent focus:outline-none"
                placeholder="operator@invariagate.local"
              />
            </div>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-muted">Password</span>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 text-sm text-primary placeholder:text-muted focus:border-accent focus:outline-none"
                placeholder="••••••••••••"
              />
            </div>
          </label>

          {error && (
            <div className="rounded-lg border border-blocked/40 bg-blocked/10 px-3 py-2 text-xs text-blocked">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
          >
            <span>{submitting ? "Entering workspace..." : "Enter Workspace"}</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-subtle/70 pt-3.5 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3 w-3" />
            Local demo session (offline-safe)
          </span>
          <span className="font-mono text-[10px]">Track 04</span>
        </div>
      </motion.div>
    </div>
  );
}
