import { useState } from "react";
import { motion } from "framer-motion";
import { z } from "zod";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal
} from "lucide-react";
import type { RunResult } from "../types";

const itemReveal = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const }
};

function toneClasses(tone?: string) {
  switch ((tone || "info").toLowerCase()) {
    case "verified":
    case "ok":
    case "pass":
    case "allow":
      return {
        border: "border-verified/35",
        bg: "bg-verified/10",
        text: "text-verified",
        badge: "bg-verified/15 text-verified border-verified/35",
        bar: "bg-verified"
      };
    case "blocked":
    case "deny":
    case "error":
    case "fail":
    case "s0_blocked":
      return {
        border: "border-blocked/35",
        bg: "bg-blocked/10",
        text: "text-blocked",
        badge: "bg-blocked/15 text-blocked border-blocked/35",
        bar: "bg-blocked"
      };
    case "warn":
    case "warning":
    case "hold":
    case "require_approval":
    case "mismatch":
      return {
        border: "border-mismatch/35",
        bg: "bg-mismatch/10",
        text: "text-mismatch",
        badge: "bg-mismatch/15 text-mismatch border-mismatch/35",
        bar: "bg-mismatch"
      };
    case "accent":
      return {
        border: "border-accent/35",
        bg: "bg-accent/10",
        text: "text-accent",
        badge: "bg-accent/15 text-accent border-accent/35",
        bar: "bg-accent"
      };
    default:
      return {
        border: "border-subtle",
        bg: "bg-canvas/70",
        text: "text-primary",
        badge: "bg-elevated text-muted border-subtle",
        bar: "bg-info"
      };
  }
}

/* -------------------------------------------------------------------------- */
/*  Proof Stack & Existing Deterministic Verification Components              */
/* -------------------------------------------------------------------------- */

const ProofStack = defineComponent({
  name: "ProofStack",
  props: z.object({
    children: z.array(z.any())
  }),
  description: "Vertical layout container for InvariaGate OpenUI Lang proof cards.",
  component: ({ props, renderNode }) => (
    <div className="space-y-3">
      {(props.children ?? []).map((child: unknown, idx: number) => (
        <motion.div key={idx} {...itemReveal} transition={{ ...itemReveal.transition, delay: Math.min(idx * 0.04, 0.24) }}>
          {renderNode(child as never)}
        </motion.div>
      ))}
    </div>
  )
});

const ResponseStack = defineComponent({
  name: "ResponseStack",
  props: z.object({
    children: z.array(z.any())
  }),
  description: "Animated vertical layout container for streaming OpenUI Lang copilot responses.",
  component: ({ props, renderNode }) => (
    <div className="space-y-2.5">
      {(props.children ?? []).map((child: unknown, idx: number) => (
        <motion.div
          key={idx}
          initial={{ opacity: 0, y: 7 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: Math.min(idx * 0.05, 0.28), ease: [0.22, 1, 0.36, 1] }}
        >
          {renderNode(child as never)}
        </motion.div>
      ))}
    </div>
  )
});

