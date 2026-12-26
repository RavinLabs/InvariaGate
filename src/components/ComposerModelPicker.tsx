import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Search, Sparkles, Star, Terminal, Zap } from "lucide-react";
import type { SavedProviderEntry } from "./ProviderSetupPanel";

interface ComposerModelPickerProps {
  inventory: SavedProviderEntry[];
  activeProviderId: string;
  activeModel: string;
  thinking: boolean;
  direction?: "up" | "down";
  align?: "left" | "right";
  onSelect: (providerId: string, model: string, entry: SavedProviderEntry) => void;
  onToggleThinking: (value: boolean) => void;
  onOpenProviders: () => void;
}

const RECENT_KEY = "invariagate:recent-models";

interface RecentModel {
  providerId: string;
  providerName: string;
  model: string;
  starred?: boolean;
}

function loadRecent(): RecentModel[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecent(items: RecentModel[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, 6)));
  } catch {
    // ignore storage quota errors
  }
}

export function ComposerModelPicker({
  inventory,
  activeProviderId,
  activeModel,
  thinking,
  direction = "up",
  align = "left",
  onSelect,
  onToggleThinking,
  onOpenProviders
}: ComposerModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<RecentModel[]>(() => loadRecent());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const activeEntry = useMemo(
    () => inventory.find((e) => e.id === activeProviderId) ?? inventory[0],
    [inventory, activeProviderId]
  );

  const shortModel = (m: string) => {
    const parts = m.split("/");
    return parts[parts.length - 1] || m;
  };

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inventory
      .map((entry) => {
        const rawModels = entry.models?.length
          ? entry.models
          : entry.selectedModel
            ? [entry.selectedModel]
            : [];
        const filtered = q
          ? rawModels.filter(
              (m) => m.toLowerCase().includes(q) || entry.name.toLowerCase().includes(q)
            )
          : rawModels;
        return { entry, models: filtered };
      })
      .filter((g) => g.models.length > 0);
  }, [inventory, query]);

  const handlePick = (entry: SavedProviderEntry, model: string) => {
    onSelect(entry.id, model, entry);
    setRecent((prev) => {
      const existing = prev.find(
        (r) => r.providerId === entry.id && r.model === model
      );
      const next = [
        {
          providerId: entry.id,
          providerName: entry.name,
          model,
          starred: existing?.starred ?? false
        },
        ...prev.filter((r) => !(r.providerId === entry.id && r.model === model))
      ].slice(0, 6);
      saveRecent(next);
      return next;
    });
    setOpen(false);
    setQuery("");
  };

  const toggleStar = (providerId: string, model: string) => {
    setRecent((prev) => {
      const next = prev.map((r) =>
        r.providerId === providerId && r.model === model
          ? { ...r, starred: !r.starred }
          : r
      );
      saveRecent(next);
      return next;
    });
  };

  const filteredRecent = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return recent;
    return recent.filter(
      (r) =>
        r.model.toLowerCase().includes(q) ||
        r.providerName.toLowerCase().includes(q)
    );
  }, [recent, query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 items-center gap-1.5 rounded-xl border border-subtle bg-panel/90 px-2.5 text-[11px] font-medium transition hover:border-accent/50"
      >
        <span className="max-w-[96px] truncate text-muted">
          {activeEntry ? activeEntry.name.replace(" CLI", "") : "Model"}
        </span>
        <span className="text-muted/50">/</span>
        <span className="max-w-[160px] truncate font-semibold text-primary">
          {activeModel ? shortModel(activeModel) : activeEntry?.selectedModel ? shortModel(activeEntry.selectedModel) : "Select model"}
        </span>
        <ChevronDown className="h-3 w-3 shrink-0 text-muted" />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: direction === "up" ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: direction === "up" ? 6 : -6, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={`glass-surface absolute z-50 w-80 overflow-hidden rounded-2xl border border-subtle bg-panel/95 shadow-2xl backdrop-blur-xl ${
              direction === "up" ? "bottom-full mb-2" : "top-full mt-2"
            } ${align === "right" ? "right-0" : "left-0"}`}
          >
            {/* Search */}
            <div className="border-b border-subtle p-2">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search models"
                  className="w-full rounded-xl border border-subtle bg-canvas py-1.5 pl-8 pr-2.5 text-xs text-primary outline-none focus:border-accent"
                />
              </div>
            </div>

            {/* List */}
            <div className="max-h-72 overflow-y-auto p-1.5">
              {groups.length === 0 && filteredRecent.length === 0 ? (
                <div className="px-3 py-6 text-center">
                  <div className="text-xs font-medium text-primary">
                    {inventory.length === 0
                      ? "No providers saved yet"
                      : "No matching models"}
                  </div>
                  <p className="mt-1 text-[11px] text-muted">
                    {inventory.length === 0
                      ? "Add a CLI (OpenCode, Codex) or API provider in Settings to pick models here."
                      : "Try a different search term or refresh discovery in Settings."}
                  </p>
                  {inventory.length === 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        onOpenProviders();
                      }}
                      className="orange-cta mt-3 rounded-xl px-3.5 py-1.5 text-[11px] font-semibold"
                    >
                      Open Providers
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {filteredRecent.length > 0 && (
                    <div className="mb-1.5">
                      <div className="px-2 py-1 text-[10px] font-semibold text-muted">
                        Recent
                      </div>
                      {filteredRecent.slice(0, 3).map((r) => {
                        const target = inventory.find((e) => e.id === r.providerId);
                        if (!target) return null;
                        const isActive =
                          activeProviderId === r.providerId && activeModel === r.model;
                        return (
                          <div
                            key={`recent-${r.providerId}-${r.model}`}
                            onClick={() => handlePick(target, r.model)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") handlePick(target, r.model);
                            }}
                            className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                              isActive
                                ? "bg-elevated text-primary"
                                : "hover:bg-elevated/70 text-primary/90"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <span className="truncate font-mono text-[11px] font-semibold">
                                {shortModel(r.model)}
                              </span>
                              <span className="ml-1.5 text-[10px] text-muted">
                                · {r.providerName.replace(" CLI", "")}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleStar(r.providerId, r.model);
                              }}
                              className="text-muted hover:text-accent"
                              aria-label="Favorite model"
                            >
                              <Star
                                className={`h-3 w-3 ${
                                  r.starred ? "fill-accent text-accent" : ""
                                }`}
                              />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {groups.map(({ entry, models }) => (
                    <div key={entry.id} className="mb-1.5 last:mb-0">
                      <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold text-muted">
                        <span className="flex items-center gap-1">
                          {entry.isCli ? (
                            <Terminal className="h-3 w-3 text-accent" />
                          ) : (
                            <Zap className="h-3 w-3 text-verified" />
                          )}
                          {entry.name}
                        </span>
                        <span className="font-mono text-[9px] uppercase">
                          {entry.isCli ? "CLI" : "API"}
                        </span>
                      </div>
                      {models.slice(0, 30).map((m) => {
                        const isActive =
                          activeProviderId === entry.id && activeModel === m;
                        return (
                          <button
                            key={`${entry.id}-${m}`}
                            type="button"
                            onClick={() => handlePick(entry, m)}
                            className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left font-mono text-[11px] transition ${
                              isActive
                                ? "bg-accent/15 font-semibold text-accent"
                                : "text-primary/90 hover:bg-elevated/70"
                            }`}
                          >
                            <span className="truncate">{shortModel(m)}</span>
                            <span className="ml-2 shrink-0 text-[9px] text-muted">
                              {m.includes("/") ? m.split("/")[0] : ""}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </>
              )}
            </div>

            {/* Footer: Animated Sliding None | Thinking toggle */}
            <div className="border-t border-subtle bg-elevated/30 p-2">
              <div className="relative grid grid-cols-2 rounded-xl border border-subtle bg-canvas/70 p-0.5 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => onToggleThinking(false)}
                  className={`relative z-10 flex items-center justify-center rounded-lg py-1.5 transition-colors duration-200 ${
                    !thinking ? "text-primary" : "text-muted hover:text-primary"
                  }`}
                >
                  {!thinking && (
                    <motion.span
                      layoutId="thinkingModePill"
                      transition={{ type: "spring", stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-lg border border-primary/25 bg-elevated shadow-sm"
                    />
                  )}
                  <span className="relative z-10">None</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleThinking(true)}
                  className={`relative z-10 flex items-center justify-center gap-1 rounded-lg py-1.5 transition-colors duration-200 ${
                    thinking ? "text-accent" : "text-muted hover:text-primary"
                  }`}
                >
                  {thinking && (
                    <motion.span
                      layoutId="thinkingModePill"
                      transition={{ type: "spring", stiffness: 460, damping: 34 }}
                      className="absolute inset-0 rounded-lg border border-accent/50 bg-accent/15 shadow-sm"
                    />
                  )}
                  <Sparkles className="relative z-10 h-3 w-3" />
                  <span className="relative z-10">Thinking</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
