import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Headphones,
  Loader2,
  Plus,
  ShoppingBag,
  Trash2,
  XCircle,
  Zap
} from "lucide-react";
import {
  api,
  type IntegrationProfile,
  type IntegrationTestResult,
  type TenantPolicyVerdict,
  type TenantRecord,
  type TenantSnapshot
} from "../api";
import type { ToastKind } from "./Toast";

interface IntegrationsPanelProps {
  onToast: (kind: ToastKind, title: string, detail?: string) => void;
}

const PROVIDERS = [
  {
    id: "stripe",
    label: "Stripe",
    color: "text-indigo-400",
    bg: "bg-indigo-500/12 border-indigo-500/25",
    icon: CreditCard,
    endpointLabel: "API Host",
    placeholder: "api.stripe.com",
    secretPlaceholder: "sk_test_... or sk_live_..."
  },
  {
    id: "zendesk",
    label: "Zendesk",
    color: "text-emerald-400",
    bg: "bg-emerald-500/12 border-emerald-500/25",
    icon: Headphones,
    endpointLabel: "Subdomain",
    placeholder: "yourcompany.zendesk.com",
    secretPlaceholder: "API token (with agent email)"
  },
  {
    id: "shopify",
    label: "Shopify",
    color: "text-amber-400",
    bg: "bg-amber-500/12 border-amber-500/25",
    icon: ShoppingBag,
    endpointLabel: "Shop Domain",
    placeholder: "yourstore.myshopify.com",
    secretPlaceholder: "shpat_..."
  }
] as const;