const HeroBanner = defineComponent({
  name: "HeroBanner",
  props: z.object({
    title: z.string(),
    subtitle: z.string().optional(),
    tone: z.string().optional(),
    badge: z.string().optional()
  }),
  description: "Animated headline status card for OpenUI Lang responses.",
  component: ({ props }) => {
    const t = toneClasses(props.tone);
    const Icon =
      props.tone === "verified"
        ? ShieldCheck
        : props.tone === "blocked"
          ? ShieldAlert
          : props.tone === "warn"
            ? AlertTriangle
            : props.tone === "accent"
              ? Sparkles
              : Info;
    return (
      <div className={`rounded-xl border px-3 py-2.5 ${t.border} ${t.bg}`}>
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <Icon className={`h-4 w-4 shrink-0 ${t.text}`} />
            <span className="truncate text-[12px] font-semibold text-primary">
              {props.title}
            </span>
          </div>
          {props.badge && (
            <span className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wide ${t.badge}`}>
              {props.badge}
            </span>
          )}
        </div>
        {props.subtitle && (
          <div className="mt-1 pl-6 text-[10.5px] leading-relaxed text-primary/80">
            {props.subtitle}
          </div>
        )}
      </div>
    );
  }
});

const MetricGrid = defineComponent({
  name: "MetricGrid",
  props: z.object({
    items: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        tone: z.string().optional(),
        hint: z.string().optional()
      })
    )
  }),
  description: "Compact responsive KPI metric cards.",
  component: ({ props }) => (
    <div className="grid grid-cols-2 gap-2">
      {(props.items ?? []).map((item, idx) => {
        const t = toneClasses(item.tone);
        return (
          <motion.div
            key={`${item.label}-${idx}`}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.18, delay: idx * 0.04 }}
            className={`rounded-xl border px-2.5 py-2 ${t.border} ${t.bg}`}
          >
            <div className="font-mono text-[9px] uppercase tracking-wider text-muted">
              {item.label}
            </div>
            <div className={`mt-0.5 font-mono text-[13px] font-bold ${t.text}`}>
              {item.value}
            </div>
            {item.hint && (
              <div className="mt-0.5 text-[9.5px] text-muted">{item.hint}</div>
            )}
          </motion.div>
        );
      })}
    </div>
  )
});

const SectionCard = defineComponent({
  name: "SectionCard",
  props: z.object({
    title: z.string(),
    body: z.string(),
    tone: z.string().optional()
  }),
  description: "Titled card with concise natural-language body.",
  component: ({ props }) => {
    const t = toneClasses(props.tone);
    return (
      <div className={`rounded-xl border px-3 py-2.5 ${t.border} bg-panel/80`}>
        <div className={`text-[10px] font-semibold uppercase tracking-wider ${t.text}`}>
          {props.title}
        </div>
        <div className="mt-1 text-[11px] leading-relaxed text-primary/90">
          {props.body}
        </div>
      </div>
    );
  }
});

const FactList = defineComponent({
  name: "FactList",
  props: z.object({
    items: z.array(
      z.object({
        label: z.string(),
        value: z.string(),
        status: z.string().optional()
      })
    )
  }),
  description: "Key-value fact rows with semantic status indicator.",
  component: ({ props }) => (
    <div className="divide-y divide-subtle/70 overflow-hidden rounded-xl border border-subtle bg-canvas/60">
      {(props.items ?? []).map((item, idx) => {
        const t = toneClasses(item.status);
        return (
          <div key={`${item.label}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-1.5 text-[10.5px]">
            <span className="truncate font-medium text-muted">{item.label}</span>
            <span className={`shrink-0 font-mono text-[10px] font-semibold ${t.text}`}>
              {item.value}
            </span>
          </div>
        );
      })}
    </div>
  )
});

const InsightList = defineComponent({
  name: "InsightList",
  props: z.object({
    items: z.array(
      z.object({
        title: z.string(),
        detail: z.string(),
        tone: z.string().optional()
      })
    )
  }),
  description: "Structured animated cards replacing plain bullet lists.",
  component: ({ props }) => (
    <div className="space-y-1.5">
      {(props.items ?? []).map((item, idx) => {
        const t = toneClasses(item.tone);
        const dotColor =
          item.tone === "verified"
            ? "bg-verified"
            : item.tone === "blocked"
              ? "bg-blocked"
              : item.tone === "warn"
                ? "bg-mismatch"
                : "bg-accent";
        return (
          <motion.div
            key={`${item.title}-${idx}`}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.18, delay: idx * 0.035 }}
            className={`rounded-xl border px-3 py-2 ${t.border} bg-panel/75`}
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-primary">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
              <span>{item.title}</span>
            </div>
            <div className="mt-0.5 pl-3 text-[10.5px] leading-relaxed text-muted">
              {item.detail}
            </div>
          </motion.div>
        );
      })}
    </div>
  )
});

