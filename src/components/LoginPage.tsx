import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowRight, Globe, KeyRound, Lock, Mail, Play, ShieldCheck, Smartphone } from "lucide-react";
import brandLogo from "../../assets/logo.svg";

export interface DemoSession {
  email: string;
  name: string;
  role: string;
  signedInAt: string;
  mode?: "demo" | "server";
}

const DEMO_EMAIL = "operator@invariagate.local";
const DEMO_PASS = "invaria-demo-2026";
const DEFAULT_SERVER_URL = "https://invertia.faimatrix.com";
export const SESSION_STORAGE_KEY = "invariagate_session_v1";
export const SERVER_JWT_STORAGE_KEY = "ig_server_jwt_v1";
const SERVER_URL_STORAGE_KEY = "ig_auth_server_url_v1";

type AuthMode = "password" | "otp";

interface Props {
  onLogin: (session: DemoSession) => void;
}

/**
 * Self-contained offline-safe animated sci-fi neural/starfield canvas loop.
 * Runs cleanly at 60fps with zero external assets or network calls.
 */
function SciFiWallpaperCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    interface Particle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      hue: number;
      alpha: number;
    }

    const particles: Particle[] = [];
    const COUNT = 56;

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
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: -0.15 - Math.random() * 0.3,
        r: 1 + Math.random() * 2,
        hue: i % 3 === 0 ? 192 : i % 3 === 1 ? 232 : 24,
        alpha: 0.35 + Math.random() * 0.5,
      });
    }

    const draw = (time: number) => {
      const t = time * 0.001;
      ctx.clearRect(0, 0, width, height);

      // Subtle animated horizon glow sweep
      const glowX = width * (0.5 + Math.sin(t * 0.35) * 0.16);
      const glowY = height * 0.58;
      const rad = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, Math.max(width, height) * 0.52);
      rad.addColorStop(0, "rgba(34, 211, 238, 0.22)");
      rad.addColorStop(0.42, "rgba(99, 102, 241, 0.12)");
      rad.addColorStop(1, "rgba(6, 10, 22, 0)");
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, width, height);

      // Moving perspective sci-fi grid on lower horizon
      const horizonY = height * 0.62;
      const vanishX = width * 0.5;
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.16)";
      ctx.lineWidth = 1;

      const cols = 14;
      for (let i = -cols; i <= cols; i++) {
        const bottomX = vanishX + i * (width / 7);
        ctx.beginPath();
        ctx.moveTo(vanishX, horizonY);
        ctx.lineTo(bottomX, height + 20);
        ctx.stroke();
      }

      const speed = (t * 0.45) % 1;
      const rows = 11;
      for (let r = 0; r < rows; r++) {
        const p = (r + speed) / rows;
        const curve = p * p;
        const y = horizonY + curve * (height - horizonY + 24);
        ctx.strokeStyle = `rgba(99, 102, 241, ${0.06 + curve * 0.22})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Crisp horizon laser line
      const lineGrad = ctx.createLinearGradient(0, horizonY, width, horizonY);
      lineGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
      lineGrad.addColorStop(0.5, "rgba(34, 211, 238, 0.65)");
      lineGrad.addColorStop(1, "rgba(34, 211, 238, 0)");
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      ctx.lineTo(width, horizonY);
      ctx.stroke();
      ctx.restore();

      // Particle constellation + connecting lines
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -12) {
          p.y = height + 12;
          p.x = Math.random() * width;
        }
        if (p.x < -12) p.x = width + 12;
        if (p.x > width + 12) p.x = -12;

        ctx.beginPath();
        ctx.fillStyle = `hsla(${p.hue}, 92%, 70%, ${p.alpha})`;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 11500) {
            const fade = 1 - Math.sqrt(distSq) / 107;
            ctx.strokeStyle = `rgba(94, 234, 212, ${fade * 0.16})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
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
    <div className="flex min-h-screen w-full overflow-hidden bg-canvas text-primary">
      {/* LEFT COLUMN: Dynamic Animated Sci-Fi Tech Wallpaper Loop */}
      <section className="relative hidden min-h-screen flex-col justify-between overflow-hidden bg-[#050814] p-10 text-white lg:flex lg:w-[56%] xl:w-[58%]">
        {/* Animated deep gradient base */}
        <motion.div
          aria-hidden="true"
          animate={{
            backgroundPosition: ["0% 50%", "100% 50%", "0% 50%"],
          }}
          transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 25%, rgba(14,165,233,0.30), transparent 46%), radial-gradient(circle at 82% 72%, rgba(99,102,241,0.34), transparent 50%), radial-gradient(circle at 52% 92%, rgba(249,115,22,0.20), transparent 45%)",
            backgroundSize: "180% 180%",
          }}
        />

        {/* Animated canvas horizon grid + constellation particles */}
        <SciFiWallpaperCanvas />

        {/* Rotating holographic orbital rings */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-[44%] h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 opacity-50"
        >
          <motion.svg
            viewBox="0 0 400 400"
            className="h-full w-full"
            animate={{ rotate: 360 }}
            transition={{ duration: 48, repeat: Infinity, ease: "linear" }}
          >
            <circle
              cx="200"
              cy="200"
              r="182"
              fill="none"
              stroke="rgba(56,189,248,0.26)"
              strokeWidth="1"
              strokeDasharray="6 10"
            />
            <circle
              cx="200"
              cy="200"
              r="142"
              fill="none"
              stroke="rgba(129,140,248,0.32)"
              strokeWidth="1.2"
              strokeDasharray="60 22 14 22"
            />
          </motion.svg>
          <motion.svg
            viewBox="0 0 400 400"
            className="absolute inset-0 h-full w-full"
            animate={{ rotate: -360 }}
            transition={{ duration: 32, repeat: Infinity, ease: "linear" }}
          >
            <circle
              cx="200"
              cy="200"
              r="102"
              fill="none"
              stroke="rgba(249,115,22,0.28)"
              strokeWidth="1.1"
              strokeDasharray="3 9"
            />
            <circle cx="200" cy="98" r="3.5" fill="rgba(56,189,248,0.9)" />
            <circle cx="302" cy="200" r="3" fill="rgba(249,115,22,0.85)" />
          </motion.svg>
        </div>

        {/* Soft bottom vignette for crisp text readability */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040711]/90 via-transparent to-[#040711]/45"
        />

        {/* Top Brand + Live Pill */}
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src={brandLogo}
              alt="InvariaGate"
              className="h-9 w-9 select-none object-contain"
            />
            <span className="text-sm font-bold tracking-tight text-white">InvariaGate</span>
          </div>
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

      {/* RIGHT COLUMN: Real Login Card + Small Demo Button */}
      <section className="ambient-backdrop relative flex min-h-screen w-full flex-1 items-center justify-center p-6 sm:p-10">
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
      </section>
    </div>
  );
}
