import { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserCircle2
} from "lucide-react";

interface ServerProfile {
  id: string;
  tenant_id: string;
  email: string;
  display_name: string;
  dob?: string | null;
  avatar_url?: string | null;
  role: string;
  totp_enabled: boolean;
  diagnostics_opt_in: boolean;
  organization: {
    name: string;
    account_type: "personal" | "organization";
    use_case: string;
    status: string;
  };
}

interface Props {
  onToast: (kind: "info" | "success" | "error" | "warning", title: string, detail?: string) => void;
}

import {
  DEFAULT_SERVER_URL,
  SERVER_JWT_STORAGE_KEY,
  SERVER_URL_STORAGE_KEY
} from "./LoginPage";

const TOKEN_KEY = SERVER_JWT_STORAGE_KEY;
const URL_KEY = SERVER_URL_STORAGE_KEY;

export function ProfilePanel({ onToast }: Props) {
  const [serverUrl, setServerUrl] = useState(
    () => localStorage.getItem(URL_KEY) || DEFAULT_SERVER_URL
  );
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || "");
  const [profile, setProfile] = useState<ServerProfile | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [busy, setBusy] = useState(false);

  // Auth / Onboarding fields
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [accountType, setAccountType] = useState<"personal" | "organization">("personal");
  const [orgName, setOrgName] = useState("");
  const [useCase, setUseCase] = useState("");
  const [dob, setDob] = useState("");
  const [optIn, setOptIn] = useState(false);

  // Editable Profile fields (DOB & Organization are locked read-only)
  const [editName, setEditName] = useState("");
  const [editAvatar, setEditAvatar] = useState("");
  const [editOptIn, setEditOptIn] = useState(false);

  // TOTP Setup
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [verifyTotp, setVerifyTotp] = useState("");

  const apiCall = async (path: string, opts: RequestInit = {}) => {
    const base = serverUrl.trim().replace(/\/+$/, "");
    localStorage.setItem(URL_KEY, base);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...((opts.headers as Record<string, string>) || {})
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${base}${path}`, { ...opts, headers });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(data.error || `HTTP ${res.status}`));
    return data;
  };

  const syncProfile = (p: ServerProfile) => {
    setProfile(p);
    setEditName(p.display_name);
    setEditAvatar(p.avatar_url || "");
    setEditOptIn(Boolean(p.diagnostics_opt_in));
  };

  useEffect(() => {
    if (!token) return;
    void apiCall("/v1/profile")
      .then((d) => syncProfile(d.profile as ServerProfile))
      .catch(() => {
        setToken("");
        sessionStorage.removeItem(TOKEN_KEY);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const handleLogin = async () => {
    setBusy(true);
    try {
      const d = await apiCall("/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          totp_code: totpCode.trim() || undefined
        })
      });
      const jwt = String(d.token || "");
      sessionStorage.setItem(TOKEN_KEY, jwt);
      setToken(jwt);
      syncProfile(d.profile as ServerProfile);
      setTotpCode("");
      onToast("success", "Signed In", String((d.profile as ServerProfile).email));
    } catch (err) {
      onToast("error", "Sign In Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    setBusy(true);
    try {
      const d = await apiCall("/v1/auth/register", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          display_name: displayName,
          account_type: accountType,
          organization_name: accountType === "organization" ? orgName : displayName,
          use_case: useCase,
          dob: dob || null,
          diagnostics_opt_in: optIn
        })
      });
      const jwt = String(d.token || "");
      sessionStorage.setItem(TOKEN_KEY, jwt);
      setToken(jwt);
      syncProfile(d.profile as ServerProfile);
      onToast("success", "Account Created", "Isolated tenant workspace provisioned.");
    } catch (err) {
      onToast("error", "Registration Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    setBusy(true);
    try {
      const d = await apiCall("/v1/profile", {
        method: "PATCH",
        body: JSON.stringify({
          display_name: editName,
          avatar_url: editAvatar || null,
          diagnostics_opt_in: editOptIn
        })
      });
      syncProfile(d.profile as ServerProfile);
      onToast("success", "Profile Updated", "Name, avatar, and diagnostics consent saved.");
    } catch (err) {
      onToast("error", "Update Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleStartTotp = async () => {
    setBusy(true);
    try {
      const d = await apiCall("/v1/auth/totp/setup", { method: "POST" });
      setTotpSetup({ secret: String(d.secret), otpauth_uri: String(d.otpauth_uri) });
      onToast("info", "TOTP Secret Ready", "Add the key to Google Authenticator and enter the 6-digit code.");
    } catch (err) {
      onToast("error", "2FA Setup Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEnableTotp = async () => {
    setBusy(true);
    try {
      await apiCall("/v1/auth/totp/enable", {
        method: "POST",
        body: JSON.stringify({ code: verifyTotp })
      });
      setTotpSetup(null);
      setVerifyTotp("");
      const d = await apiCall("/v1/profile");
      syncProfile(d.profile as ServerProfile);
      onToast("success", "Google Authenticator Enabled", "6-digit 2FA is now required at login.");
    } catch (err) {
      onToast("error", "Invalid Code", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDisableTotp = async () => {
    setBusy(true);
    try {
      await apiCall("/v1/auth/totp/disable", { method: "POST" });
      const d = await apiCall("/v1/profile");
      syncProfile(d.profile as ServerProfile);
      onToast("info", "2FA Disabled");
    } catch (err) {
      onToast("error", "Disable Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = () => {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken("");
    setProfile(null);
    setTotpSetup(null);
    onToast("info", "Signed Out", "Desktop app continues running 100% locally.");
  };

  return (
    <div className="max-w-2xl space-y-4">
      <div className="rounded-xl border border-subtle bg-canvas p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 font-semibold text-primary">
              <UserCircle2 className="h-4 w-4 text-accent" />
              Optional Cloud Account, Onboarding &amp; 2FA
            </div>
            <p className="mt-0.5 text-[11px] text-muted">
              Desktop app works 100% offline with zero login. Connect to your InvariaGate VPS server only when you want tenant sync, profile management, or Google Authenticator 2FA.
            </p>
          </div>
          {profile && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-elevated px-2.5 py-1 text-[11px] font-medium text-primary hover:border-mismatch"
            >
              <LogOut className="h-3.5 w-3.5" /> Sign Out
            </button>
          )}
        </div>

        <label className="mt-3 block space-y-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
            InvariaGate Server URL
          </span>
          <input
            type="text"
            value={serverUrl}
            onChange={(e) => setServerUrl(e.target.value)}
            placeholder="https://invertia.faimatrix.com"
            className="w-full rounded-lg border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
          />
        </label>
      </div>

      {!profile ? (
        <div className="rounded-xl border border-subtle bg-canvas p-4 space-y-3">
          <div className="inline-flex rounded-xl border border-subtle bg-panel p-0.5 text-xs">
            {(["login", "register"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setAuthMode(m)}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  authMode === m ? "bg-elevated text-primary" : "text-muted hover:text-primary"
                }`}
              >
                {m === "login" ? "Sign In" : "Create Account (Setup)"}
              </button>
            ))}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="rounded-lg border border-subtle bg-panel px-3 py-2 text-xs text-primary"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 8 chars)"
              className="rounded-lg border border-subtle bg-panel px-3 py-2 text-xs text-primary"
            />
          </div>

          {authMode === "login" ? (
            <div className="space-y-2.5">
              <input
                type="text"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="6-digit Google Authenticator code (if enabled)"
                className="w-full rounded-lg border border-subtle bg-panel px-3 py-2 font-mono text-xs text-primary"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleLogin()}
                className="orange-cta rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Sign In
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Full name"
                  className="rounded-lg border border-subtle bg-panel px-3 py-2 text-xs text-primary"
                />
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  title="Date of birth (locked after setup)"
                  className="rounded-lg border border-subtle bg-panel px-3 py-2 text-xs text-primary"
                />
              </div>
              <div className="flex gap-2 text-xs">
                {(["personal", "organization"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setAccountType(t)}
                    className={`rounded-lg border px-3 py-1.5 font-medium ${
                      accountType === t
                        ? "border-accent/50 bg-accent/15 text-accent"
                        : "border-subtle bg-panel text-muted"
                    }`}
                  >
                    {t === "personal" ? "Personal User" : "Organization"}
                  </button>
                ))}
              </div>
              {accountType === "organization" && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    placeholder="Organization name (locked after setup)"
                    className="rounded-lg border border-subtle bg-panel px-3 py-2 text-xs text-primary"
                  />
                  <input
                    type="text"
                    value={useCase}
                    onChange={(e) => setUseCase(e.target.value)}
                    placeholder="Primary use case"
                    className="rounded-lg border border-subtle bg-panel px-3 py-2 text-xs text-primary"
                  />
                </div>
              )}
              <label className="flex items-start gap-2 rounded-lg border border-subtle bg-panel p-2.5 text-[11px] text-muted">
                <input
                  type="checkbox"
                  checked={optIn}
                  onChange={(e) => setOptIn(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <strong className="text-primary">GDPR / EU Opt-In:</strong> Allow sending redacted TrajectDB failure metadata only (zero prompts, emails, API keys, or company DB rows).
                </span>
              </label>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRegister()}
                className="orange-cta rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                Create Isolated Workspace
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Profile Details */}
          <div className="rounded-xl border border-subtle bg-canvas p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name}
                    className="h-10 w-10 rounded-full border border-subtle object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 font-bold text-accent">
                    {profile.display_name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-sm font-semibold text-primary">{profile.display_name}</div>
                  <div className="font-mono text-[10px] text-muted">
                    {profile.email} · {profile.role}
                  </div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-md bg-verified/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-verified">
                <CheckCircle2 className="h-3 w-3" /> {profile.tenant_id}
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Display Name (editable)
                </span>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-lg border border-subtle bg-panel px-3 py-1.5 text-xs text-primary"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Avatar URL (editable)
                </span>
                <input
                  type="text"
                  value={editAvatar}
                  onChange={(e) => setEditAvatar(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-subtle bg-panel px-3 py-1.5 text-xs text-primary"
                />
              </label>
              <div className="rounded-lg border border-subtle bg-panel/60 px-3 py-2 text-xs">
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted">
                  <Lock className="h-3 w-3" /> Date of Birth (locked)
                </div>
                <div className="mt-0.5 font-mono text-primary">{profile.dob || "Not set"}</div>
              </div>
              <div className="rounded-lg border border-subtle bg-panel/60 px-3 py-2 text-xs">
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted">
                  <Lock className="h-3 w-3" /> Organization (locked)
                </div>
                <div className="mt-0.5 font-semibold text-primary">
                  {profile.organization.name} ({profile.organization.account_type})
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-muted">
              <input
                type="checkbox"
                checked={editOptIn}
                onChange={(e) => setEditOptIn(e.target.checked)}
              />
              GDPR/EU Opt-In: Share redacted failure metadata only (zero company DB rows).
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveProfile()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Save Profile
            </button>
          </div>

          {/* Google Authenticator 2FA */}
          <div className="rounded-xl border border-subtle bg-canvas p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <KeyRound className="h-4 w-4 text-accent" />
                Google Authenticator (RFC 6238 TOTP 2FA)
              </div>
              <span
                className={`rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                  profile.totp_enabled
                    ? "bg-verified/15 text-verified"
                    : "bg-elevated text-muted"
                }`}
              >
                {profile.totp_enabled ? "ENABLED" : "OFF"}
              </span>
            </div>

            {profile.totp_enabled ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisableTotp()}
                className="rounded-lg border border-mismatch/40 bg-mismatch/10 px-3 py-1.5 text-xs font-semibold text-mismatch hover:bg-mismatch/20"
              >
                Disable 2FA
              </button>
            ) : !totpSetup ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartTotp()}
                className="rounded-lg border border-accent/40 bg-accent/15 px-3 py-1.5 text-xs font-semibold text-accent hover:bg-accent/25"
              >
                Set Up Google Authenticator
              </button>
            ) : (
              <div className="space-y-2 rounded-lg border border-subtle bg-panel p-3 text-xs">
                <div className="text-muted">Add this secret key manually in Google Authenticator:</div>
                <div className="select-all rounded bg-canvas px-2.5 py-1.5 font-mono font-bold text-primary">
                  {totpSetup.secret}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={verifyTotp}
                    onChange={(e) => setVerifyTotp(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="w-40 rounded-lg border border-subtle bg-canvas px-3 py-1.5 font-mono text-xs text-primary"
                  />
                  <button
                    type="button"
                    disabled={busy || verifyTotp.length !== 6}
                    onClick={() => void handleEnableTotp()}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Verify &amp; Enable
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
