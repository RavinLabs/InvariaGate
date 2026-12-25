import { z } from "zod";
import { createLibrary, defineComponent } from "@openuidev/react-lang";
import type { RunResult } from "../types";

const ProofStack = defineComponent({
  name: "ProofStack",
  props: z.object({
    children: z.array(z.any())
  }),
  description: "Vertical layout container for InvariaGate OpenUI Lang proof cards.",
  component: ({ props, renderNode }) => (
    <div className="space-y-3">
      {(props.children ?? []).map((child: unknown, idx: number) => (
        <div key={idx}>{renderNode(child as never)}</div>
      ))}
    </div>
  )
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
      <div className={`rounded border px-4 py-3 ${color}`}>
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
    <div className="rounded border border-blocked/40 bg-panel px-4 py-3">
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
      className={`flex items-center justify-between rounded border px-3 py-2 font-mono text-xs ${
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
    <div className="rounded border border-subtle bg-panel px-4 py-3 text-xs">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-primary">Audit Receipt</span>
        <span className="font-mono text-[10px] text-muted">retries={props.retries}</span>
      </div>
      <div className="mt-1 text-muted">{props.summary}</div>
      <div className="mt-1.5 font-mono text-[10px] text-verified">sha256: {props.hash}</div>
    </div>
  )
});

export const invariaGateLibrary = createLibrary({
  root: "ProofStack",
  components: [ProofStack, VerdictBanner, PolicyRuleCard, StateComparisonCard, ReceiptCard]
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
