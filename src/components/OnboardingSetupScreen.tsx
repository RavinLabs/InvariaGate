import { useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Lock,
  ShieldCheck,
  User,
  UserCircle2,
} from "lucide-react";
import brandLogo from "../../assets/logo.svg";
import { api } from "../api";
import {
  DEFAULT_SERVER_URL,
  SERVER_JWT_STORAGE_KEY,
  SERVER_URL_STORAGE_KEY,
  type DemoSession,
} from "./LoginPage";

const ONBOARDING_PREFIX = "ig_onboarding_done_v1:";

export interface OnboardingProfileData {
  accountType: "personal" | "organization";
  organizationName: string;
  useCase: string;
  displayName: string;
  dob: string;
  avatarUrl: string;
  diagnosticsOptIn: boolean;
  completedAt: string;
}

export function isOnboardingDone(session: DemoSession): boolean {
  if (session.mode === "demo") return true;
  try {
    return localStorage.getItem(`${ONBOARDING_PREFIX}${session.email.toLowerCase()}`) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingDone(email: string, data?: OnboardingProfileData): void {
  try {
    const key = email.toLowerCase();
    localStorage.setItem(`${ONBOARDING_PREFIX}${key}`, "1");
    if (data) {
      localStorage.setItem(`ig_profile_meta_v1:${key}`, JSON.stringify(data));
    }
  } catch {
    // ignore storage quota errors
  }
}

interface Props {
  session: DemoSession;
  onComplete: (updatedSession: DemoSession) => void;
  onSignOut: () => void;
}

export function OnboardingSetupScreen({ session, onComplete, onSignOut }: Props) {
  const [accountType, setAccountType] = useState<"personal" | "organization">("personal");
  const [orgName, setOrgName] = useState("");
  const [useCase, setUseCase] = useState("");
  const [displayName, setDisplayName] = useState(session.name || "");
  const [dob, setDob] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [diagnosticsOptIn, setDiagnosticsOptIn] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanName = displayName.trim();
    if (!cleanName) {
      setError("Enter your full name or display name to continue.");
      return;
    }
    if (accountType === "organization" && !orgName.trim()) {
      setError("Enter your organization name.");
      return;
    }

    setSaving(true);
    const serverUrl = (localStorage.getItem(SERVER_URL_STORAGE_KEY) || DEFAULT_SERVER_URL)
      .trim()
      .replace(/\/+$/, "");
    const jwt = sessionStorage.getItem(SERVER_JWT_STORAGE_KEY) || "";

    try {
      // Sync editable profile & GDPR diagnostics opt-in to server if authenticated
      if (jwt) {
        const res = await fetch(`${serverUrl}/v1/profile`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${jwt}`,
          },
          body: JSON.stringify({
            display_name: cleanName,
            avatar_url: avatarUrl.trim() || null,
            diagnostics_opt_in: diagnosticsOptIn,
          }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          // Keep user moving only if server explicitly reports non-blocking error; otherwise warn
          console.warn("Profile PATCH returned", res.status, data.error);
        }
      }

      // Sync GDPR opt-in directly to local Rust diagnostics module when running inside Tauri
      await api
        .diagnosticsSaveConfig(diagnosticsOptIn, `${serverUrl}/v1/failure-reports`)
        .catch(() => {});

      const meta: OnboardingProfileData = {
        accountType,
        organizationName: accountType === "organization" ? orgName.trim() : cleanName,
        useCase: useCase.trim(),
        displayName: cleanName,
        dob: dob.trim(),
        avatarUrl: avatarUrl.trim(),
        diagnosticsOptIn,
        completedAt: new Date().toISOString(),
      };
      markOnboardingDone(session.email, meta);

      onComplete({
        ...session,
        name: cleanName,
        role:
          accountType === "organization"
            ? orgName.trim()
            : session.role || "Personal Workspace",
      });
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ambient-backdrop flex min-h-screen w-full items-center justify-center p-6 text-primary">
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22 }}
        className="glass-surface w-full max-w-2xl rounded-2xl border border-subtle p-7 shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-subtle/70 pb-4">
          <div className="flex items-center gap-3">
            <img src={brandLogo} alt="InvariaGate" className="h-9 w-9 object-contain" />
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-primary">
                Complete Workspace Setup
              </h1>
              <p className="text-xs text-muted">
                Signed in as <span className="font-mono text-primary">{session.email}</span>
              </p>
            </div>
          </div>
          <span className="rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent">
            One-Time Setup
          </span>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* 1. Workspace Type */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">
              1. Who is using InvariaGate?
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setAccountType("personal")}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                  accountType === "personal"
                    ? "border-accent bg-accent/10 text-primary"
                    : "border-subtle bg-canvas text-muted hover:text-primary"
                }`}
              >
                <User className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Personal</div>
                  <div className="text-[11px] opacity-80">Solo builder, researcher, or developer</div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setAccountType("organization")}
                className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                  accountType === "organization"
                    ? "border-accent bg-accent/10 text-primary"
                    : "border-subtle bg-canvas text-muted hover:text-primary"
                }`}
              >
                <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Organization</div>
                  <div className="text-[11px] opacity-80">Company, team, or production ops</div>
                </div>
              </button>
            </div>

            {accountType === "organization" && (
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                    Organization Name <Lock className="h-3 w-3" />
                  </span>
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Acme AI Ops"
                    className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-muted">Primary Use Case</span>
                  <input
                    type="text"
                    value={useCase}
                    onChange={(e) => setUseCase(e.target.value)}
                    placeholder="Support triage, refunds, finance ops"
                    className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 2. Identity Details */}
          <div className="space-y-2.5">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted">
              2. Profile Identity
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-muted">Full / Display Name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                  <Calendar className="h-3 w-3" /> Date of Birth (locked after setup)
                </span>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 text-sm text-primary focus:border-accent focus:outline-none"
                />
              </label>
            </div>

            <div className="flex items-center gap-3">
              {avatarUrl.trim() ? (
                <img
                  src={avatarUrl.trim()}
                  alt="Avatar preview"
                  className="h-10 w-10 shrink-0 rounded-full border border-subtle object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = "none";
                  }}
                />
              ) : (
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-subtle bg-canvas text-muted">
                  <UserCircle2 className="h-5 w-5" />
                </div>
              )}
              <label className="block flex-1 space-y-1">
                <span className="text-[11px] font-medium text-muted">Avatar / Company Logo URL (optional)</span>
                <input
                  type="url"
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.png"
                  className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 text-sm text-primary placeholder:text-muted/70 focus:border-accent focus:outline-none"
                />
              </label>
            </div>
          </div>

          {/* 3. GDPR / EU Diagnostics Opt-In */}
          <div className="rounded-xl border border-subtle bg-canvas p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                  <ShieldCheck className="h-4 w-4 text-verified" />
                  Privacy &amp; GDPR Failure Diagnostics (Opt-In)
                </div>
                <p className="text-[11px] leading-relaxed text-muted">
                  Optional and <strong className="text-primary">OFF by default</strong>. Under GDPR / EU data minimization, if you opt in, InvariaGate sends <strong className="text-primary">only redacted failure metadata</strong> from TrajectDB (failed step tool, error code, latency, OS, app version) to help improve future releases. <strong className="text-primary">Never sends</strong> prompts, customer data, emails, API keys, or database rows. You can turn this off anytime in Settings.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={diagnosticsOptIn}
                onClick={() => setDiagnosticsOptIn((v) => !v)}
                className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
                  diagnosticsOptIn ? "bg-verified" : "bg-subtle"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    diagnosticsOptIn ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-blocked/40 bg-blocked/10 px-3 py-2 text-xs text-blocked">
              {error}
            </div>
          )}

          {/* Footer actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-subtle/70 pt-4">
            <button
              type="button"
              onClick={onSignOut}
              className="text-xs font-medium text-muted transition hover:text-primary"
            >
              Sign out
            </button>

            <div className="flex items-center gap-3">
              <span className="hidden items-center gap-1 text-[11px] text-muted sm:inline-flex">
                <CheckCircle2 className="h-3.5 w-3.5 text-verified" />
                2FA available in Settings &rarr; Profile &amp; 2FA
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
              >
                <span>{saving ? "Saving..." : "Complete Setup & Enter Workspace"}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
