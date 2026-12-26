import { useEffect, useMemo, useState } from "react";
import { Activity, Eye, EyeOff, Globe, KeyRound, Link2, Unlink } from "lucide-react";
import { api } from "../api";

interface ProviderFamily {
  id: string;
  name: string;
  badge: string;
  defaultUrl: string;
  authProtocol: string;
  modelsDevKey?: string;
}

const PROVIDER_FAMILIES: ProviderFamily[] = [
  { id: "nvidia-nim", name: "NVIDIA NIM", badge: "NVIDIA-NIM", defaultUrl: "https://integrate.api.nvidia.com/v1", authProtocol: "API Key", modelsDevKey: "nvidia" },
  { id: "openai", name: "OpenAI API", badge: "OPENAI", defaultUrl: "https://api.openai.com/v1", authProtocol: "API Key", modelsDevKey: "openai" },
  { id: "anthropic", name: "Anthropic", badge: "ANTHROPIC", defaultUrl: "https://api.anthropic.com/v1", authProtocol: "API Key", modelsDevKey: "anthropic" },
  { id: "google", name: "Google Gemini", badge: "GOOGLE", defaultUrl: "https://generativelanguage.googleapis.com/v1beta/openai", authProtocol: "API Key", modelsDevKey: "google" },
  { id: "deepseek", name: "DeepSeek", badge: "DEEPSEEK", defaultUrl: "https://api.deepseek.com/v1", authProtocol: "API Key", modelsDevKey: "deepseek" },
  { id: "groq", name: "Groq", badge: "GROQ", defaultUrl: "https://api.groq.com/openai/v1", authProtocol: "API Key", modelsDevKey: "groq" },
  { id: "mistral", name: "Mistral AI", badge: "MISTRAL", defaultUrl: "https://api.mistral.ai/v1", authProtocol: "API Key", modelsDevKey: "mistral" },
  { id: "openrouter", name: "OpenRouter", badge: "OPENROUTER", defaultUrl: "https://openrouter.ai/api/v1", authProtocol: "API Key", modelsDevKey: "openrouter" },
  { id: "moonshot", name: "Moonshot AI (Kimi)", badge: "MOONSHOT", defaultUrl: "https://api.moonshot.cn/v1", authProtocol: "API Key", modelsDevKey: "moonshotai" },
  { id: "ollama", name: "Ollama", badge: "DESKTOP LOCAL", defaultUrl: "http://127.0.0.1:11434/v1", authProtocol: "No Auth (Local)" },
  { id: "lmstudio", name: "LM Studio", badge: "DESKTOP LOCAL", defaultUrl: "http://127.0.0.1:1234/v1", authProtocol: "No Auth (Local)" },
  { id: "custom", name: "OpenAI-Compatible", badge: "CUSTOM", defaultUrl: "https://api.example.com/v1", authProtocol: "API Key" }
];

interface ProviderSetupPanelProps {
  onToast: (kind: "success" | "warning" | "error" | "info", title: string, detail?: string) => void;
  onSaveKey: (familyId: string, apiKey: string, model: string) => Promise<void>;
}