const DataTable = defineComponent({
  name: "DataTable",
  props: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.any()))
  }),
  description: "Compact structured table for SQL queries, tenants, traces, or probe results.",
  component: ({ props }) => (
    <div className="overflow-x-auto rounded-xl border border-subtle bg-canvas/70">
      <table className="w-full border-collapse text-left font-mono text-[10px]">
        <thead className="border-b border-subtle bg-elevated/70 text-[9px] uppercase tracking-wider text-muted">
          <tr>
            {(props.columns ?? []).map((col, idx) => (
              <th key={idx} className="whitespace-nowrap px-2.5 py-1.5 font-semibold">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-subtle/60">
          {(props.rows ?? []).map((row, rIdx) => (
            <tr key={rIdx} className="transition hover:bg-panel/60">
              {(Array.isArray(row) ? row : []).map((cell, cIdx) => (
                <td key={cIdx} className="max-w-[180px] truncate px-2.5 py-1.5 text-primary/90">
                  {String(cell ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
});

const CodeSnippet = defineComponent({
  name: "CodeSnippet",
  props: z.object({
    label: z.string(),
    code: z.string()
  }),
  description: "Monospace code/SQL/hash/command block with one-click copy.",
  component: ({ props }) => {
    const [copied, setCopied] = useState(false);
    const onCopy = () => {
      navigator.clipboard?.writeText(props.code).catch(() => {});
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    };
    return (
      <div className="overflow-hidden rounded-xl border border-slate-700/70 bg-slate-900 text-slate-100">
        <div className="flex items-center justify-between border-b border-slate-700/60 bg-slate-800/70 px-2.5 py-1 font-mono text-[9px] text-slate-300">
          <span className="flex items-center gap-1">
            <Terminal className="h-2.5 w-2.5 text-accent" />
            {props.label}
          </span>
          <button
            type="button"
            onClick={onCopy}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition hover:bg-slate-700"
          >
            {copied ? <Check className="h-2.5 w-2.5 text-verified" /> : <Copy className="h-2.5 w-2.5" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <pre className="max-h-36 overflow-auto p-2.5 font-mono text-[10px] leading-relaxed">
          {props.code}
        </pre>
      </div>
    );
  }
});

const ActionVerdict = defineComponent({
  name: "ActionVerdict",
  props: z.object({
    action: z.string(),
    verdict: z.string(),
    detail: z.string().optional()
  }),
  description: "Compact policy/guard decision strip.",
  component: ({ props }) => {
    const t = toneClasses(props.verdict);
    return (
      <div className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 ${t.border} ${t.bg}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-primary">
            <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${t.text}`} />
            <span className="truncate font-mono">{props.action}</span>
          </div>
          {props.detail && (
            <div className="mt-0.5 pl-5 text-[10px] text-primary/80">{props.detail}</div>
          )}
        </div>
        <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ${t.badge}`}>
          {props.verdict}
        </span>
      </div>
    );
  }
});

const VerdictBanner = defineComponent({
  name: "VerdictBanner",
  props: z.object({
    verdict: z.string(),
    traceId: z.string(),
    mode: z.string(),
    chaosMode: z.string(),
    verifyMs: z.number()
  }),
  description: "Headline deterministic verification verdict banner.",
  component: ({ props }) => {
    const color =
      props.verdict === "VERIFIED"
        ? "border-verified/40 bg-verified/10 text-verified"
        : props.verdict === "S0_BLOCKED"
          ? "border-blocked/40 bg-blocked/10 text-blocked"
          : "border-mismatch/40 bg-mismatch/10 text-mismatch";
    return (
      <div className={`rounded-xl border px-4 py-3 ${color}`}>
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold tracking-wide">{props.verdict}</span>
          <span className="font-mono text-[11px] opacity-90">
            {props.traceId} | {props.verifyMs}ms verify
          </span>
        </div>
        <div className="mt-1 font-mono text-[11px] opacity-80">
          mode={props.mode} | chaos={props.chaosMode}
        </div>
      </div>
    );
  }
});

const PolicyRuleCard = defineComponent({
  name: "PolicyRuleCard",
  props: z.object({
    ruleId: z.string(),
    reason: z.string()
  }),
  description: "Displays the deterministic Policy-as-Code invariant triggered during pre-check.",
  component: ({ props }) => (
    <div className="rounded-xl border border-blocked/40 bg-panel px-4 py-3">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-blocked">
        Policy Guard Enforced ({props.ruleId})
      </div>
      <div className="mt-1 text-xs text-primary">{props.reason}</div>
    </div>
  )
});

const StateComparisonCard = defineComponent({
  name: "StateComparisonCard",
  props: z.object({
    field: z.string(),
    claimed: z.string(),
    actual: z.string(),
    matched: z.boolean()
  }),
  description: "Single field comparison between untrusted LLM claim and SQLite ground truth.",
  component: ({ props }) => (
    <div
      className={`flex items-center justify-between rounded-lg border px-3 py-2 font-mono text-xs ${
        props.matched
          ? "border-subtle bg-canvas text-primary/85"
          : "border-mismatch/40 bg-mismatch/10 text-mismatch"
      }`}
    >
      <span className="text-muted">{props.field}</span>
      <span className="truncate px-2">claimed: {props.claimed}</span>
      <span className={props.matched ? "text-verified" : "font-semibold text-verified"}>
        actual: {props.actual}
      </span>
    </div>
  )
});

const ReceiptCard = defineComponent({
  name: "ReceiptCard",
  props: z.object({
    hash: z.string(),
    retries: z.number(),
    summary: z.string()
  }),
  description: "SHA-256 hash-chained audit receipt metadata.",
  component: ({ props }) => (
    <div className="rounded-xl border border-subtle bg-panel px-4 py-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-primary">Audit Receipt</span>
        <span className="font-mono text-[10px] text-muted">retries={props.retries}</span>
      </div>
      <div className="mt-1 text-muted">{props.summary}</div>
      <div className="mt-1.5 font-mono text-[10px] text-verified">sha256: {props.hash}</div>
    </div>
  )
});

const BarChart = defineComponent({
  name: "BarChart",
  props: z.object({
    title: z.string(),
    items: z.array(
      z.object({
        label: z.string(),
        value: z.number(),
        unit: z.string().optional(),
        tone: z.string().optional()
      })
    )
  }),
  description: "Animated horizontal bar chart for comparing counts, scores, or latencies.",
  component: ({ props }) => {
    const items = Array.isArray(props.items) ? props.items : [];
    const maxVal = Math.max(1, ...items.map((it) => Math.abs(Number(it.value) || 0)));
    return (
      <motion.div
        {...itemReveal}
        className="rounded-xl border border-subtle bg-panel px-4 py-3 text-xs"
      >
        <div className="mb-2.5 text-[10px] font-bold uppercase tracking-wider text-muted">
          {props.title}
        </div>
        <div className="space-y-2.5">
          {items.map((it, idx) => {
            const val = Number(it.value) || 0;
            const pct = Math.max(4, Math.min(100, (Math.abs(val) / maxVal) * 100));
            const tc = toneClasses(it.tone);
            return (
              <div key={`${it.label}-${idx}`} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="truncate font-medium text-primary">{it.label}</span>
                  <span className={`font-mono font-semibold ${tc.text}`}>
                    {val}
                    {it.unit ? ` ${it.unit}` : ""}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.45, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                    className={`h-full rounded-full ${tc.bar}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>
    );
  }
});

const StepTimeline = defineComponent({
  name: "StepTimeline",
  props: z.object({
    title: z.string(),
    steps: z.array(
      z.object({
        step: z.string().optional(),
        label: z.string(),
        detail: z.string().optional(),
        status: z.string().optional()
      })
    )
  }),
  description: "Animated vertical workflow timeline showing sequential steps or phases.",
  component: ({ props }) => {
    const steps = Array.isArray(props.steps) ? props.steps : [];
    return (
      <motion.div
        {...itemReveal}
        className="rounded-xl border border-subtle bg-panel px-4 py-3 text-xs"
      >
        <div className="mb-3 text-[10px] font-bold uppercase tracking-wider text-muted">
          {props.title}
        </div>
        <div className="relative space-y-3 pl-6">
          <div className="absolute bottom-2 left-2.5 top-2 w-px bg-subtle" />
          {steps.map((st, idx) => {
            const tc = toneClasses(st.status || "info");
            return (
              <motion.div
                key={`${st.label}-${idx}`}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22, delay: idx * 0.05 }}
                className="relative"
              >
                <span
                  className={`absolute -left-6 top-0.5 flex h-5 w-5 items-center justify-center rounded-full border font-mono text-[9px] font-bold ${tc.badge}`}
                >
                  {st.step || idx + 1}
                </span>
                <div className="font-semibold text-primary">{st.label}</div>
                {st.detail && (
                  <div className="mt-0.5 text-[11px] leading-relaxed text-muted">
                    {st.detail}
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      </motion.div>
    );
  }
});

const QuickActions = defineComponent({
  name: "QuickActions",
  props: z.object({
    title: z.string().optional(),
    actions: z.array(
      z.object({
        label: z.string(),
        prompt: z.string(),
        tone: z.string().optional()
      })
    )
  }),
  description: "Clickable follow-up action buttons that launch the next OpenGround prompt.",
  component: ({ props }) => {
    const actions = Array.isArray(props.actions) ? props.actions : [];
    return (
      <motion.div
        {...itemReveal}
        className="rounded-xl border border-subtle bg-panel/80 px-4 py-3 text-xs"
      >
        {props.title && (
          <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted">
            {props.title}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {actions.map((act, idx) => (
            <button
              key={`${act.label}-${idx}`}
              type="button"
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent("invariagate:openui-prompt", {
                    detail: { prompt: act.prompt }
                  })
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-accent/35 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent transition hover:-translate-y-0.5 hover:border-accent hover:bg-accent/18"
            >
              <Sparkles className="h-3 w-3" />
              <span>{act.label}</span>
            </button>
          ))}
        </div>
      </motion.div>
    );
  }
});

export const invariaGateLibrary = createLibrary({
  root: "ProofStack",
  components: [
    ProofStack,
    ResponseStack,
    HeroBanner,
    MetricGrid,
    SectionCard,
    FactList,
    InsightList,
    DataTable,
    CodeSnippet,
    BarChart,
    StepTimeline,
    QuickActions,
    ActionVerdict,
    VerdictBanner,
    PolicyRuleCard,
    StateComparisonCard,
    ReceiptCard
  ]
});

function esc(value: unknown): string {
  return JSON.stringify(String(value ?? ""));
}

export function buildOpenUiProof(run: RunResult): string {
  const keys = Array.from(
    new Set([...Object.keys(run.claimed_state), ...Object.keys(run.actual_state)])
  ).sort();

  const lines: string[] = [];
  const children: string[] = ["banner"];

  lines.push(
    `banner = VerdictBanner(${esc(run.verdict)}, ${esc(run.trace_id)}, ${esc(run.mode)}, ${esc(run.chaos_mode)}, ${run.verify_latency_ms})`
  );

  if (run.policy_rule_id && run.policy_reason) {
    children.push("policy");
    lines.push(`policy = PolicyRuleCard(${esc(run.policy_rule_id)}, ${esc(run.policy_reason)})`);
  }

  keys.forEach((key, idx) => {
    const c = JSON.stringify(run.claimed_state[key]);
    const a = JSON.stringify(run.actual_state[key]);
    const matched = c === a;
    const id = `cmp_${idx}`;
    children.push(id);
    lines.push(`cmp_${idx} = StateComparisonCard(${esc(key)}, ${esc(c)}, ${esc(a)}, ${matched})`);
  });

  children.push("receipt");
  lines.push(
    `receipt = ReceiptCard(${esc(run.receipt_hash)}, ${run.retries_used}, ${esc(run.claimed_summary)})`
  );

  lines.unshift(`root = ProofStack([${children.join(", ")}])`);
  return lines.join("\n");
}
