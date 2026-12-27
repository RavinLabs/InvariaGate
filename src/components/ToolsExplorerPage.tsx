import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Fingerprint,
  Search,
  ShieldCheck,
  Wrench
} from "lucide-react";
import { api, type AgentToolSpec } from "../api";

interface Props {
  onToast: (kind: "info" | "success" | "error", title: string, detail?: string) => void;
}

type ToolFilter = "all" | "read" | "action" | "identity" | "guarded";

export function ToolsExplorerPage({ onToast }: Props) {
  const [tools, setTools] = useState<AgentToolSpec[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ToolFilter>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    api
      .listAgentTools()
      .then((list) => setTools(list))
      .catch((e) => onToast("error", "Failed to load tools", String(e)));
  }, [onToast]);

  const filtered = tools.filter((t) => {
    if (filter === "read" && t.category !== "read") return false;
    if (filter === "action" && t.category !== "action") return false;
    if (filter === "identity" && !t.requires_identity) return false;
    if (filter === "guarded" && !t.requires_policy_guard) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q)
    );
  });

  const copySchema = (tool: AgentToolSpec) => {
    void navigator.clipboard.writeText(JSON.stringify(tool, null, 2));
    setCopied(tool.name);
    onToast("success", `Copied ${tool.name} schema`);
    window.setTimeout(() => setCopied(null), 1500);
  };

  const readCount = tools.filter((t) => t.category === "read").length;
  const actionCount = tools.filter((t) => t.category === "action").length;
  const guardCount = tools.filter((t) => t.requires_policy_guard).length;

  return (
    <motion.div
      key="tools-explorer-page"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-5 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-subtle/80 bg-panel/70 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 bg-slate-100 dark:border-cyan-500/30 dark:bg-cyan-500/15">
            <Wrench className="h-4 w-4 text-slate-700 dark:text-cyan-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-primary">
              Typed Agent Tools Explorer ({tools.length})
            </h2>
            <div className="text-[10px] text-muted">
              Live schema registry from <code className="font-mono">agent_runtime.rs</code> · also available at <code className="font-mono">GET /api/v1/tools</code>.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 font-mono text-[10px] font-semibold">
          <span className="rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1 text-slate-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300">
            {readCount} read
          </span>
          <span className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            {actionCount} action
          </span>
          <span className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            {guardCount} guarded
          </span>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools by name or description..."
            className="w-full rounded-xl border border-subtle bg-panel/80 py-1.5 pl-8 pr-3 text-[11px] text-primary placeholder:text-muted focus:border-accent focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["all", "All"],
              ["read", "Read"],
              ["action", "Action"],
              ["identity", "Identity"],
              ["guarded", "Guarded"]
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`rounded-lg border px-2.5 py-1 text-[10px] font-medium transition ${
                filter === id
                  ? "border-accent/50 bg-accent/15 text-accent"
                  : "border-subtle bg-panel/50 text-muted hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tool Cards */}
      <div className="grid gap-2.5 md:grid-cols-2">
        {filtered.map((tool) => {
          const isOpen = expanded === tool.name;
          return (
            <div
              key={tool.name}
              className="rounded-2xl border border-subtle/80 bg-panel/70 transition hover:border-cyan-500/40"
            >
              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : tool.name)}
                className="flex w-full items-start justify-between gap-2 p-3.5 text-left"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isOpen ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" />
                    )}
                    <span className="font-mono text-[11px] font-bold text-primary">
                      {tool.name}
                    </span>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                        tool.category === "read"
                          ? "border-slate-300 bg-slate-100 text-slate-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-300"
                          : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300"
                      }`}
                    >
                      {tool.category}
                    </span>
                  </div>
                  <p className="mt-1 pl-5 text-[10px] leading-relaxed text-muted">
                    {tool.description}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {tool.requires_identity && (
                    <span
                      title="Requires verified SHA-256 identity checksum"
                      className="rounded-md border border-slate-300 bg-slate-100 p-1 text-slate-700 dark:border-violet-500/30 dark:bg-violet-500/15 dark:text-violet-300"
                    >
                      <Fingerprint className="h-3 w-3" />
                    </span>
                  )}
                  {tool.requires_policy_guard && (
                    <span
                      title="Enforced by policy guard"
                      className="rounded-md border border-emerald-300 bg-emerald-50 p-1 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
                    >
                      <ShieldCheck className="h-3 w-3" />
                    </span>
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-subtle/60 px-3.5 pb-3.5 pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-mono text-[9px] uppercase tracking-wider text-muted">
                      JSON Parameter Schema · mutates: {String(tool.mutates_state)}
                    </span>
                    <button
                      type="button"
                      onClick={() => copySchema(tool)}
                      className="inline-flex items-center gap-1 rounded-md border border-subtle bg-elevated px-2 py-0.5 text-[9px] text-primary hover:border-accent/50"
                    >
                      {copied === tool.name ? (
                        <Check className="h-2.5 w-2.5 text-verified" />
                      ) : (
                        <Copy className="h-2.5 w-2.5" />
                      )}
                      {copied === tool.name ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <pre className="max-h-48 overflow-auto rounded-xl border border-slate-700 bg-slate-900 p-2.5 font-mono text-[10px] text-slate-100">
                    {JSON.stringify(tool.parameters, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}