function maskSecret(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "••••";
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

export function ProviderSetupPanel({ onToast, onSaveKey }: ProviderSetupPanelProps) {
  const [selectedId, setSelectedId] = useState("nvidia-nim");
  const [authProtocol, setAuthProtocol] = useState("API Key");
  const [runtimeUrl, setRuntimeUrl] = useState("https://integrate.api.nvidia.com/v1");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [savedSecrets, setSavedSecrets] = useState<Record<string, string>>({});
  const [selectedModel, setSelectedModel] = useState("");
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [modelsDevCatalog, setModelsDevCatalog] = useState<Record<string, unknown> | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<"idle" | "loading" | "loaded" | "error">("idle");
  const [pingStatus, setPingStatus] = useState<{
    label: string;
    detail: string;
    ok: boolean | null;
  }>({ label: "Unknown", detail: "Last runtime check.", ok: null });
  const [busy, setBusy] = useState(false);

  const family = useMemo(
    () => PROVIDER_FAMILIES.find((f) => f.id === selectedId) ?? PROVIDER_FAMILIES[0],
    [selectedId]
  );

  // Load live models.dev catalog once via Rust backend (no CORS issues)
  useEffect(() => {
    setCatalogStatus("loading");
    api
      .fetchModelsDev()
      .then((catalog) => {
        setModelsDevCatalog(catalog);
        setCatalogStatus("loaded");
      })
      .catch(() => {
        setCatalogStatus("error");
      });
  }, []);

  // Switch provider family fields cleanly
  useEffect(() => {
    setRuntimeUrl(family.defaultUrl);
    setAuthProtocol(family.authProtocol);
    setApiKey(savedSecrets[family.id] ?? "");
    setPingStatus({ label: "Unknown", detail: "Last runtime check.", ok: null });

    // Extract live models for this family from models.dev catalog
    if (modelsDevCatalog && family.modelsDevKey) {
      const entry = modelsDevCatalog[family.modelsDevKey] as
        | { models?: Record<string, { id?: string }> }
        | undefined;
      const list = entry?.models ? Object.keys(entry.models) : [];
      setDiscoveredModels(list);
      setSelectedModel(list[0] ?? "");
    } else {
      setDiscoveredModels([]);
      setSelectedModel("");
    }
  }, [family, modelsDevCatalog]);

  const handlePing = async () => {
    setBusy(true);
    try {
      const res = await api.testProviderPing(runtimeUrl, apiKey || undefined);
      if (res.models.length > 0) {
        setDiscoveredModels(res.models);
        if (!selectedModel) setSelectedModel(res.models[0]);
      }
      setPingStatus({
        label: res.ok ? `Healthy (${res.latency_ms}ms)` : `HTTP ${res.status_code}`,
        detail: `${res.models.length} models returned`,
        ok: res.ok
      });
      onToast(
        res.ok ? "success" : "warning",
        res.ok ? "Provider Ping OK" : `Ping HTTP ${res.status_code}`,
        `${family.name} · ${res.latency_ms}ms`
      );
    } catch (err) {
      setPingStatus({ label: "Unreachable", detail: String(err), ok: false });
      onToast("error", "Ping Failed", String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleTerminate = () => {
    setApiKey("");
    setSavedSecrets((prev) => {
      const next = { ...prev };
      delete next[family.id];
      return next;
    });
    setPingStatus({ label: "Disconnected", detail: "Session secret cleared.", ok: null });
    onToast("warning", `${family.name} Disconnected`);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      if (apiKey.trim()) {
        setSavedSecrets((prev) => ({ ...prev, [family.id]: apiKey.trim() }));
      }
      await onSaveKey(family.id, apiKey.trim(), selectedModel);
      onToast("success", "Connectivity Updated", `${family.name}${selectedModel ? ` · ${selectedModel}` : ""}`);
    } finally {
      setBusy(false);
    }
  };

  const visibleChips = discoveredModels.slice(0, 14);
  const overflowCount = Math.max(0, discoveredModels.length - visibleChips.length);

  return (
    <div className="flex h-full gap-4">
      {/* Left Family List */}
      <div className="flex w-56 shrink-0 flex-col rounded-2xl border border-subtle bg-canvas/70 p-2.5">
        <div className="mb-2 px-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">
          Select Family
        </div>
        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {PROVIDER_FAMILIES.map((f) => {
            const active = f.id === selectedId;
            return (
              <button
                key={f.id}
                onClick={() => setSelectedId(f.id)}
                className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? "border-accent/60 bg-elevated text-primary shadow-sm"
                    : "border-transparent text-muted hover:bg-elevated/60 hover:text-primary"
                }`}
              >
                <div className="truncate text-xs font-semibold text-primary">{f.name}</div>
                <div className="mt-0.5 font-mono text-[9px] uppercase tracking-wider text-muted">
                  {f.badge}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Chat Setup Pane */}
      <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto pr-1">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Chat Setup
          </div>
          <h3 className="mt-0.5 text-xl font-bold tracking-tight text-primary">
            {family.name}
          </h3>
          <p className="mt-0.5 text-[11px] text-muted">
            Connect this chat provider, enter the API key, then link it.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Authentication Protocol
            </span>
            <select
              value={authProtocol}
              onChange={(e) => setAuthProtocol(e.target.value)}
              className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 text-xs text-primary outline-none focus:border-accent"
            >
              <option>API Key</option>
              <option>Bearer Token</option>
              <option>No Auth (Local)</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              API / Runtime URL
            </span>
            <div className="relative flex items-center">
              <input
                value={runtimeUrl}
                onChange={(e) => setRuntimeUrl(e.target.value)}
                className="w-full rounded-xl border border-subtle bg-canvas py-2 pl-3 pr-8 font-mono text-[11px] text-primary outline-none focus:border-accent"
              />
              <Globe className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-muted" />
            </div>
          </label>
        </div>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Security Token / Secret (API Key)
          </span>
          <div className="relative flex items-center">
            <KeyRound className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted" />
            <input
              type={showKey ? "text" : "password"}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Paste API key or token..."
              className="w-full rounded-xl border border-subtle bg-canvas py-2 pl-9 pr-9 font-mono text-xs text-primary outline-none focus:border-accent"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              className="absolute right-2.5 text-muted hover:text-primary"
              aria-label="Toggle secret visibility"
            >
              {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
          {savedSecrets[family.id] && (
            <div className="font-mono text-[10px] text-muted">
              Saved secret: {maskSecret(savedSecrets[family.id])}
            </div>
          )}
        </label>

        <label className="space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Chat Model
          </span>
          <input
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            placeholder={
              catalogStatus === "loading"
                ? "Loading live models.dev catalog..."
                : "Select a discovered chip below or enter model ID"
            }
            className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary outline-none focus:border-accent"
          />
        </label>

        {/* Live Model Discovery from models.dev / ping */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Model Discovery (models.dev)
            </span>
            <span className="rounded-full border border-verified/40 bg-verified/10 px-2.5 py-0.5 font-mono text-[10px] text-verified">
              {catalogStatus === "loading"
                ? "LOADING..."
                : `${discoveredModels.length} MODELS FOUND`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-subtle bg-canvas/60 p-2.5">
            {visibleChips.length === 0 ? (
              <span className="text-[11px] text-muted">
                {catalogStatus === "error"
                  ? "models.dev unreachable offline. Click Test Ping to query endpoint directly."
                  : "Click Test Ping to discover live models from this runtime."}
              </span>
            ) : (
              <>
                {visibleChips.map((m) => (
                  <button
                    key={m}
                    onClick={() => setSelectedModel(m)}
                    className={`rounded-lg border px-2 py-1 font-mono text-[10px] transition ${
                      selectedModel === m
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-subtle bg-panel text-primary/85 hover:border-accent/50"
                    }`}
                  >
                    {m}
                  </button>
                ))}
                {overflowCount > 0 && (
                  <span className="px-2 py-1 font-mono text-[10px] text-muted">
                    +{overflowCount} more
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {/* 3 Status Summary Cards */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="glass-card rounded-xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Current Target
            </div>
            <div className="mt-1 truncate font-mono text-[11px] font-semibold text-primary">
              {selectedModel || "Unselected"}
            </div>
            <div className="mt-0.5 text-[10px] text-muted">Hosted chat runtime</div>
          </div>
          <div className="glass-card rounded-xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Runtime URL
            </div>
            <div className="mt-1 truncate font-mono text-[11px] font-semibold text-primary">
              {runtimeUrl}
            </div>
          </div>
          <div className="glass-card rounded-xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Status
            </div>
            <div
              className={`mt-1 flex items-center gap-1.5 text-[11px] font-semibold ${
                pingStatus.ok === true
                  ? "text-verified"
                  : pingStatus.ok === false
                    ? "text-mismatch"
                    : "text-blocked"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  pingStatus.ok === true
                    ? "bg-verified"
                    : pingStatus.ok === false
                      ? "bg-mismatch"
                      : "bg-blocked"
                }`}
              />
              {pingStatus.label}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-muted">{pingStatus.detail}</div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="mt-auto flex items-center justify-between border-t border-subtle pt-3">
          <button
            onClick={() => void handlePing()}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary hover:bg-elevated disabled:opacity-50"
          >
            <Activity className="h-3.5 w-3.5" /> Test Ping
          </button>
          <button
            onClick={handleTerminate}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-mismatch hover:bg-mismatch/10 disabled:opacity-50"
          >
            <Unlink className="h-3.5 w-3.5" /> Terminate
          </button>
          <button
            onClick={() => void handleSave()}
            disabled={busy}
            className="orange-cta flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <Link2 className="h-3.5 w-3.5" /> Update Connectivity
          </button>
        </div>
      </div>
    </div>
  );
}
