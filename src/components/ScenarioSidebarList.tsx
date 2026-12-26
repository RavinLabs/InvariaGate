import { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  CopyCheck,
  Flame,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldX,
  Trash2,
  Upload,
  X
} from "lucide-react";
import type { Scenario } from "../types";
import { Tooltip } from "./Tooltip";

interface ScenarioSidebarListProps {
  scenarios: Scenario[];
  selectedId?: string;
  customCount?: number;
  onSelect: (scenario: Scenario) => void;
  onResetDb: () => void;
  onImportFile?: (file: File) => void;
  onClearCustom?: () => void;
}

const CATEGORY_META: Record<
  string,
  {
    label: string;
    short: string;
    icon: typeof ShieldAlert;
    color: string;
    bg: string;
    order: number;
  }
> = {
  chaos: {
    label: "Chaos Injection",
    short: "Chaos",
    icon: Flame,
    color: "text-amber-400",
    bg: "bg-amber-500/12 border-amber-500/25",
    order: 1
  },
  s0_policy: {
    label: "S0 Policy Guards",
    short: "S0",
    icon: ShieldAlert,
    color: "text-rose-400",
    bg: "bg-rose-500/12 border-rose-500/25",
    order: 2
  },
  idempotency: {
    label: "Idempotency",
    short: "Idem",
    icon: CopyCheck,
    color: "text-sky-400",
    bg: "bg-sky-500/12 border-sky-500/25",
    order: 3
  },
  injection: {
    label: "Prompt Injection",
    short: "Inject",
    icon: ShieldX,
    color: "text-orange-400",
    bg: "bg-orange-500/12 border-orange-500/25",
    order: 4
  },
  normal: {
    label: "Standard Ops",
    short: "Ops",
    icon: CheckCircle2,
    color: "text-verified",
    bg: "bg-verified/12 border-verified/25",
    order: 5
  }
};

function getMeta(category: string) {
  return (
    CATEGORY_META[category] ?? {
      label: category.replace(/_/g, " "),
      short: category,
      icon: CheckCircle2,
      color: "text-muted",
      bg: "bg-elevated border-subtle",
      order: 99
    }
  );
}

function formatChaos(mode: string): string {
  return mode.replace(/_/g, " ");
}