export function IntegrationsPanel({ onToast }: IntegrationsPanelProps) {
  const [tenants, setTenants] = useState<TenantRecord[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState("finpay");
  const [snapshot, setSnapshot] = useState<TenantSnapshot | null>(null);
  const [policyCheck, setPolicyCheck] = useState<TenantPolicyVerdict | null>(null);

  const [items, setItems] = useState<IntegrationProfile[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [kind, setKind] = useState("stripe");
  const [label, setLabel] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, IntegrationTestResult>>({});

  const refresh = async () => {
    try {
      const [tList, iList] = await Promise.all([api.listTenants(), api.listIntegrations()]);
      setTenants(tList);
      setItems(iList);
      if (tList.length > 0) {
        const active = tList.some((t) => t.id === selectedTenantId) ? selectedTenantId : tList[0].id;
        setSelectedTenantId(active);
        const snap = await api.getTenantSnapshot(active);
        setSnapshot(snap);
      }
    } catch {
      // ignore outside Tauri
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const pickTenant = async (tid: string) => {
    setSelectedTenantId(tid);
    setPolicyCheck(null);
    try {
      const snap = await api.getTenantSnapshot(tid);
      setSnapshot(snap);
    } catch (err) {
      onToast("error", "Tenant Load Failed", String(err));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.saveIntegration({
        kind,
        label: label.trim(),
        endpoint: endpoint.trim(),
        email: email.trim() || null,
        secret: secret.trim() || null
      });
      setLabel("");
      setEndpoint("");
      setEmail("");
      setSecret("");
      setShowAdd(false);
      await refresh();
      onToast("success", "Integration Saved", kind.toUpperCase());
    } catch (err) {
      onToast("error", "Save Failed", String(err));
    }
  };

  const handleTest = async (id: string, name: string) => {
    setTestingId(id);
    try {
      const res = await api.testIntegration(id);
      setTestResults((prev) => ({ ...prev, [id]: res }));
      await refresh();
      onToast(res.ok ? "success" : "error", `${name}: ${res.ok ? "Connected" : "Failed"}`, res.message);
    } catch (err) {
      onToast("error", "Test Error", String(err));
    } finally {
      setTestingId(null);
    }
  };

  const activeMeta = PROVIDERS.find((p) => p.id === kind) ?? PROVIDERS[0];

  return (
    <div className="space-y-5">
      {/* Section A: Multi-Company Tenant Isolation & Policy Caps */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-accent" />
          <h3 className="text-xs font-semibold text-primary">
            Multi-Company Tenant Database (Isolated SQLite Schema)
          </h3>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tenants.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => void pickTenant(t.id)}
              className={`rounded-xl border px-3 py-1.5 text-[11px] font-medium transition ${
                selectedTenantId === t.id
                  ? "border-accent/50 bg-accent/12 text-primary"
                  : "border-subtle bg-canvas/70 text-muted hover:text-primary"
              }`}
            >
              <span>{t.name}</span>
              <span className="ml-1.5 font-mono text-[10px] text-accent">
                cap ${(t.auto_credit_cap_cents / 100).toFixed(0)}
              </span>
            </button>
          ))}
        </div>

        {snapshot && (
          <div className="grid grid-cols-1 gap-2 rounded-2xl border border-subtle bg-canvas/70 p-3 lg:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Customers ({snapshot.customers.length})
              </div>
              <div className="space-y-1">
                {snapshot.customers.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-xl border border-subtle/70 bg-panel/80 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-primary">{c.full_name}</div>
                      <div className="truncate font-mono text-[9px] text-muted">
                        {c.email} · #{c.identity_checksum.slice(0, 6)}
                      </div>
                    </div>
                    <span className="ml-2 shrink-0 rounded-md border border-subtle bg-elevated px-1.5 py-0.5 font-mono text-[9px] uppercase text-muted">
                      {c.tier}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Invoices &amp; Duplicate Check ({snapshot.invoices.length})
              </div>
              <div className="space-y-1">
                {snapshot.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-subtle/70 bg-panel/80 px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-[10px] text-primary">
                        <span>{inv.id}</span>
                        {inv.duplicate_of_invoice_id && (
                          <span className="rounded bg-amber-500/15 px-1 text-[9px] text-amber-400">
                            DUP
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[9px] text-muted">
                        ${(inv.amount_cents / 100).toFixed(2)} {inv.currency} · {inv.payment_intent_id}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void api
                          .evaluateTenantCreditPolicy(inv.tenant_id, inv.id, inv.amount_cents)
                          .then(setPolicyCheck)
                      }
                      className="shrink-0 rounded-lg border border-subtle bg-elevated px-2 py-0.5 text-[10px] font-medium text-primary hover:border-accent/50"
                    >
                      Check $
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {policyCheck && (
              <div
                className={`col-span-full rounded-xl border p-2.5 text-[11px] ${
                  policyCheck.allowed
                    ? "border-verified/35 bg-verified/8 text-primary"
                    : "border-mismatch/35 bg-mismatch/8 text-mismatch"
                }`}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  {policyCheck.allowed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-verified" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-mismatch" />
                  )}
                  <span>{policyCheck.rule_id}</span>
                  <span className="font-mono text-[9px] text-muted">
                    #{policyCheck.receipt_sha256.slice(0, 8)}
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] opacity-90">{policyCheck.reason}</div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section B: Stripe / Zendesk / Shopify Live REST Connectors */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-primary">
              SaaS Connectors (Stripe, Zendesk, Shopify)
            </h3>
            <p className="text-[11px] text-muted">
              Real HTTPS API health &amp; auth checks with masked keys (stored locally only).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="orange-cta flex h-7 items-center gap-1.5 rounded-xl px-3 text-[11px] font-semibold"
          >
            <Plus className="h-3.5 w-3.5" /> {showAdd ? "Cancel" : "Add Connector"}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {showAdd && (
            <motion.form
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              onSubmit={(e) => void handleSave(e)}
              className="space-y-2.5 rounded-2xl border border-accent/35 bg-canvas/80 p-3.5"
            >
              <div className="flex gap-1.5">
                {PROVIDERS.map((p) => {
                  const Icon = p.icon;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setKind(p.id)}
                      className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[11px] font-medium transition ${
                        kind === p.id
                          ? "border-accent/60 bg-accent/12 text-primary"
                          : "border-subtle bg-panel text-muted hover:text-primary"
                      }`}
                    >
                      <Icon className={`h-3.5 w-3.5 ${p.color}`} />
                      {p.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                  placeholder="Label (e.g. FinPay Stripe Test)"
                  className="rounded-xl border border-subtle bg-panel px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
                />
                <input
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  placeholder={activeMeta.placeholder}
                  className="rounded-xl border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
                />
                {kind === "zendesk" && (
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Agent email (Zendesk Basic auth)"
                    className="rounded-xl border border-subtle bg-panel px-3 py-1.5 text-xs text-primary outline-none focus:border-accent"
                  />
                )}
                <input
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={activeMeta.secretPlaceholder}
                  className="rounded-xl border border-subtle bg-panel px-3 py-1.5 font-mono text-[11px] text-primary outline-none focus:border-accent"
                />
              </div>
              <button
                type="submit"
                className="rounded-xl bg-verified px-4 py-1.5 text-[11px] font-semibold text-canvas"
              >
                Save Connector
              </button>
            </motion.form>
          )}
        </AnimatePresence>

        <div className="space-y-2">
          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-subtle bg-canvas/40 px-3 py-4 text-center text-[11px] text-muted">
              No SaaS connectors added yet. Click &ldquo;Add Connector&rdquo; to connect Stripe, Zendesk, or Shopify.
            </div>
          ) : (
            items.map((item) => {
              const meta = PROVIDERS.find((p) => p.id === item.kind) ?? PROVIDERS[0];
              const Icon = meta.icon;
              const res = testResults[item.id];
              return (
                <div key={item.id} className="rounded-2xl border border-subtle bg-canvas/70 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${meta.bg} ${meta.color}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-primary">{item.label}</div>
                        <div className="truncate font-mono text-[10px] text-muted">
                          {item.kind.toUpperCase()} · {item.endpoint}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={testingId === item.id}
                        onClick={() => void handleTest(item.id, item.label)}
                        className="flex h-7 items-center gap-1 rounded-xl border border-subtle bg-panel px-2.5 text-[11px] font-medium text-primary hover:border-accent/50 disabled:opacity-50"
                      >
                        {testingId === item.id ? (
                          <Loader2 className="h-3 w-3 animate-spin text-accent" />
                        ) : (
                          <Zap className="h-3 w-3 text-accent" />
                        )}
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void api.deleteIntegration(item.id).then(() => refresh())
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-xl border border-subtle bg-panel text-muted hover:text-mismatch"
                        aria-label={`Delete ${item.label}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  {res && (
                    <div
                      className={`mt-2 rounded-xl border px-2.5 py-1.5 text-[10px] font-medium ${
                        res.ok
                          ? "border-verified/30 bg-verified/8 text-verified"
                          : "border-mismatch/30 bg-mismatch/8 text-mismatch"
                      }`}
                    >
                      {res.message}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
