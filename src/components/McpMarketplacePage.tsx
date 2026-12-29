import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Globe,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Terminal,
  Trash2,
  XCircle,
  Zap,
} from "lucide-react";
import {
  api,
  type ComposioCatalogResponse,
  type ComposioToolkitItem,
  type McpConfigMasked,
  type McpServerEntry,
} from "../api";

interface Props {
  onToast: (type: "info" | "success" | "warning" | "error", title: string, detail?: string) => void;
}

type FilterMode = "all" | "composio" | "stdio" | "http";

export function McpMarketplacePage({ onToast }: Props) {
  const [config, setConfig] = useState<McpConfigMasked | null>(null);
  const [servers, setServers] = useState<McpServerEntry[]>([]);
  const [catalog, setCatalog] = useState<ComposioCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingCatalog, setRefreshingCatalog] = useState(false);

  // Composio key form
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [userIdInput, setUserIdInput] = useState("default");
  const [savingKey, setSavingKey] = useState(false);

  // Marketplace search/filter
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [testingId, setTestingId] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(48);

  // Custom server form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customTransport, setCustomTransport] = useState<"stdio" | "http" | "sse">("stdio");
  const [customCommand, setCustomCommand] = useState("npx");
  const [customArgs, setCustomArgs] = useState("-y @modelcontextprotocol/server-filesystem .");
  const [customUrl, setCustomUrl] = useState("");
  const [customCategory, setCustomCategory] = useState("Custom");
  const [addingCustom, setAddingCustom] = useState(false);

  // Keep onToast in a ref so parent re-renders never re-trigger loadAll() and blink the page.
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [cfg, srvs, cat] = await Promise.all([
        api.mcpGetConfig(),
        api.mcpListServers(),
        api.mcpFetchComposioCatalog(),
      ]);
      setConfig(cfg);
      setUserIdInput(cfg.composio_user_id || "default");
      setServers(srvs);
      setCatalog(cat);
    } catch (err) {
      onToastRef.current(
        "error",
        "MCP load failed",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveConfig = async () => {
    setSavingKey(true);
    try {
      const updated = await api.mcpSaveConfig({
        composio_api_key: apiKeyInput.trim() ? apiKeyInput.trim() : undefined,
        composio_user_id: userIdInput.trim() || "default",
      });
      setConfig(updated);
      setApiKeyInput("");
      setRefreshingCatalog(true);
      const cat = await api.mcpFetchComposioCatalog();
      setCatalog(cat);
      onToast(
        updated.composio_configured ? "success" : "info",
        updated.composio_configured ? "Composio SDK key saved" : "Composio config updated",
        cat.source_note
      );
    } catch (err) {
      onToast("error", "Save failed", err instanceof Error ? err.message : String(err));
    } finally {
      setSavingKey(false);
      setRefreshingCatalog(false);
    }
  };

  const handleRefreshCatalog = async () => {
    setRefreshingCatalog(true);
    try {
      const cat = await api.mcpFetchComposioCatalog();
      setCatalog(cat);
      onToast(cat.live_connected ? "success" : "info", "Catalog refreshed", cat.source_note);
    } catch (err) {
      onToast("error", "Catalog refresh failed", err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshingCatalog(false);
    }
  };

  const handleAddFromCatalog = async (item: ComposioToolkitItem) => {
    try {
      const created = await api.mcpAddServer({
        name: item.name,
        slug: item.slug,
        transport: item.transport,
        source: item.source,
        category: item.category,
        description: item.description,
        command: item.command,
        args: item.args,
        url: item.url,
      });
      setServers((prev) => [created, ...prev]);
      onToast("success", `Added ${item.name}`, `Transport: ${item.transport.toUpperCase()}`);
    } catch (err) {
      onToast("error", "Add failed", err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddCustom = async () => {
    setAddingCustom(true);
    try {
      const parsedArgs =
        customTransport === "stdio"
          ? customArgs
              .trim()
              .split(/\s+/)
              .filter(Boolean)
          : [];
      const created = await api.mcpAddServer({
        name: customName.trim(),
        transport: customTransport,
        source: customTransport === "stdio" ? "mcp_stdio" : "custom",
        category: customCategory.trim() || "Custom",
        description:
          customTransport === "stdio"
            ? `Custom local MCP stdio: ${customCommand}`
            : `Custom ${customTransport.toUpperCase()} MCP server`,
        command: customTransport === "stdio" ? customCommand.trim() : "",
        args: parsedArgs,
        url: customTransport !== "stdio" ? customUrl.trim() : "",
      });
      setServers((prev) => [created, ...prev]);
      setCustomName("");
      setCustomUrl("");
      setShowCustomForm(false);
      onToast("success", `Added ${created.name}`, "Click Test to run live handshake");
    } catch (err) {
      onToast("error", "Invalid MCP server", err instanceof Error ? err.message : String(err));
    } finally {
      setAddingCustom(false);
    }
  };

  const handleToggle = async (srv: McpServerEntry) => {
    try {
      const updated = await api.mcpToggleServer(srv.id, !srv.enabled);
      setServers((prev) => prev.map((x) => (x.id === srv.id ? updated : x)));
    } catch (err) {
      onToast("error", "Toggle failed", err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async (srv: McpServerEntry) => {
    try {
      await api.mcpDeleteServer(srv.id);
      setServers((prev) => prev.filter((x) => x.id !== srv.id));
      onToast("info", `Removed ${srv.name}`);
    } catch (err) {
      onToast("error", "Delete failed", err instanceof Error ? err.message : String(err));
    }
  };

  const handleTest = async (srv: McpServerEntry) => {
    setTestingId(srv.id);
    try {
      const res = await api.mcpTestServer(srv.id);
      const refreshed = await api.mcpListServers();
      setServers(refreshed);
      onToast(
        res.ok ? "success" : "warning",
        res.ok ? `${srv.name} ONLINE (${res.latency_ms}ms)` : `${srv.name}: ${res.status}`,
        res.message
      );
    } catch (err) {
      onToast("error", "Test failed", err instanceof Error ? err.message : String(err));
    } finally {
      setTestingId(null);
    }
  };

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (catalog?.items ?? []).filter((item) => {
      if (filter === "composio" && item.source !== "composio") return false;
      if (filter === "stdio" && item.transport !== "stdio") return false;
      if (filter === "http" && item.transport === "stdio") return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [catalog, search, filter]);

  const visibleCatalog = useMemo(
    () => filteredCatalog.slice(0, visibleCount),
    [filteredCatalog, visibleCount]
  );

  const installedSlugs = useMemo(() => new Set(servers.map((s) => s.slug)), [servers]);
  const onlineCount = servers.filter((s) => s.status === "online").length;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="h-full overflow-y-auto px-5 py-4 space-y-5"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-primary flex items-center gap-2">
            <Zap className="w-5 h-5 text-accent" />
            MCP Marketplace & Composio SDK
          </h2>
          <p className="text-xs text-muted mt-0.5">
            Connect live Composio toolkits and local MCP <code className="text-info">stdio</code> /{" "}
            <code className="text-info">http</code> / <code className="text-info">sse</code> servers for autonomous Workers.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              catalog?.live_connected
                ? "bg-verified/10 text-verified border-verified/30"
                : "bg-elevated text-muted border-subtle"
            }`}
          >
            {catalog?.live_connected ? "LIVE COMPOSIO API" : "@composio/core READY"}
          </span>
          <span className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-elevated text-primary border border-subtle">
            {onlineCount}/{servers.length} online
          </span>
          <button
            onClick={() => void handleRefreshCatalog()}
            disabled={refreshingCatalog}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-elevated border border-subtle text-primary hover:border-accent/60 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingCatalog ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={() => setShowCustomForm((v) => !v)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-accent text-white hover:opacity-90 transition-opacity"
          >
            <Plus className="w-3.5 h-3.5" />
            Add MCP Server
          </button>
        </div>
      </div>

      {/* Composio Credentials Card */}
      <div className="rounded-xl border border-subtle bg-panel p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            <KeyRound className="w-4 h-4 text-accent" />
            Composio API Configuration
          </div>
          <span
            className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
              config?.composio_configured
                ? "bg-verified/10 text-verified border-verified/30"
                : "bg-mismatch/10 text-mismatch border-mismatch/30"
            }`}
          >
            {config?.composio_configured
              ? `KEY SET (${config.composio_api_key_masked})`
              : "COMPOSIO_API_KEY NOT SET"}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <input
            type="password"
            value={apiKeyInput}
            onChange={(e) => setApiKeyInput(e.target.value)}
            placeholder={
              config?.composio_configured
                ? `Saved: ${config.composio_api_key_masked} (paste to replace)`
                : "Enter COMPOSIO_API_KEY..."
            }
            className="px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted focus:outline-none focus:border-accent"
          />
          <input
            type="text"
            value={userIdInput}
            onChange={(e) => setUserIdInput(e.target.value)}
            placeholder="Composio User ID (default)"
            className="px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted focus:outline-none focus:border-accent"
          />
          <button
            onClick={() => void handleSaveConfig()}
            disabled={savingKey}
            className="px-4 py-2 rounded-lg text-xs font-medium bg-accent text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {savingKey ? "Saving..." : "Save & Sync Composio"}
          </button>
        </div>
        {catalog?.source_note && (
          <p className="text-[11px] text-muted">{catalog.source_note}</p>
        )}
      </div>

      {/* Custom Add MCP Server Form */}
      {showCustomForm && (
        <div className="rounded-xl border border-accent/40 bg-panel p-4 space-y-3">
          <div className="text-sm font-medium text-primary">Add Custom MCP Server</div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <input
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Server name (e.g. Local Filesystem)"
              className="px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted"
            />
            <select
              value={customTransport}
              onChange={(e) => setCustomTransport(e.target.value as "stdio" | "http" | "sse")}
              className="px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary"
            >
              <option value="stdio">stdio (local JSON-RPC process)</option>
              <option value="http">http (remote MCP endpoint)</option>
              <option value="sse">sse (streaming MCP endpoint)</option>
            </select>
            <input
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Category (e.g. Email, Local Tools)"
              className="px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted"
            />
          </div>
          {customTransport === "stdio" ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
              <input
                value={customCommand}
                onChange={(e) => setCustomCommand(e.target.value)}
                placeholder="Command (npx, uvx, python, node)"
                className="px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted font-mono"
              />
              <input
                value={customArgs}
                onChange={(e) => setCustomArgs(e.target.value)}
                placeholder="Args (space separated)"
                className="md:col-span-2 px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted font-mono"
              />
            </div>
          ) : (
            <input
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://your-mcp-server.example.com/mcp"
              className="w-full px-3 py-2 rounded-lg text-xs bg-canvas border border-subtle text-primary placeholder:text-muted font-mono"
            />
          )}
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setShowCustomForm(false)}
              className="px-3 py-1.5 rounded-lg text-xs border border-subtle text-muted hover:text-primary"
            >
              Cancel
            </button>
            <button
              onClick={() => void handleAddCustom()}
              disabled={addingCustom || !customName.trim()}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-accent text-white disabled:opacity-50"
            >
              {addingCustom ? "Adding..." : "Save Server"}
            </button>
          </div>
        </div>
      )}

      {/* Registered Servers */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-primary flex items-center gap-2">
            <Server className="w-4 h-4 text-info" />
            Installed MCP Servers ({servers.length})
          </h3>
        </div>
        {servers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-subtle bg-panel/60 p-5 text-center text-xs text-muted">
            No MCP servers added yet. Add a Composio toolkit or MCP <code className="text-info">stdio</code> server from the marketplace below.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {servers.map((srv) => {
              const isOnline = srv.status === "online";
              const isErr = srv.status === "error";
              return (
                <div
                  key={srv.id}
                  className="rounded-xl border border-subtle bg-panel p-3.5 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {srv.transport === "stdio" ? (
                          <Terminal className="w-3.5 h-3.5 text-info shrink-0" />
                        ) : (
                          <Globe className="w-3.5 h-3.5 text-accent shrink-0" />
                        )}
                        <span className="text-sm font-medium text-primary truncate">{srv.name}</span>
                      </div>
                      <div className="text-[11px] text-muted mt-0.5 truncate font-mono">
                        {srv.transport === "stdio"
                          ? `${srv.command} ${srv.args.join(" ")}`
                          : srv.url}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium border flex items-center gap-1 ${
                        isOnline
                          ? "bg-verified/10 text-verified border-verified/30"
                          : isErr
                            ? "bg-blocked/10 text-blocked border-blocked/30"
                            : srv.status === "needs_key"
                              ? "bg-mismatch/10 text-mismatch border-mismatch/30"
                              : "bg-elevated text-muted border-subtle"
                      }`}
                    >
                      {isOnline ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : isErr ? (
                        <XCircle className="w-3 h-3" />
                      ) : null}
                      {srv.status.toUpperCase()}
                      {srv.last_latency_ms != null ? ` · ${srv.last_latency_ms}ms` : ""}
                    </span>
                  </div>
                  {srv.last_message && (
                    <p className="text-[11px] text-muted">{srv.last_message}</p>
                  )}
                  <div className="flex items-center justify-between pt-1 border-t border-subtle/60">
                    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wide text-muted">
                      <span className="px-1.5 py-0.5 rounded bg-elevated border border-subtle">
                        {srv.transport}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-elevated border border-subtle">
                        {srv.source}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => void handleToggle(srv)}
                        className={`px-2 py-1 rounded text-[11px] border transition-colors ${
                          srv.enabled
                            ? "border-verified/40 text-verified bg-verified/10"
                            : "border-subtle text-muted bg-elevated"
                        }`}
                      >
                        {srv.enabled ? "ON" : "OFF"}
                      </button>
                      <button
                        onClick={() => void handleTest(srv)}
                        disabled={testingId === srv.id}
                        className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] border border-subtle bg-elevated text-primary hover:border-accent/60 disabled:opacity-50"
                      >
                        <Play className="w-3 h-3" />
                        {testingId === srv.id ? "Testing..." : "Test"}
                      </button>
                      <button
                        onClick={() => void handleDelete(srv)}
                        className="p-1 rounded text-muted hover:text-blocked hover:bg-blocked/10 transition-colors"
                        title="Remove server"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Marketplace Catalog */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-primary">
            Composio & MCP stdio Marketplace ({filteredCatalog.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Gmail, Slack, stdio..."
                className="pl-8 pr-3 py-1.5 rounded-lg text-xs bg-panel border border-subtle text-primary placeholder:text-muted focus:outline-none focus:border-accent w-52"
              />
            </div>
            {(
              [
                ["all", "All"],
                ["composio", "Composio"],
                ["stdio", "MCP stdio"],
                ["http", "HTTP / SSE"],
              ] as [FilterMode, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1.5 rounded-lg text-xs border transition-colors ${
                  filter === key
                    ? "bg-accent/15 text-accent border-accent/40 font-medium"
                    : "bg-panel text-muted border-subtle hover:text-primary"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading && !catalog ? (
          <div className="text-xs text-muted py-6 text-center">Loading marketplace...</div>
        ) : (
          <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pb-2">
            {visibleCatalog.map((item) => {
              const added = installedSlugs.has(item.slug);
              return (
                <div
                  key={`${item.source}-${item.slug}`}
                  className="rounded-xl border border-subtle bg-panel p-3.5 flex flex-col justify-between gap-3 hover:border-accent/40 transition-colors"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.logo ? (
                          <img
                            src={item.logo}
                            alt=""
                            className="w-4 h-4 rounded shrink-0 object-contain"
                            loading="lazy"
                          />
                        ) : item.transport === "stdio" ? (
                          <Terminal className="w-4 h-4 text-info shrink-0" />
                        ) : (
                          <Zap className="w-4 h-4 text-accent shrink-0" />
                        )}
                        <span className="text-sm font-medium text-primary truncate">
                          {item.name}
                        </span>
                      </div>
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-elevated border border-subtle text-muted uppercase">
                        {item.transport}
                      </span>
                    </div>
                    <p className="text-xs text-muted line-clamp-2">{item.description}</p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-subtle/60">
                    <div className="flex items-center gap-1.5 text-[10px] text-muted">
                      <span className="px-1.5 py-0.5 rounded bg-elevated border border-subtle">
                        {item.category}
                      </span>
                      {item.tools_count != null && (
                        <span>{item.tools_count} tools</span>
                      )}
                      {item.live_from_api && (
                        <span className="text-verified font-medium">LIVE</span>
                      )}
                    </div>
                    <button
                      onClick={() => void handleAddFromCatalog(item)}
                      disabled={added}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                        added
                          ? "bg-elevated text-muted border border-subtle cursor-default"
                          : "bg-accent text-white hover:opacity-90"
                      }`}
                    >
                      {added ? "Added" : "+ Add"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {filteredCatalog.length > visibleCount && (
            <div className="flex justify-center pb-4 pt-1">
              <button
                onClick={() => setVisibleCount((c) => c + 48)}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-elevated border border-subtle text-primary hover:border-accent/60 transition-colors"
              >
                Show more ({filteredCatalog.length - visibleCount} remaining of {filteredCatalog.length})
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </motion.div>
  );
}
