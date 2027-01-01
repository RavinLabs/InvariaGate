import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Link2,
  LogIn,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Terminal,
  Unlink,
  X
} from "lucide-react";
import { api } from "../api";

interface ProviderFamily {
  id: string;
  name: string;
  badge: string;
  defaultUrl: string;
  authProtocol: string;
  modelsDevKey?: string;
  isLocal?: boolean;
  isCli?: boolean;
  cliCommand?: string;
  supportsChatGptLogin?: boolean;
}

interface DiscoveredModel {
  id: string;
  name?: string;
  context?: string;
  capability?: string;
}

interface DetectedCliInfo {
  id: string;
  name: string;
  command: string;
  installed: boolean;
  path: string | null;
  version: string | null;
  models: string[];
  auth_hint: string;
}

export interface SavedProviderEntry {
  id: string;
  name: string;
  badge: string;
  runtimeUrl: string;
  authProtocol: string;
  selectedModel: string;
  secretMask: string;
  isLocal?: boolean;
  isCli?: boolean;
  cliCommand?: string;
  models?: string[];
  status: "unchecked" | "connected" | "failed";
  statusLabel: string;
  statusDetail: string;
}

export const INVENTORY_STORAGE_KEY = "invariagate:provider-inventory";

export function loadInventory(): SavedProviderEntry[] {
  try {
    const raw = window.localStorage.getItem(INVENTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveInventory(entries: SavedProviderEntry[]) {
  try {
    window.localStorage.setItem(INVENTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

const PROVIDER_FAMILIES: ProviderFamily[] = [
  { id: "opencode-cli", name: "OpenCode CLI", badge: "LOCAL CLI", defaultUrl: "cli://opencode", authProtocol: "Local CLI (No API Key)", isLocal: true, isCli: true, cliCommand: "opencode" },
  { id: "codex-cli", name: "Codex CLI (ChatGPT)", badge: "CHATGPT CLI", defaultUrl: "cli://codex", authProtocol: "ChatGPT Account / CLI", isLocal: true, isCli: true, cliCommand: "codex", supportsChatGptLogin: true },
  { id: "custom-cli", name: "Custom CLI", badge: "ANY CLI", defaultUrl: "cli://custom", authProtocol: "Local CLI (No API Key)", isLocal: true, isCli: true, cliCommand: "" },
  { id: "nvidia-nim", name: "NVIDIA NIM", badge: "NVIDIA-NIM", defaultUrl: "https://integrate.api.nvidia.com/v1", authProtocol: "API Key", modelsDevKey: "nvidia" },
  { id: "openai", name: "OpenAI API", badge: "OPENAI", defaultUrl: "https://api.openai.com/v1", authProtocol: "API Key", modelsDevKey: "openai" },
  { id: "anthropic", name: "Anthropic", badge: "ANTHROPIC", defaultUrl: "https://api.anthropic.com/v1", authProtocol: "API Key", modelsDevKey: "anthropic" },
  { id: "google", name: "Google Gemini", badge: "GOOGLE", defaultUrl: "https://generativelanguage.googleapis.com/v1beta/openai", authProtocol: "API Key", modelsDevKey: "google" },
  { id: "deepseek", name: "DeepSeek", badge: "DEEPSEEK", defaultUrl: "https://api.deepseek.com/v1", authProtocol: "API Key", modelsDevKey: "deepseek" },
  { id: "groq", name: "Groq", badge: "GROQ", defaultUrl: "https://api.groq.com/openai/v1", authProtocol: "API Key", modelsDevKey: "groq" },
  { id: "mistral", name: "Mistral AI", badge: "MISTRAL", defaultUrl: "https://api.mistral.ai/v1", authProtocol: "API Key", modelsDevKey: "mistral" },
  { id: "openrouter", name: "OpenRouter", badge: "OPENROUTER", defaultUrl: "https://openrouter.ai/api/v1", authProtocol: "API Key", modelsDevKey: "openrouter" },
  { id: "moonshot", name: "Moonshot AI (Kimi)", badge: "MOONSHOT", defaultUrl: "https://api.moonshot.cn/v1", authProtocol: "API Key", modelsDevKey: "moonshotai" },
  { id: "ollama", name: "Ollama", badge: "DESKTOP LOCAL", defaultUrl: "http://127.0.0.1:11434/v1", authProtocol: "No Auth (Local)", isLocal: true },
  { id: "lmstudio", name: "LM Studio", badge: "DESKTOP LOCAL", defaultUrl: "http://127.0.0.1:1234/v1", authProtocol: "No Auth (Local)", isLocal: true },
  { id: "custom", name: "OpenAI-Compatible", badge: "CUSTOM", defaultUrl: "https://api.example.com/v1", authProtocol: "API Key" }
];

interface ProviderSetupPanelProps {
  onToast: (kind: "success" | "warning" | "error" | "info", title: string, detail?: string) => void;
  onSaveKey: (familyId: string, apiKey: string, model: string) => Promise<void>;
  onInventoryChange?: (entries: SavedProviderEntry[]) => void;
}

function maskSecret(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "••••";
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

function formatCtx(tokens?: number): string | undefined {
  if (!tokens || !Number.isFinite(tokens)) return undefined;
  return `${Math.round(tokens / 1000)}k`;
}

export function ProviderSetupPanel({ onToast, onSaveKey, onInventoryChange }: ProviderSetupPanelProps) {
  const [inventory, setInventory] = useState<SavedProviderEntry[]>(() => loadInventory());
  const [navMode, setNavMode] = useState<"inventory" | "catalog">(() =>
    loadInventory().length > 0 ? "inventory" : "catalog"
  );
  const [selectedId, setSelectedId] = useState(() => loadInventory()[0]?.id ?? "opencode-cli");
  const [activeId, setActiveId] = useState<string>(() => loadInventory()[0]?.id ?? "");
  const [authProtocol, setAuthProtocol] = useState("Local CLI (No API Key)");
  const [runtimeUrl, setRuntimeUrl] = useState("cli://opencode");
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [savedSecrets, setSavedSecrets] = useState<Record<string, string>>({});
  const [selectedModel, setSelectedModel] = useState("");
  const [discoveredModels, setDiscoveredModels] = useState<DiscoveredModel[]>([]);
  const [modelsDevCatalog, setModelsDevCatalog] = useState<Record<string, unknown> | null>(null);
  const [detectedClis, setDetectedClis] = useState<DetectedCliInfo[]>([]);
  const [customCliCmd, setCustomCliCmd] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");
  const [pingStatus, setPingStatus] = useState<{
    label: string;
    detail: string;
    ok: boolean | null;
  }>({ label: "Unknown", detail: "Last runtime check.", ok: null });
  const [busy, setBusy] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  const family = useMemo(
    () => PROVIDER_FAMILIES.find((f) => f.id === selectedId) ?? PROVIDER_FAMILIES[0],
    [selectedId]
  );

  const savedEntry = useMemo(
    () => inventory.find((e) => e.id === family.id),
    [inventory, family.id]
  );

  // Load models.dev metadata catalog once via Rust backend (enriches live discovered models with context & name)
  useEffect(() => {
    api
      .fetchModelsDev()
      .then((catalog) => setModelsDevCatalog(catalog))
      .catch(() => setModelsDevCatalog(null));
    api
      .detectLocalClis()
      .then((clis) => setDetectedClis(clis))
      .catch(() => setDetectedClis([]));
  }, []);

  // Close searchable model dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const enrichWithModelsDev = (ids: string[]): DiscoveredModel[] => {
    const entry = family.modelsDevKey && modelsDevCatalog
      ? (modelsDevCatalog[family.modelsDevKey] as
          | { models?: Record<string, { name?: string; limit?: { context?: number }; tool_call?: boolean }> }
          | undefined)
      : undefined;
    const metaMap = entry?.models ?? {};
    return ids.map((id) => {
      const m = metaMap[id];
      return {
        id,
        name: m?.name,
        context: formatCtx(m?.limit?.context),
        capability: m?.tool_call ? "tools" : undefined
      };
    });
  };

  // Switch provider family fields cleanly (restore saved metadata if present, NEVER show fake models)
  useEffect(() => {
    const existingEntry = inventory.find((e) => e.id === family.id);
    setRuntimeUrl(existingEntry?.runtimeUrl ?? family.defaultUrl);
    setAuthProtocol(existingEntry?.authProtocol ?? family.authProtocol);
    if (family.id === "custom-cli") {
      setCustomCliCmd(existingEntry?.cliCommand ?? "");
    }
    const existingSecret = savedSecrets[family.id] ?? "";
    setApiKey(existingSecret);
    setDiscoveredModels(
      existingEntry?.models?.length
        ? existingEntry.models.map((id) => ({ id }))
        : []
    );
    setSelectedModel(existingEntry?.selectedModel ?? "");
    setModelSearch("");
    setPickerOpen(false);
    setPingStatus(
      existingEntry
        ? {
            label: existingEntry.statusLabel,
            detail: existingEntry.statusDetail,
            ok:
              existingEntry.status === "connected"
                ? true
                : existingEntry.status === "failed"
                  ? false
                  : null
          }
        : { label: "Unknown", detail: "Last runtime check.", ok: null }
    );
    if (family.isCli) {
      const cmd = family.id === "custom-cli" ? existingEntry?.cliCommand : family.cliCommand;
      void runCliDiscovery(cmd, true);
    }
  }, [family]);

  // Real auto-discovery when user enters a token (debounced 500ms) or selects a local HTTP runtime
  useEffect(() => {
    if (family.isCli) return;
    const token = apiKey.trim();
    if (!family.isLocal && token.length < 10) {
      setDiscoveredModels([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void runLiveDiscovery(runtimeUrl, token || undefined, true);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [apiKey, runtimeUrl, family.id, family.isLocal, family.isCli]);

  const runCliDiscovery = async (extraCmd?: string, silent = false) => {
    setDiscovering(true);
    try {
      const clis = await api.detectLocalClis(extraCmd);
      setDetectedClis(clis);
      const targetCmd = (extraCmd ?? family.cliCommand ?? "").trim().toLowerCase();
      const match = clis.find(
        (c) =>
          (family.id === "opencode-cli" && c.id === "opencode") ||
          (family.id === "codex-cli" && c.id === "codex") ||
          (targetCmd && c.command.toLowerCase() === targetCmd)
      );
      if (match && match.installed) {
        const models = match.models.map((id) => ({ id }));
        setDiscoveredModels(models);
        setRuntimeUrl(match.path ?? `cli://${match.command}`);
        setPingStatus({
          label: match.version ? `Detected (${match.version})` : "Detected",
          detail:
            models.length > 0
              ? `${models.length} CLI models found`
              : match.auth_hint,
          ok: true
        });
        if (!silent) {
          onToast(
            "success",
            `${match.name} Detected`,
            `${match.version ?? "installed"}${models.length ? ` · ${models.length} models` : ""}`
          );
        }
      } else {
        setDiscoveredModels([]);
        setPingStatus({
          label: "Not Installed",
          detail: targetCmd
            ? `'${targetCmd}' not found in PATH`
            : "Pick a detected CLI or enter a command",
          ok: false
        });
        if (!silent) {
          onToast("warning", "CLI Not Found", targetCmd || "Install or pick another CLI");
        }
      }
    } catch (err) {
      setPingStatus({ label: "Detection Failed", detail: String(err), ok: false });
      if (!silent) onToast("error", "CLI Detection Failed", String(err));
    } finally {
      setDiscovering(false);
    }
  };

  const handleChatGptLogin = async () => {
    try {
      const msg = await api.launchCliLogin("codex");
      onToast("info", "ChatGPT Login Launched", msg);
    } catch (err) {
      onToast(
        "warning",
        "Install Codex CLI First",
        String(err)
      );
    }
  };

  const runLiveDiscovery = async (url: string, key?: string, silent = false) => {
    setDiscovering(true);
    try {
      const res = await api.testProviderPing(url, key);
      if (res.ok && res.models.length > 0) {
        const enriched = enrichWithModelsDev(res.models);
        setDiscoveredModels(enriched);
        setPingStatus({
          label: `Connected (${res.latency_ms}ms)`,
          detail: `${enriched.length} live models discovered`,
          ok: true
        });
        if (!silent) {
          onToast("success", "Live Discovery Complete", `${enriched.length} models · ${res.latency_ms}ms`);
        }
      } else {
        setDiscoveredModels([]);
        setPingStatus({
          label: res.ok ? "Connected (0 models)" : `HTTP ${res.status_code}`,
          detail: res.ok ? "Endpoint returned empty model list" : "Check API key or URL",
          ok: res.ok
        });
        if (!silent) {
          onToast("warning", `Ping HTTP ${res.status_code}`, url);
        }
      }
    } catch (err) {
      setDiscoveredModels([]);
      setPingStatus({ label: "Unreachable", detail: String(err), ok: false });
      if (!silent) onToast("error", "Discovery Failed", String(err));
    } finally {
      setDiscovering(false);
    }
  };

  const handleTerminate = () => {
    setApiKey("");
    setDiscoveredModels([]);
    setSelectedModel("");
    setSavedSecrets((prev) => {
      const next = { ...prev };
      delete next[family.id];
      return next;
    });
    setInventory((prev) => {
      const next = prev.map((e) =>
        e.id === family.id
          ? {
              ...e,
              selectedModel: "",
              secretMask: "",
              status: "unchecked" as const,
              statusLabel: "Disconnected",
              statusDetail: "Session secret cleared."
            }
          : e
      );
      saveInventory(next);
      onInventoryChange?.(next);
      return next;
    });
    setPingStatus({ label: "Disconnected", detail: "Session secret cleared.", ok: null });
    onToast("warning", `${family.name} Disconnected`);
  };

  const handleRemoveFromInventory = (id: string) => {
    setInventory((prev) => {
      const next = prev.filter((e) => e.id !== id);
      saveInventory(next);
      onInventoryChange?.(next);
      if (activeId === id) {
        setActiveId(next[0]?.id ?? "");
      }
      if (selectedId === id && next[0]) {
        setSelectedId(next[0].id);
      }
      return next;
    });
    setSavedSecrets((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onToast("info", "Removed from Inventory", id);
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const trimmedKey = apiKey.trim();
      const mask = trimmedKey ? maskSecret(trimmedKey) : savedEntry?.secretMask ?? "";
      if (trimmedKey) {
        setSavedSecrets((prev) => ({ ...prev, [family.id]: trimmedKey }));
      }
      await onSaveKey(family.id, trimmedKey, selectedModel);

      const entry: SavedProviderEntry = {
        id: family.id,
        name:
          family.id === "custom-cli" && customCliCmd.trim()
            ? `CLI: ${customCliCmd.trim()}`
            : family.name,
        badge: family.badge,
        runtimeUrl,
        authProtocol,
        selectedModel,
        secretMask: mask,
        isLocal: family.isLocal,
        isCli: family.isCli,
        cliCommand: family.isCli
          ? (family.id === "custom-cli" ? customCliCmd.trim() : family.cliCommand)
          : undefined,
        models: discoveredModels.map((m) => m.id),
        status:
          pingStatus.ok === true
            ? "connected"
            : pingStatus.ok === false
              ? "failed"
              : "unchecked",
        statusLabel: pingStatus.ok === null ? "Unknown" : pingStatus.label,
        statusDetail: pingStatus.detail
      };

      setInventory((prev) => {
        const idx = prev.findIndex((e) => e.id === entry.id);
        const next = idx >= 0 ? prev.map((e, i) => (i === idx ? entry : e)) : [...prev, entry];
        saveInventory(next);
        onInventoryChange?.(next);
        return next;
      });
      setActiveId(entry.id);
      setNavMode("inventory");

      onToast(
        "success",
        "Saved to Inventory",
        `${family.name}${selectedModel ? ` · ${selectedModel}` : ""}`
      );
    } finally {
      setBusy(false);
    }
  };

  const filteredModels = useMemo(() => {
    const q = modelSearch.trim().toLowerCase();
    if (!q) return discoveredModels;
    return discoveredModels.filter(
      (m) =>
        m.id.toLowerCase().includes(q) ||
        (m.name ?? "").toLowerCase().includes(q) ||
        (m.context ?? "").toLowerCase().includes(q) ||
        (m.capability ?? "").toLowerCase().includes(q)
    );
  }, [discoveredModels, modelSearch]);

  const visibleChips = discoveredModels.slice(0, 14);
  const overflowCount = Math.max(0, discoveredModels.length - visibleChips.length);

  return (
    <div className="flex h-full gap-4">
      {/* Left Two-Mode Nav: Inventory <-> Select Family */}
      <div className="flex w-64 shrink-0 flex-col rounded-2xl border border-subtle bg-canvas/70 p-3">
        {navMode === "inventory" ? (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Inventory
              </span>
              <button
                type="button"
                onClick={() => setNavMode("catalog")}
                title="Add provider family"
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-subtle bg-elevated/80 text-primary transition hover:border-accent/60 hover:text-accent"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 flex items-end justify-between border-b border-subtle pb-3">
              <div>
                <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
                  LLM Families
                </div>
                <div className="text-base font-bold tracking-tight text-primary">
                  Inventory
                </div>
              </div>
              <span className="rounded-full border border-subtle bg-elevated/80 px-2.5 py-0.5 font-mono text-[10px] text-verified">
                {inventory.length} {inventory.length === 1 ? "option" : "options"}
              </span>
            </div>

            <div className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
              {inventory.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-subtle bg-panel/40 px-4 py-8 text-center">
                  <p className="text-[11px] font-medium text-primary">No saved providers yet</p>
                  <p className="mt-1 text-[10px] text-muted">
                    Select a family, enter your API key, pick a live model, and save it here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setNavMode("catalog")}
                    className="orange-cta mt-3 flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-[11px] font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Provider
                  </button>
                </div>
              ) : (
                inventory.map((entry) => {
                  const isSelected = entry.id === selectedId;
                  const isActive = entry.id === activeId;
                  return (
                    <div
                      key={entry.id}
                      onClick={() => {
                        setSelectedId(entry.id);
                        setActiveId(entry.id);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          setSelectedId(entry.id);
                          setActiveId(entry.id);
                        }
                      }}
                      className={`group cursor-pointer rounded-2xl border p-3 transition ${
                        isSelected
                          ? "border-accent/60 bg-elevated shadow-sm"
                          : "border-subtle bg-panel/60 hover:border-accent/35 hover:bg-elevated/60"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-subtle bg-canvas font-mono text-[10px] font-bold uppercase text-primary">
                          {entry.name.slice(0, 2)}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-muted">
                            {entry.isCli ? "CLI" : entry.isLocal ? "LOCAL" : "HOSTED"}
                          </span>
                          {isActive && (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-verified" />
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveFromInventory(entry.id);
                            }}
                            title="Remove from Inventory"
                            className="flex h-6 w-6 items-center justify-center rounded-lg border border-subtle bg-canvas text-muted transition hover:border-mismatch/50 hover:text-mismatch"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div
                        className={`mt-2.5 truncate text-xs font-bold ${
                          isActive ? "text-verified" : "text-primary"
                        }`}
                      >
                        {entry.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10px] text-muted">
                        {entry.id} · {entry.authProtocol.toLowerCase()}
                      </div>
                      {entry.selectedModel && (
                        <div className="mt-1 truncate font-mono text-[10px] text-primary/80">
                          {entry.selectedModel}
                        </div>
                      )}

                      <div className="mt-2.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider ${
                            entry.status === "connected"
                              ? "border-verified/40 bg-verified/10 text-verified"
                              : entry.status === "failed"
                                ? "border-mismatch/40 bg-mismatch/10 text-mismatch"
                                : "border-subtle bg-canvas text-muted"
                          }`}
                        >
                          {entry.status === "connected" ? (
                            <CheckCircle2 className="h-2.5 w-2.5" />
                          ) : entry.status === "failed" ? (
                            <AlertCircle className="h-2.5 w-2.5" />
                          ) : (
                            <Clock className="h-2.5 w-2.5" />
                          )}
                          {entry.status === "connected"
                            ? "CONNECTED"
                            : entry.status === "failed"
                              ? "FAILED"
                              : "UNCHECKED"}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Select Family
              </span>
              <button
                type="button"
                onClick={() => setNavMode("inventory")}
                title="Close family selector"
                className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent/90 text-white shadow-sm transition hover:bg-accent"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setNavMode("inventory")}
              className="mt-2.5 flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11px] font-medium text-muted transition hover:bg-elevated/60 hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Inventory
            </button>

            <div className="mt-2 min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
              {PROVIDER_FAMILIES.map((f) => {
                const active = f.id === selectedId;
                const saved = inventory.some((e) => e.id === f.id);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedId(f.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                      active
                        ? "border-accent/60 bg-elevated text-primary shadow-sm"
                        : "border-subtle/70 bg-panel/40 text-muted hover:bg-elevated/60 hover:text-primary"
                    }`}
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-subtle bg-canvas font-mono text-[10px] font-bold uppercase text-primary">
                      {f.name.slice(0, 2)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-primary">{f.name}</div>
                      <div className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-wider text-muted">
                        {f.isCli ? f.badge : f.isLocal ? "DESKTOP LOCAL" : f.badge}
                      </div>
                    </div>
                    {saved && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-verified" />}
                  </button>
                );
              })}
            </div>
          </>
        )}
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
            {family.isCli
              ? "No API key needed. InvariaGate detects installed CLIs and their models automatically."
              : "Connect this chat provider, enter the API key, then link it."}
          </p>
        </div>

        {family.isCli ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-subtle bg-canvas/70 p-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-subtle bg-panel text-accent">
                  <Terminal className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-primary">
                    {family.id === "custom-cli"
                      ? customCliCmd.trim() || "Custom CLI"
                      : family.name}
                  </div>
                  <div className="font-mono text-[10px] text-muted">
                    {pingStatus.label} · {runtimeUrl}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {family.supportsChatGptLogin && (
                  <button
                    type="button"
                    onClick={() => void handleChatGptLogin()}
                    className="orange-cta flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold"
                  >
                    <LogIn className="h-3.5 w-3.5" /> Login with ChatGPT
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    void runCliDiscovery(
                      family.id === "custom-cli" ? customCliCmd : family.cliCommand,
                      false
                    )
                  }
                  disabled={discovering}
                  className="flex items-center gap-1.5 rounded-xl border border-subtle bg-panel px-3 py-1.5 text-[11px] font-medium text-primary hover:border-accent/50 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${discovering ? "animate-spin" : ""}`} />
                  Re-detect
                </button>
              </div>
            </div>

            {family.id === "custom-cli" && (
              <label className="block space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                  CLI Command Name
                </span>
                <input
                  value={customCliCmd}
                  onChange={(e) => setCustomCliCmd(e.target.value)}
                  placeholder="e.g. opencode, codex, claude, gemini, ollama, aider"
                  className="w-full rounded-xl border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary outline-none focus:border-accent"
                />
              </label>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                Detected Local CLIs On This Machine
              </div>
              <div className="flex flex-wrap gap-1.5">
                {detectedClis.map((c) => (
                  <button
                    key={`${c.id}-${c.command}`}
                    type="button"
                    onClick={() => {
                      if (family.id === "custom-cli") {
                        setCustomCliCmd(c.command);
                        void runCliDiscovery(c.command, false);
                      } else if (c.id === "opencode") {
                        setSelectedId("opencode-cli");
                      } else if (c.id === "codex") {
                        setSelectedId("codex-cli");
                      } else {
                        setSelectedId("custom-cli");
                        setCustomCliCmd(c.command);
                      }
                    }}
                    className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 font-mono text-[10px] transition ${
                      c.installed
                        ? "border-verified/40 bg-verified/10 text-verified hover:bg-verified/20"
                        : "border-subtle bg-canvas/50 text-muted hover:text-primary"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        c.installed ? "bg-verified" : "bg-muted/40"
                      }`}
                    />
                    {c.command}
                    {c.version ? ` (${c.version})` : c.installed ? " (ready)" : " (missing)"}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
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
                API Key / Token
              </span>
              <div className="relative flex items-center">
                <KeyRound className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted" />
                <input
                  type={showKey ? "text" : "password"}
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Enter secret value"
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
              <div className="font-mono text-[10px] text-muted">
                {savedSecrets[family.id]
                  ? `Saved secret: ${maskSecret(savedSecrets[family.id])}`
                  : savedEntry?.secretMask
                    ? `Saved secret: ${savedEntry.secretMask}`
                    : "Memory only for this session. Supported chat models are fetched live on entry."}
              </div>
            </label>
          </>
        )}

        {/* Searchable Chat Model Dropdown */}
        <div ref={pickerRef} className="relative space-y-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Chat Model
          </span>
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl border border-subtle bg-canvas px-3 py-2 text-left font-mono text-xs text-primary outline-none transition hover:border-accent/50"
          >
            <span className={selectedModel ? "text-primary" : "text-muted"}>
              {selectedModel || "Not Assigned"}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-muted" />
          </button>

          {pickerOpen && (
            <div className="glass-surface absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-2xl border border-subtle bg-panel p-2 shadow-2xl">
              <div className="relative mb-2 flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted" />
                <input
                  autoFocus
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Search by model name, ID, context, or capability"
                  className="w-full rounded-xl border border-subtle bg-canvas py-1.5 pl-8 pr-14 text-xs text-primary outline-none focus:border-accent"
                />
                <span className="pointer-events-none absolute right-2.5 font-mono text-[10px] text-muted">
                  {filteredModels.length}/{discoveredModels.length}
                </span>
              </div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto pr-1">
                {filteredModels.length === 0 ? (
                  <div className="px-2.5 py-3 text-center text-[11px] text-muted">
                    {discovering
                      ? "Fetching live models from endpoint..."
                      : "Enter an API key or click Test Ping to discover real models."}
                  </div>
                ) : (
                  filteredModels.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setSelectedModel(m.id);
                        setPickerOpen(false);
                      }}
                      className={`w-full rounded-xl px-2.5 py-2 text-left transition ${
                        selectedModel === m.id
                          ? "bg-accent/15 text-accent"
                          : "hover:bg-elevated text-primary"
                      }`}
                    >
                      <div className="truncate font-mono text-xs font-semibold">{m.id}</div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-muted">
                        {m.context && <span>{m.context}</span>}
                        {m.capability && <span>{m.capability}</span>}
                        {m.name && <span className="truncate">{m.name}</span>}
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Live Model Discovery Chips */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Model Discovery
            </span>
            <span className="rounded-full border border-verified/40 bg-verified/10 px-2.5 py-0.5 font-mono text-[10px] text-verified">
              {discovering ? "DISCOVERING..." : `${discoveredModels.length} MODELS FOUND`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-subtle bg-canvas/60 p-2.5">
            {discoveredModels.length === 0 ? (
              <span className="text-[11px] text-muted">
                When you enter the token, supported chat models are fetched automatically for this provider.
              </span>
            ) : (
              <>
                {visibleChips.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setSelectedModel(m.id)}
                    className={`rounded-lg border px-2 py-1 font-mono text-[10px] transition ${
                      selectedModel === m.id
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-subtle bg-panel text-primary/85 hover:border-accent/50"
                    }`}
                  >
                    {m.id}
                  </button>
                ))}
                {overflowCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="px-2 py-1 font-mono text-[10px] text-accent hover:underline"
                  >
                    +{overflowCount} more
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* 3 Status Summary Cards */}
        <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-3">
          <div className="glass-card min-w-0 rounded-xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Current Target
            </div>
            <div className="mt-1 truncate font-mono text-[11px] font-semibold text-primary">
              {selectedModel || "Not Assigned"}
            </div>
            <div className="mt-0.5 truncate text-[10px] text-muted">Hosted chat runtime</div>
          </div>
          <div className="glass-card min-w-0 rounded-xl p-3">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-muted">
              Runtime URL
            </div>
            <div className="mt-1 truncate font-mono text-[11px] font-semibold text-primary">
              {runtimeUrl}
            </div>
          </div>
          <div className="glass-card min-w-0 rounded-xl p-3">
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
                className={`h-2 w-2 shrink-0 rounded-full ${
                  pingStatus.ok === true
                    ? "bg-verified"
                    : pingStatus.ok === false
                      ? "bg-mismatch"
                      : "bg-blocked"
                }`}
              />
              <span className="truncate">{pingStatus.label}</span>
            </div>
            <div className="mt-0.5 truncate text-[10px] text-muted">{pingStatus.detail}</div>
          </div>
        </div>

        {/* Bottom Action Bar */}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-subtle pb-2 pt-3">
          <button
            onClick={() =>
              family.isCli
                ? void runCliDiscovery(
                    family.id === "custom-cli" ? customCliCmd : family.cliCommand,
                    false
                  )
                : void runLiveDiscovery(runtimeUrl, apiKey.trim() || undefined, false)
            }
            disabled={busy || discovering}
            className="flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary hover:bg-elevated disabled:opacity-50"
          >
            <Activity className="h-3.5 w-3.5" /> Test Ping
          </button>
          <button
            onClick={handleTerminate}
            disabled={busy}
            className="flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-mismatch hover:bg-mismatch/10 disabled:opacity-50"
          >
            <Unlink className="h-3.5 w-3.5" /> Terminate
          </button>
          <button
            onClick={() => void handleSave()}
            disabled={busy}
            className="orange-cta flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
          >
            <Link2 className="h-3.5 w-3.5" /> Update Connectivity
          </button>
        </div>
      </div>
    </div>
  );
}
