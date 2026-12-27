import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  Database,
  Globe,
  HardDrive,
  Loader2,
  Plus,
  Server,
  ShieldCheck,
  Trash2,
  XCircle,
  Zap
} from "lucide-react";
import {
  api,
  type DbConnectionProfile,
  type DbTestResult
} from "../api";
import type { ToastKind } from "./Toast";

interface DatabaseConnectionsPanelProps {
  onToast: (kind: ToastKind, title: string, detail?: string) => void;
}

const DB_FAMILIES = [
  {
    id: "sqlite-file",
    label: "SQLite File",
    badge: "DIRECT R/W",
    color: "text-verified",
    bg: "bg-verified/12 border-verified/25",
    icon: HardDrive,
    placeholder: "C:/data/company_ops.db or /var/data/app.sqlite",
    hint: "Direct local SQLite file inspection & table/row discovery via rusqlite."
  },
  {
    id: "rest",
    label: "HTTP / REST API",
    badge: "LIVE HTTP",
    color: "text-sky-400",
    bg: "bg-sky-500/12 border-sky-500/25",
    icon: Globe,
    placeholder: "https://your-project.supabase.co/rest/v1/orders",
    hint: "Connect Supabase, PostgREST, Hasura, or any internal REST data API with Bearer token."
  },
  {
    id: "postgres",
    label: "PostgreSQL",
    badge: "TCP PROBE",
    color: "text-indigo-400",
    bg: "bg-indigo-500/12 border-indigo-500/25",
    icon: Server,
    placeholder: "postgres://user:pass@db.company.com:5432/prod",
    hint: "Credentials masked in UI. Live TCP reachability probe; use PostgREST/REST adapter for live SQL writes."
  },
  {
    id: "mysql",
    label: "MySQL / MariaDB",
    badge: "TCP PROBE",
    color: "text-amber-400",
    bg: "bg-amber-500/12 border-amber-500/25",
    icon: Database,
    placeholder: "mysql://user:pass@mysql.internal:3306/billing",
    hint: "Credentials masked in UI. Live TCP reachability probe with latency readout."
  },
  {
    id: "mongodb",
    label: "MongoDB",
    badge: "TCP PROBE",
    color: "text-emerald-400",
    bg: "bg-emerald-500/12 border-emerald-500/25",
    icon: Database,
    placeholder: "mongodb://user:pass@cluster.internal:27017/ops",
    hint: "Credentials masked in UI. Live TCP reachability probe for local or Atlas/VPC endpoints."
  },
  {
    id: "redis",
    label: "Redis",
    badge: "TCP PROBE",
    color: "text-rose-400",
    bg: "bg-rose-500/12 border-rose-500/25",
    icon: Zap,
    placeholder: "redis://default:pass@127.0.0.1:6379",
    hint: "Live TCP reachability probe for cache/queue backends."
  }
] as const;

function getFamily(kind: string) {
  if (kind === "sqlite-bundled") {
    return {
      id: "sqlite-bundled",
      label: "Bundled SQLite",
      badge: "SANDBOX",
      color: "text-accent",
      bg: "bg-accent/12 border-accent/25",
      icon: HardDrive,
      placeholder: "",
      hint: "Built-in offline verification database."
    };
  }
  return DB_FAMILIES.find((f) => f.id === kind) ?? DB_FAMILIES[0];
}

