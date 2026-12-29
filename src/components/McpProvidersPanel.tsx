import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, KeyRound, RefreshCw, Zap } from "lucide-react";
import { api, type ComposioCatalogResponse, type McpConfigMasked } from "../api";

interface Props {
  onToast: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
  onOpenMarketplace?: () => void;
}

export function McpProvidersPanel({ onToast, onOpenMarketplace }: Props) {
  const [config, setConfig] = useState<McpConfigMasked | null>(null);
  const [catalog, setCatalog] = useState<ComposioCatalogResponse | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [userIdInput, setUserIdInput] = useState("default");
  const [baseUrlInput, setBaseUrlInput] = useState("https://backend.composio.dev");
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const load = useCallback(async () => {
    try {
      const [cfg, cat] = await Promise.all([
        api.mcpGetConfig(),
        api.mcpFetchComposioCatalog(),
      ]);
      setConfig(cfg);
      setUserIdInput(cfg.composio_user_id || "default");
      setBaseUrlInput(cfg.composio_base_url || "https://backend.composio.dev");
      setCatalog(cat);
    } catch (err) {
      onToastRef.current(
        "error",
        "MCP provider load failed",
        err instanceof Error ? err.message : String(err)
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.mcpSaveConfig({
        composio_api_key: apiKeyInput.trim() ? apiKeyInput.trim() : undefined,
        composio_user_id: userIdInput.trim() || "default",
        composio_base_url: baseUrlInput.trim() || "https://backend.composio.dev",
      });
      setConfig(updated);
      setApiKeyInput("");
      setSyncing(true);
      const cat = await api.mcpFetchComposioCatalog();
      setCatalog(cat);
      onToastRef.current(
        updated.composio_configured ? "success" : "info",
        updated.composio_configured ? "Composio API key saved" : "Composio config updated",
        cat.source_note
      );
    } catch (err) {
      onToastRef.current(
        "error",
        "Save failed",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setSaving(false);
      setSyncing(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const cat = await api.mcpFetchComposioCatalog();
      setCatalog(cat);
      onToastRef.current(
        cat.live_connected ? "success" : "info",
        cat.live_connected ? "Composio catalog synced" : "Using quick-add presets",
        cat.source_note
      );
    } catch (err) {
      onToastRef.current(
        "error",
        "Sync failed",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-subtle bg-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-primary">
            <KeyRound className="h-4 w-4 text-accent" />
            <span>Composio API Configuration</span>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              config?.composio_configured
                ? "border-verified/30 bg-verified/10 text-verified"
                : "border-mismatch/30 bg-mismatch/10 text-mismatch"
            }`}
          >
            {config?.composio_configured && <CheckCircle2 className="h-3 w-3" />}
            {config?.composio_configured
              ? `KEY SET (${config.composio_api_key_masked})`
              : "COMPOSIO_API_KEY NOT SET"}
          </span>
        </div>

        <p className="text-xs text-muted">
          Connect your <strong className="text-primary">@composio/core</strong> API key to load all{" "}
          <strong className="text-primary">1,000+ live Composio toolkits</strong> (Gmail, Outlook,
          Slack, GitHub, Notion, Calendar, Linear, Zendesk, and more) inside the MCP Marketplace.
        </p>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-muted">API Key (x-api-key)</span>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={
                config?.composio_configured
                  ? `Saved: ${config.composio_api_key_masked} (paste to replace)`
                  : "Enter COMPOSIO_API_KEY..."
              }
              className="w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-xs text-primary placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] font-medium text-muted">Composio User ID</span>
            <input
              type="text"
              value={userIdInput}
              onChange={(e) => setUserIdInput(e.target.value)}
              placeholder="default"
              className="w-full rounded-lg border border-subtle bg-canvas px-3 py-2 text-xs text-primary placeholder:text-muted focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-muted">API Base URL</span>
          <input
            type="text"
            value={baseUrlInput}
            onChange={(e) => setBaseUrlInput(e.target.value)}
            placeholder="https://backend.composio.dev"
            className="w-full rounded-lg border border-subtle bg-canvas px-3 py-2 font-mono text-xs text-primary placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save & Sync Composio"}
            </button>
            <button
              type="button"
              onClick={() => void handleSync()}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-lg border border-subtle bg-elevated px-3 py-2 text-xs font-medium text-primary transition-colors hover:border-accent/60 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              Test &amp; Sync
            </button>
          </div>
          {onOpenMarketplace && (
            <button
              type="button"
              onClick={onOpenMarketplace}
              className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-medium text-accent transition-colors hover:bg-accent/15"
            >
              <Zap className="h-3.5 w-3.5" />
              Open MCP Marketplace
            </button>
          )}
        </div>

        {catalog?.source_note && (
          <p className="border-t border-subtle/60 pt-2.5 text-[11px] text-muted">
            {catalog.source_note}
          </p>
        )}
      </div>
    </div>
  );
}
