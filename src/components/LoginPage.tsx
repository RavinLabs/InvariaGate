import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Globe, KeyRound, Lock, Mail, Play, ShieldCheck, Smartphone } from "lucide-react";
import brandLogo from "../../assets/logo.svg";
import loginScifiHero from "../assets/login-scifi-hero.jpg";

export interface DemoSession {
  email: string;
  name: string;
  role: string;
  signedInAt: string;
  mode?: "demo" | "server";
}

const DEMO_EMAIL = "operator@invariagate.local";
const DEMO_PASS = "invaria-demo-2026";
export const DEFAULT_SERVER_URL = "https://invertia.faimatrix.com";
export const SESSION_STORAGE_KEY = "invariagate_session_v1";
export const SERVER_JWT_STORAGE_KEY = "ig_server_jwt_v1";
export const SERVER_URL_STORAGE_KEY = "ig_auth_server_url_v1";

type AuthMode = "password" | "otp";

interface Props {
  onLogin: (session: DemoSession) => void;
}

/**
 * Subtle floating atmospheric dust motes layered over the photorealistic sci-fi render.
 * Zero wireframe lines — purely delicate volumetric light specks at 60fps.
 */
function SciFiMotesCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    interface Mote {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      warm: boolean;
      alpha: number;
      phase: number;
    }

    const motes: Mote[] = [];
    const COUNT = 44;

    const resize = () => {
      const parent = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent ? parent.clientWidth : window.innerWidth * 0.56;
      height = parent ? parent.clientHeight : window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    for (let i = 0; i < COUNT; i++) {
      motes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.22,
        vy: -0.14 - Math.random() * 0.28,
        r: 0.7 + Math.random() * 1.9,
        warm: i % 5 === 0,
        alpha: 0.18 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
      });
    }

    const draw = (time: number) => {
      const t = time * 0.001;
      ctx.clearRect(0, 0, width, height);

      for (const m of motes) {
        m.x += m.vx + Math.sin(t * 0.7 + m.phase) * 0.08;
        m.y += m.vy;
        if (m.y < -10) {
          m.y = height + 10;
          m.x = Math.random() * width;
        }
        if (m.x < -10) m.x = width + 10;
        if (m.x > width + 10) m.x = -10;

        const twinkle = 0.55 + 0.45 * Math.sin(t * 1.8 + m.phase);
        const a = m.alpha * twinkle;
        const glow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 3.4);
        if (m.warm) {
          glow.addColorStop(0, `rgba(253, 186, 116, ${a})`);
          glow.addColorStop(0.45, `rgba(249, 115, 22, ${a * 0.35})`);
          glow.addColorStop(1, "rgba(249, 115, 22, 0)");
        } else {
          glow.addColorStop(0, `rgba(224, 242, 254, ${a})`);
          glow.addColorStop(0.45, `rgba(56, 189, 248, ${a * 0.35})`);
          glow.addColorStop(1, "rgba(56, 189, 248, 0)");
        }
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />;
}

function normalizeServerUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "") || DEFAULT_SERVER_URL;
}