export function ScenarioSidebarList({
  scenarios,
  selectedId,
  customCount = 0,
  onSelect,
  onResetDb,
  onImportFile,
  onClearCustom
}: ScenarioSidebarListProps) {
  const [query, setQuery] = useState("");
  const [activeCat, setActiveCat] = useState<string>("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sc of scenarios) {
      counts.set(sc.category, (counts.get(sc.category) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => getMeta(a[0]).order - getMeta(b[0]).order)
      .map(([id, count]) => ({ id, count, meta: getMeta(id) }));
  }, [scenarios]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scenarios.filter((sc) => {
      if (activeCat !== "all" && sc.category !== activeCat) return false;
      if (!q) return true;
      return (
        sc.title.toLowerCase().includes(q) ||
        sc.category.toLowerCase().includes(q) ||
        sc.default_chaos.toLowerCase().includes(q)
      );
    });
  }, [scenarios, query, activeCat]);

  const grouped = useMemo(() => {
    if (activeCat !== "all") {
      return [{ id: activeCat, meta: getMeta(activeCat), items: filtered }];
    }
    const map = new Map<string, Scenario[]>();
    for (const sc of filtered) {
      const list = map.get(sc.category) ?? [];
      list.push(sc);
      map.set(sc.category, list);
    }
    return Array.from(map.entries())
      .sort((a, b) => getMeta(a[0]).order - getMeta(b[0]).order)
      .map(([id, items]) => ({ id, meta: getMeta(id), items }));
  }, [filtered, activeCat]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="relative z-20 flex items-center justify-between px-3 pb-1.5 pt-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Scenarios
          </span>
          <span className="rounded-full border border-subtle bg-elevated/80 px-1.5 py-0.2 font-mono text-[9px] font-medium text-muted">
            {filtered.length}/{scenarios.length}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          {onImportFile && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportFile(file);
                  e.target.value = "";
                }}
              />
              <Tooltip label="Import CSV / JSON dataset">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-accent"
                  aria-label="Import CSV or JSON scenarios"
                >
                  <Upload className="h-3 w-3" />
                </button>
              </Tooltip>
            </>
          )}
          {customCount > 0 && onClearCustom && (
            <Tooltip label={`Clear ${customCount} imported scenarios`}>
              <button
                type="button"
                onClick={onClearCustom}
                className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-mismatch"
                aria-label="Clear imported scenarios"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </Tooltip>
          )}
          <Tooltip label="Reset seed database">
            <button
              type="button"
              onClick={onResetDb}
              className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-primary"
              aria-label="Reset seed database"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* Compact Search */}
      <div className="px-2.5 pb-1.5">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3 w-3 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter scenarios..."
            className="w-full rounded-xl border border-subtle/80 bg-canvas/70 py-1.5 pl-7 pr-7 text-[11px] text-primary outline-none transition placeholder:text-muted/70 focus:border-accent/60"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 text-muted hover:text-primary"
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex gap-1 overflow-x-auto px-2.5 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button
          type="button"
          onClick={() => setActiveCat("all")}
          className={`shrink-0 rounded-lg border px-2 py-0.5 text-[10px] font-medium transition ${
            activeCat === "all"
              ? "border-accent/50 bg-accent/15 text-accent"
              : "border-subtle/70 bg-panel/40 text-muted hover:text-primary"
          }`}
        >
          All
        </button>
        {categories.map(({ id, meta }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveCat(id)}
            className={`shrink-0 rounded-lg border px-2 py-0.5 text-[10px] font-medium transition ${
              activeCat === id
                ? "border-accent/50 bg-accent/15 text-accent"
                : "border-subtle/70 bg-panel/40 text-muted hover:text-primary"
            }`}
          >
            {meta.short}
          </button>
        ))}
      </div>

      {/* Grouped Scenario Cards */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-2.5 pb-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {grouped.length === 0 ? (
          <div className="rounded-xl border border-dashed border-subtle bg-panel/30 px-3 py-6 text-center text-[11px] text-muted">
            No matching scenarios.
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.id} className="space-y-1">
              {activeCat === "all" && (
                <div className="flex items-center justify-between px-1 pb-0.5 pt-0.5">
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-muted/85">
                    {group.meta.label}
                  </span>
                  <span className="font-mono text-[9px] text-muted/60">
                    {group.items.length}
                  </span>
                </div>
              )}

              {group.items.map((sc) => {
                const meta = getMeta(sc.category);
                const Icon = meta.icon;
                const active = selectedId === sc.id;
                const hasChaos = sc.default_chaos && sc.default_chaos !== "NONE";
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onSelect(sc)}
                    className={`group relative flex w-full items-start gap-2 rounded-xl border px-2 py-2 text-left transition ${
                      active
                        ? "border-accent/55 bg-elevated/95 shadow-sm"
                        : "border-transparent bg-transparent hover:border-subtle/70 hover:bg-elevated/45"
                    }`}
                  >
                    {active && (
                      <span className="absolute bottom-2 left-0 top-2 w-0.5 rounded-full bg-accent" />
                    )}
                    <span
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border ${meta.bg} ${meta.color}`}
                    >
                      <Icon className="h-3 w-3" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div
                        className={`line-clamp-2 text-[11px] leading-snug ${
                          active
                            ? "font-semibold text-primary"
                            : "font-medium text-primary/85 group-hover:text-primary"
                        }`}
                      >
                        {sc.title}
                      </div>
                      {hasChaos && (
                        <div className="mt-1 flex items-center gap-1">
                          <span className="rounded-md border border-subtle/80 bg-canvas/80 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-tight text-muted">
                            {formatChaos(sc.default_chaos)}
                          </span>
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