export function DatabaseConnectionsPanel({ onToast }: DatabaseConnectionsPanelProps) {
  const [profiles, setProfiles] = useState<DbConnectionProfile[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [kind, setKind] = useState<string>("sqlite-file");
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [secret, setSecret] = useState("");
  const [readOnly, setReadOnly] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [lastResults, setLastResults] = useState<Record<string, DbTestResult>>({});

  const refresh = async () => {
    try {
      const list = await api.listDbConnections();
      setProfiles(list);
    } catch (err) {
      onToast("error", "Failed to load databases", String(err));
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const selectedFamily = getFamily(kind);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !target.trim()) return;
    setSaving(true);
    try {
      const created = await api.saveDbConnection({
        name: name.trim(),
        kind,
        target: target.trim(),
        secret: secret.trim() || null,
        read_only: readOnly,
        notes: notes.trim() || null
      });
      setName("");
      setTarget("");
      setSecret("");
      setNotes("");
      setShowAdd(false);
      await refresh();
      onToast("success", "Connection Saved", `${created.name} (${created.kind})`);
    } catch (err) {
      onToast("error", "Save Failed", String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (id: string, label: string) => {
    setTestingId(id);
    try {
      const res = await api.testDbConnection(id);
      setLastResults((prev) => ({ ...prev, [id]: res }));
      await refresh();
      onToast(
        res.ok ? "success" : "error",
        res.ok ? `Verified: ${label}` : `Failed: ${label}`,
        res.message
      );
    } catch (err) {
      onToast("error", "Connection Test Error", String(err));
    } finally {
      setTestingId(null);
    }
  };

  const handleActivate = async (id: string, label: string) => {
    try {
      await api.setActiveDbConnection(id);
      await refresh();
      onToast("info", "Active Database Updated", label);
    } catch (err) {
      onToast("error", "Failed to switch DB", String(err));
    }
  };

  const handleDelete = async (id: string, label: string) => {
    try {
      await api.deleteDbConnection(id);
      await refresh();
      onToast("warning", "Connection Removed", label);
    } catch (err) {
      onToast("error", "Delete Failed", String(err));
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-primary">Connected Data Sources</h3>
          <p className="mt-0.5 text-[11px] text-muted">
            Connect local SQLite files, REST data APIs (Supabase/PostgREST/Hasura), or probe live Postgres, MySQL, MongoDB, and Redis hosts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="orange-cta flex h-8 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold"
        >
          <Plus className="h-3.5 w-3.5" />
          {showAdd ? "Cancel" : "Add Database"}
        </button>
      </div>

      {/* Add Connection Form */}
      <AnimatePresence initial={false}>
        {showAdd && (
          <motion.form
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16 }}
            onSubmit={(e) => void handleSave(e)}
            className="space-y-3 rounded-2xl border border-accent/35 bg-canvas/80 p-4"
          >
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Database Engine
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {DB_FAMILIES.map((f) => {
                  const Icon = f.icon;
                  const active = kind === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setKind(f.id)}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[11px] font-medium transition ${
                        active
                          ? "border-accent/60 bg-accent/12 text-primary"
                          : "border-subtle bg-panel/60 text-muted hover:border-accent/30 hover:text-primary"
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${f.bg} ${f.color}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="truncate">{f.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[10px] text-muted">{selectedFamily.hint}</p>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Display Name
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Acme Prod Read Replica"
                  required
                  className="w-full rounded-xl border border-subtle bg-panel px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  {kind === "rest" ? "Bearer Token / API Key (optional)" : "Password / Token (optional)"}
                </span>
                <input
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Stored locally, masked in UI"
                  className="w-full rounded-xl border border-subtle bg-panel px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {kind === "sqlite-file"
                  ? "SQLite File Path"
                  : kind === "rest"
                    ? "REST Endpoint URL"
                    : "Connection URI"}
              </span>
              <input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder={selectedFamily.placeholder}
                required
                className="w-full rounded-xl border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                role="switch"
                aria-checked={readOnly}
                onClick={() => setReadOnly((v) => !v)}
                className={`group flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                  readOnly
                    ? "border-emerald-500/35 bg-emerald-500/8 text-primary"
                    : "border-subtle bg-panel/60 text-muted hover:text-primary"
                }`}
              >
                <span
                  className={`relative flex h-5 w-9 shrink-0 items-center rounded-full border p-0.5 transition-colors duration-200 ${
                    readOnly
                      ? "border-emerald-500/60 bg-emerald-500"
                      : "border-subtle bg-elevated"
                  }`}
                >
                  <motion.span
                    layout
                    transition={{ type: "spring", stiffness: 520, damping: 32 }}
                    className={`h-3.5 w-3.5 rounded-full bg-white shadow-sm ${
                      readOnly ? "ml-auto" : "mr-auto"
                    }`}
                  />
                </span>
                <ShieldCheck
                  className={`h-3.5 w-3.5 shrink-0 transition-colors ${
                    readOnly ? "text-emerald-400" : "text-muted"
                  }`}
                />
                <span>Read-Only Safe Mode</span>
              </button>

              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-verified px-4 py-1.5 text-[11px] font-semibold text-canvas transition hover:bg-verified/90 disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Connection"}
              </button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Saved Connections List */}
      <div className="space-y-2.5">
        {profiles.map((p) => {
          const fam = getFamily(p.kind);
          const Icon = fam.icon;
          const res = lastResults[p.id];
          const isTesting = testingId === p.id;
          return (
            <div
              key={p.id}
              className={`rounded-2xl border p-3.5 transition ${
                p.active
                  ? "border-accent/45 bg-accent/5"
                  : "border-subtle bg-canvas/70 hover:border-subtle"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${fam.bg} ${fam.color}`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-primary">{p.name}</span>
                      <span className="rounded-md border border-subtle bg-panel px-1.5 py-0.5 font-mono text-[9px] uppercase text-muted">
                        {fam.badge}
                      </span>
                      {p.active && (
                        <span className="rounded-md border border-verified/40 bg-verified/15 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-verified">
                          ACTIVE
                        </span>
                      )}
                      {p.read_only && (
                        <span className="rounded-md border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 font-mono text-[9px] text-sky-400">
                          READ-ONLY
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-muted">
                      {p.target}
                    </div>
                    {p.notes && (
                      <div className="mt-0.5 text-[10px] text-muted/80">{p.notes}</div>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isTesting}
                    onClick={() => void handleTest(p.id, p.name)}
                    className="flex h-7 items-center gap-1 rounded-xl border border-subtle bg-panel px-2.5 text-[11px] font-medium text-primary transition hover:border-accent/50 disabled:opacity-50"
                  >
                    {isTesting ? (
                      <Loader2 className="h-3 w-3 animate-spin text-accent" />
                    ) : (
                      <Zap className="h-3 w-3 text-accent" />
                    )}
                    Test
                  </button>
                  {!p.active && (
                    <button
                      type="button"
                      onClick={() => void handleActivate(p.id, p.name)}
                      className="flex h-7 items-center rounded-xl border border-verified/35 bg-verified/12 px-2.5 text-[11px] font-medium text-verified transition hover:bg-verified/20"
                    >
                      Set Active
                    </button>
                  )}
                  {p.id !== "bundled-sqlite" && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(p.id, p.name)}
                      aria-label={`Delete ${p.name}`}
                      className="flex h-7 w-7 items-center justify-center rounded-xl border border-subtle bg-panel text-muted transition hover:border-mismatch/40 hover:text-mismatch"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Live Test Output */}
              {res && (
                <div
                  className={`mt-2.5 rounded-xl border p-2.5 text-[11px] ${
                    res.ok
                      ? "border-verified/30 bg-verified/8 text-primary"
                      : "border-mismatch/35 bg-mismatch/8 text-mismatch"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-medium">
                    {res.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-mismatch" />
                    )}
                    <span>{res.message}</span>
                  </div>
                  {res.tables.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {res.tables.map((t) => (
                        <span
                          key={t.name}
                          className="rounded-lg border border-subtle bg-panel px-2 py-0.5 font-mono text-[10px] text-primary"
                        >
                          {t.name} <span className="text-muted">({t.row_count})</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Honest Architecture Note */}
      <div className="rounded-2xl border border-subtle bg-elevated/40 p-3 text-[11px] text-muted">
        <strong className="text-primary">Honest driver note:</strong> Local/external <strong className="text-verified">SQLite</strong> files run direct <code className="font-mono">rusqlite</code> table &amp; row discovery; <strong className="text-sky-400">HTTP / REST</strong> targets run real <code className="font-mono">GET</code> health checks. <strong className="text-primary">PostgreSQL, MySQL, MongoDB, and Redis</strong> run live TCP reachability probes with masked credentials (for direct production SQL mutations, point via PostgREST/Hasura/REST adapter or deploy the server-side proxy).
      </div>
    </div>
  );
}