export function LoginPage({ onLogin }: Props) {
  const [authMode, setAuthMode] = useState<AuthMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [showTotp, setShowTotp] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [otpInfo, setOtpInfo] = useState<string | null>(null);

  const [serverUrl, setServerUrl] = useState<string>(() => {
    try {
      return localStorage.getItem(SERVER_URL_STORAGE_KEY) || DEFAULT_SERVER_URL;
    } catch {
      return DEFAULT_SERVER_URL;
    }
  });
  const [showServerConfig, setShowServerConfig] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const finishSession = (session: DemoSession, jwt?: string) => {
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      if (jwt) {
        sessionStorage.setItem(SERVER_JWT_STORAGE_KEY, jwt);
      } else {
        sessionStorage.removeItem(SERVER_JWT_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
    onLogin(session);
  };

  const handleUseDemo = () => {
    setError(null);
    setOtpInfo(null);
    setAuthMode("password");
    setShowTotp(false);
    setTotpCode("");
    setEmail(DEMO_EMAIL);
    setPassword(DEMO_PASS);
    setSubmitting(true);
    const demoSession: DemoSession = {
      email: DEMO_EMAIL,
      name: "AverQel Operator",
      role: "Lead Operator · Demo Workspace",
      signedInAt: new Date().toISOString(),
      mode: "demo",
    };
    window.setTimeout(() => {
      finishSession(demoSession);
      setSubmitting(false);
    }, 180);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password.trim()) {
      setError("Enter both your email and password to sign in.");
      return;
    }

    // If user explicitly entered the offline demo credentials, route locally
    if (trimmedEmail === DEMO_EMAIL && password === DEMO_PASS) {
      handleUseDemo();
      return;
    }

    const base = normalizeServerUrl(serverUrl);
    try {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, base);
    } catch {
      // ignore
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${base}/v1/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: trimmedEmail,
          password,
          totp_code: totpCode.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data?.totp_required) {
          setShowTotp(true);
          setError("Two-factor authentication enabled. Enter your 6-digit Google Authenticator code.");
        } else {
          setError(data?.error || `Sign-in failed (HTTP ${res.status}).`);
        }
        return;
      }

      const profile = data.profile || {};
      finishSession(
        {
          email: profile.email || trimmedEmail,
          name: profile.display_name || trimmedEmail.split("@")[0],
          role:
            profile.role === "super_admin"
              ? "Super Admin · FaiMatrix"
              : profile.organization?.name || "Workspace Operator",
          signedInAt: new Date().toISOString(),
          mode: "server",
        },
        data.token
      );
    } catch {
      setError(
        `Could not reach ${base}. Check your connection or server URL, or click "Use Demo Account" for offline access.`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async () => {
    setError(null);
    setOtpInfo(null);
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Enter a valid email address to receive a 6-digit code.");
      return;
    }
    const base = normalizeServerUrl(serverUrl);
    try {
      localStorage.setItem(SERVER_URL_STORAGE_KEY, base);
    } catch {
      // ignore
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${base}/v1/auth/otp/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || `Could not send OTP (HTTP ${res.status}).`);
        return;
      }
      setOtpSent(true);
      if (data.delivery === "dispatched") {
        setOtpInfo(`6-digit verification code sent to ${trimmedEmail}. Expires in 10 minutes.`);
      } else {
        setOtpInfo("Code generated on server. Configure RESEND_API_KEY on the VPS to dispatch emails.");
      }
    } catch {
      setError(`Could not reach ${base}. Verify the server URL or click "Use Demo Account".`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedEmail = email.trim().toLowerCase();
    const cleanCode = otpCode.trim();
    if (!trimmedEmail || cleanCode.length !== 6) {
      setError("Enter your email and the 6-digit code sent to your inbox.");
      return;
    }
    const base = normalizeServerUrl(serverUrl);
    setSubmitting(true);
    try {
      const res = await fetch(`${base}/v1/auth/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, code: cleanCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Invalid or expired 6-digit code.");
        return;
      }
      if (!data.registered || !data.token) {
        setError("Email verified, but no workspace account exists for this address yet.");
        return;
      }
      const profile = data.profile || {};
      finishSession(
        {
          email: profile.email || trimmedEmail,
          name: profile.display_name || trimmedEmail.split("@")[0],
          role:
            profile.role === "super_admin"
              ? "Super Admin · FaiMatrix"
              : profile.organization?.name || "Workspace Operator",
          signedInAt: new Date().toISOString(),
          mode: "server",
        },
        data.token
      );
    } catch {
      setError(`Could not reach ${base}. Verify your connection and try again.`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ambient-backdrop flex min-h-screen w-full overflow-hidden bg-canvas text-primary lg:gap-4 lg:p-3.5">
      {/* LEFT COLUMN: Photorealistic Hi-Fi Sci-Fi Wallpaper (static rounded card + colored gradient glow) */}
      <div className="relative hidden lg:flex lg:w-[56%] xl:w-[58%]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1.5 rounded-[28px] bg-gradient-to-br from-cyan-400/40 via-indigo-500/35 to-orange-400/40 opacity-80 blur-2xl"
        />
        <section className="relative flex min-h-[calc(100vh-1.75rem)] w-full flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-[#050814] p-10 text-white shadow-[0_24px_64px_-12px_rgba(0,0,0,0.58),0_10px_28px_-6px_rgba(0,0,0,0.38)]">
        {/* Static edge-to-edge photorealistic quantum cryptographic core render */}
        <img
          src={loginScifiHero}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-center"
        />

        {/* Subtle ambient core energy bloom */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45 mix-blend-screen"
          style={{
            background:
              "radial-gradient(circle at 50% 42%, rgba(34,211,238,0.22) 0%, rgba(99,102,241,0.10) 26%, rgba(249,115,22,0.08) 42%, transparent 62%)",
          }}
        />

        {/* Subtle floating volumetric dust motes */}
        <SciFiMotesCanvas />

        {/* Soft bottom vignette for crisp headline contrast */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-[#03060f]/95 via-[#03060f]/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-24 bg-gradient-to-l from-[#03060f]/45 to-transparent"
        />

        {/* Top Brand (clickable link back to landing page) + Live Pill */}
        <div className="relative z-10 flex items-center justify-between">
          <a
            href={DEFAULT_SERVER_URL}
            title="Back to InvariaGate landing page"
            className="group flex items-center gap-2.5 rounded-xl px-1 py-0.5 transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
          >
            <img
              src={brandLogo}
              alt="InvariaGate"
              className="h-9 w-9 select-none object-contain transition group-hover:scale-105"
            />
            <span className="text-sm font-bold tracking-tight text-white group-hover:text-cyan-200 transition">
              InvariaGate
            </span>
          </a>
          <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/10 px-3 py-1 font-mono text-[10px] font-semibold tracking-wider text-cyan-200 backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
            ZERO-TRUST RUNTIME · OFFLINE-SAFE
          </span>
        </div>

        {/* Bottom Sci-Fi Value Proposition + Telemetry Chips */}
        <div className="relative z-10 max-w-xl">
          <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-cyan-300/90">
            Deterministic Agent Control Plane
          </div>
          <h2 className="mt-3 text-4xl font-extrabold leading-[1.08] tracking-[-0.03em] text-white xl:text-5xl">
            Autonomy with{" "}
            <span className="bg-gradient-to-r from-cyan-300 via-indigo-300 to-orange-300 bg-clip-text text-transparent">
              cryptographic proof.
            </span>
          </h2>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300/90">
            Green auto-finishes. Amber parks without jamming your queue. Red blocks cold with
            SHA-256 tamper-evident receipts.
          </p>

          <div className="mt-7 grid grid-cols-3 gap-3">
            {[
              { value: "< 1 ms", label: "Guard Gate" },
              { value: "0.0%", label: "Silent Success" },
              { value: "5-Layer", label: "Future AGI Stack" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-white/12 bg-white/[0.06] px-3.5 py-2.5 backdrop-blur-md"
              >
                <div className="font-mono text-base font-bold text-white">{stat.value}</div>
                <div className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-300/80">
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </div>
        </section>
      </div>

      {/* RIGHT COLUMN: Real Login Card + Small Demo Button */}
      <section className="relative flex min-h-screen w-full flex-1 items-center justify-center p-6 sm:p-10 lg:min-h-[calc(100vh-1.75rem)]">
        <div className="relative w-full max-w-md">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-2 rounded-[26px] bg-gradient-to-br from-cyan-400/20 via-indigo-500/20 to-orange-400/25 opacity-70 blur-2xl"
          />
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.25 }}
            className="glass-surface relative w-full rounded-2xl border border-subtle p-7 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.28),0_6px_18px_-4px_rgba(0,0,0,0.14)]"
          >
          <div className="flex items-center gap-3">
            <img
              src={brandLogo}
              alt="InvariaGate"
              className="h-10 w-10 shrink-0 select-none object-contain"
            />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-primary">Sign in to InvariaGate</h1>
              <p className="text-xs text-muted">Zero-Trust Operations &amp; MCP Workspace</p>
            </div>
          </div>

          {/* Segmented Auth Mode Switch: Password | Email OTP */}
          <div className="mt-5 grid grid-cols-2 rounded-xl border border-subtle bg-canvas p-1">
            <button
              type="button"
              onClick={() => {
                setAuthMode("password");
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                authMode === "password"
                  ? "bg-surface text-primary shadow-sm ring-1 ring-subtle"
                  : "text-muted hover:text-primary"
              }`}
            >
              Password
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode("otp");
                setError(null);
              }}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                authMode === "otp"
                  ? "bg-surface text-primary shadow-sm ring-1 ring-subtle"
                  : "text-muted hover:text-primary"
              }`}
            >
              Email OTP
            </button>
          </div>

          <AnimatePresence mode="wait">
            {authMode === "password" ? (
              <motion.form
                key="password-form"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
                onSubmit={handlePasswordSubmit}
                className="mt-4 space-y-3.5"
              >
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted">Workspace Email</span>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                      placeholder="you@company.com"
                    />
                  </div>
                </label>

                <label className="block space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted">Password</span>
                    <button
                      type="button"
                      onClick={() => setShowTotp((v) => !v)}
                      className="text-[11px] font-medium text-muted transition hover:text-primary"
                    >
                      {showTotp ? "Hide 2FA code" : "Have a 2FA code?"}
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                      placeholder="Enter your password"
                    />
                  </div>
                </label>

                {showTotp && (
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-muted">Google Authenticator (6-digit TOTP)</span>
                    <div className="relative">
                      <Smartphone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        autoComplete="one-time-code"
                        className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 font-mono text-sm tracking-[0.25em] text-primary placeholder:tracking-normal placeholder:text-muted/70 focus:border-accent focus:outline-none"
                        placeholder="000000"
                      />
                    </div>
                  </label>
                )}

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
                  <span>{submitting ? "Signing in..." : "Sign In"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </motion.form>
            ) : (
              <motion.form
                key="otp-form"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
                onSubmit={handleVerifyOtp}
                className="mt-4 space-y-3.5"
              >
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted">Workspace Email</span>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                        placeholder="you@company.com"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleRequestOtp}
                      disabled={submitting}
                      className="shrink-0 rounded-xl border border-subtle bg-surface px-3 py-2 text-xs font-semibold text-primary transition hover:border-accent hover:text-accent disabled:opacity-60"
                    >
                      {otpSent ? "Resend" : "Send Code"}
                    </button>
                  </div>
                </label>

                {otpInfo && (
                  <div className="flex items-start gap-2 rounded-lg border border-verified/30 bg-verified/10 px-3 py-2 text-xs text-verified">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{otpInfo}</span>
                  </div>
                )}

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-muted">6-Digit Email Code</span>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      autoComplete="one-time-code"
                      className="w-full rounded-xl border border-subtle bg-canvas py-2.5 pl-10 pr-3 font-mono text-sm tracking-[0.25em] text-primary placeholder:tracking-normal placeholder:text-muted/70 focus:border-accent focus:outline-none"
                      placeholder="123456"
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
                  <span>{submitting ? "Verifying..." : "Verify & Sign In"}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Divider + Small Secondary Demo Account Button */}
          <div className="mt-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-subtle/70" />
            <span className="text-[10px] font-medium uppercase tracking-wider text-muted">or</span>
            <div className="h-px flex-1 bg-subtle/70" />
          </div>

          <button
            type="button"
            onClick={handleUseDemo}
            disabled={submitting}
            className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-subtle bg-canvas/80 px-3 py-2 text-xs font-medium text-primary transition hover:border-verified/50 hover:bg-verified/10 hover:text-verified disabled:opacity-60"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Use Demo Account</span>
            <span className="ml-1 rounded bg-subtle/60 px-1.5 py-0.5 font-mono text-[9px] text-muted">
              Offline
            </span>
          </button>

          {/* Footer: Subtle Server Endpoint Toggle */}
          <div className="mt-4 border-t border-subtle/70 pt-3">
            <div className="flex items-center justify-between text-[11px] text-muted">
              <button
                type="button"
                onClick={() => setShowServerConfig((v) => !v)}
                className="inline-flex items-center gap-1.5 transition hover:text-primary"
              >
                <Globe className="h-3 w-3" />
                <span className="max-w-[210px] truncate font-mono text-[10px]">
                  {normalizeServerUrl(serverUrl).replace(/^https?:\/\//, "")}
                </span>
              </button>
              <span className="font-mono text-[10px]">Track 04</span>
            </div>

            {showServerConfig && (
              <div className="mt-2.5 flex gap-2">
                <input
                  type="url"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  className="flex-1 rounded-lg border border-subtle bg-canvas px-2.5 py-1.5 font-mono text-[11px] text-primary focus:border-accent focus:outline-none"
                  placeholder={DEFAULT_SERVER_URL}
                />
                <button
                  type="button"
                  onClick={() => setServerUrl("http://127.0.0.1:4200")}
                  className="rounded-lg border border-subtle bg-surface px-2 py-1 text-[10px] font-medium text-muted hover:text-primary"
                >
                  Local
                </button>
              </div>
            )}
          </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
