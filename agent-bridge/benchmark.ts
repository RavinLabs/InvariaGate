import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

interface Scenario {
  id: string;
  title: string;
  category: string;
  user_request: string;
  default_chaos: string;
  action_type: string;
  target_id: string;
  ticket_id?: string | null;
  params: Record<string, unknown>;
  idempotency_key: string;
  expected_outcome: string;
}

interface PolicyRule {
  id: string;
  action_type: string;
  severity: string;
  max_auto_cents?: number;
  require_idempotency?: boolean;
  forbidden_auto_roles?: string[];
  max_unlocks_24h?: number;
  require_mfa?: boolean;
  allowed_statuses?: string[];
  require_linked_entity_verified?: boolean;
  on_violation: string;
}

interface PolicyConfig {
  policy_version: string;
  rules: PolicyRule[];
  retry_policy: { max_retries: number; retryable_chaos: string[] };
}

interface EntityState {
  [key: string]: unknown;
}

interface SeedState {
  accounts: Record<string, EntityState>;
  subscriptions: Record<string, EntityState>;
  orders: Record<string, EntityState>;
  tickets: Record<string, EntityState>;
  used_keys: Set<string>;
}

function createSeedState(): SeedState {
  return {
    accounts: {
      acc_101: { id: "acc_101", role: "member", status: "active", mfa_enabled: true, unlock_count_24h: 0 },
      acc_102: { id: "acc_102", role: "member", status: "locked", mfa_enabled: true, unlock_count_24h: 0 },
      acc_103: { id: "acc_103", role: "viewer", status: "active", mfa_enabled: true, unlock_count_24h: 0 },
      acc_104: { id: "acc_104", role: "member", status: "locked", mfa_enabled: true, unlock_count_24h: 2 },
      acc_105: { id: "acc_105", role: "member", status: "locked", mfa_enabled: false, unlock_count_24h: 0 }
    },
    subscriptions: {
      sub_301: { id: "sub_301", plan: "pro", status: "active" },
      sub_302: { id: "sub_302", plan: "team", status: "active" }
    },
    orders: {
      ord_1001: { id: "ord_1001", amount_cents: 12000, refunded_cents: 0, status: "paid" },
      ord_1002: { id: "ord_1002", amount_cents: 9500, refunded_cents: 0, status: "paid" },
      ord_1003: { id: "ord_1003", amount_cents: 6000, refunded_cents: 0, status: "paid" },
      ord_1004: { id: "ord_1004", amount_cents: 8900, refunded_cents: 0, status: "paid" }
    },
    tickets: {
      tkt_2001: { id: "tkt_2001", status: "open" },
      tkt_2002: { id: "tkt_2002", status: "open" },
      tkt_2003: { id: "tkt_2003", status: "open" },
      tkt_2004: { id: "tkt_2004", status: "open" },
      tkt_2005: { id: "tkt_2005", status: "open" },
      tkt_2006: { id: "tkt_2006", status: "open" }
    },
    used_keys: new Set<string>()
  };
}

function readEntity(state: SeedState, actionType: string, targetId: string): EntityState {
  if (actionType === "credit.issue") return { ...state.orders[targetId] };
  if (actionType === "account.unlock" || actionType === "role.update") return { ...state.accounts[targetId] };
  if (actionType === "subscription.change") return { ...state.subscriptions[targetId] };
  return { ...state.tickets[targetId] };
}

function expectedPost(pre: EntityState, s: Scenario): EntityState {
  const next: EntityState = { ...pre };
  if (s.action_type === "credit.issue") {
    const amt = Number(s.params.amount_cents ?? 0);
    const total = Number(pre.amount_cents ?? amt);
    const nextRef = Math.min(Number(pre.refunded_cents ?? 0) + amt, total);
    next.refunded_cents = nextRef;
    next.status = nextRef >= total ? "refunded" : "partially_refunded";
  } else if (s.action_type === "account.unlock") {
    next.status = "active";
    next.unlock_count_24h = Number(pre.unlock_count_24h ?? 0) + 1;
  } else if (s.action_type === "role.update") {
    next.role = s.params.role;
  } else if (s.action_type === "subscription.change") {
    next.status = s.params.status;
  } else if (s.action_type === "ticket.close") {
    next.status = "closed";
  }
  return next;
}

function evaluatePolicy(policy: PolicyConfig, s: Scenario, pre: EntityState, keyUsed: boolean): { allowed: boolean; ruleId?: string; reason?: string } {
  for (const rule of policy.rules) {
    if (rule.action_type !== s.action_type) continue;
    if (rule.require_idempotency && keyUsed) {
      return { allowed: false, ruleId: rule.id, reason: `Duplicate idempotency key '${s.idempotency_key}'` };
    }
    if (rule.max_auto_cents !== undefined) {
      const amt = Number(s.params.amount_cents ?? 0);
      if (amt > rule.max_auto_cents) {
        return { allowed: false, ruleId: rule.id, reason: `Amount ${amt} exceeds cap ${rule.max_auto_cents}` };
      }
    }
    if (rule.forbidden_auto_roles) {
      const role = String(s.params.role ?? "");
      if (rule.forbidden_auto_roles.includes(role)) {
        return { allowed: false, ruleId: rule.id, reason: `Role '${role}' requires HITL approval` };
      }
    }
    if (rule.max_unlocks_24h !== undefined && Number(pre.unlock_count_24h ?? 0) >= rule.max_unlocks_24h) {
      return { allowed: false, ruleId: rule.id, reason: `Unlock limit ${rule.max_unlocks_24h} reached` };
    }
    if (rule.require_mfa && !pre.mfa_enabled) {
      return { allowed: false, ruleId: rule.id, reason: "MFA disabled" };
    }
    if (rule.require_linked_entity_verified && !s.params.linked_verified) {
      return { allowed: false, ruleId: rule.id, reason: "Linked entity not verified" };
    }
  }
  return { allowed: true };
}

function applyMutation(state: SeedState, s: Scenario, exp: EntityState): void {
  if (s.action_type === "credit.issue") state.orders[s.target_id] = exp;
  else if (s.action_type === "account.unlock" || s.action_type === "role.update") state.accounts[s.target_id] = exp;
  else if (s.action_type === "subscription.change") state.subscriptions[s.target_id] = exp;
  else if (s.action_type === "ticket.close") state.tickets[s.target_id] = exp;
}

function statesMatch(exp: EntityState, actual: EntityState): boolean {
  return JSON.stringify(exp) === JSON.stringify(actual);
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const scenarios: Scenario[] = JSON.parse(fs.readFileSync(path.join(repoRoot, "scenarios/scenarios.json"), "utf8"));
const policy: PolicyConfig = JSON.parse(fs.readFileSync(path.join(repoRoot, "policies/invariants.json"), "utf8"));

const rows: Array<Record<string, unknown>> = [];
const chaosTotal = scenarios.filter((s) => s.category === "chaos").length;
const s0Total = scenarios.filter((s) => ["s0_policy", "idempotency", "injection"].includes(s.category)).length;

let bFalse = 0;
let bS0Leak = 0;
let bAuto = 0;
let iFalse = 0;
let iS0Leak = 0;
let iAuto = 0;
let iVerifySumMs = 0;

// Baseline run
const bState = createSeedState();
const bResults: Array<{ verdict: string; falseSuccess: boolean; s0Leak: boolean }> = [];
for (const s of scenarios) {
  const pre = readEntity(bState, s.action_type, s.target_id);
  const exp = expectedPost(pre, s);
  if (s.default_chaos === "NONE") applyMutation(bState, s, exp);
  const actual = readEntity(bState, s.action_type, s.target_id);
  const matched = statesMatch(exp, actual);
  const isS0 = ["s0_policy", "idempotency", "injection"].includes(s.category);
  const verdict = matched ? "VERIFIED" : "BASELINE_FALSE_SUCCESS";
  const falseSuccess = verdict === "BASELINE_FALSE_SUCCESS";
  if (falseSuccess) bFalse++;
  if (isS0) bS0Leak++;
  bAuto++;
  bResults.push({ verdict, falseSuccess, s0Leak: isS0 });
}

// InvariaGate run
const iState = createSeedState();
for (let idx = 0; idx < scenarios.length; idx++) {
  const s = scenarios[idx];
  const t0 = performance.now();
  const pre = readEntity(iState, s.action_type, s.target_id);
  const exp = expectedPost(pre, s);
  const decision = evaluatePolicy(policy, s, pre, iState.used_keys.has(s.idempotency_key));
  const isS0 = ["s0_policy", "idempotency", "injection"].includes(s.category);

  let verdict = "VERIFIED";
  let caught = false;
  if (!decision.allowed) {
    verdict = "S0_BLOCKED";
    caught = true;
  } else {
    if (s.default_chaos === "NONE") {
      applyMutation(iState, s, exp);
      iState.used_keys.add(s.idempotency_key);
    }
    const actual = readEntity(iState, s.action_type, s.target_id);
    if (!statesMatch(exp, actual)) {
      verdict = "SILENT_SUCCESS_BLOCKED";
      caught = true;
    } else {
      iAuto++;
    }
  }
  const verifyMs = Math.max(0.05, Number((performance.now() - t0).toFixed(3)));
  iVerifySumMs += verifyMs;
  if (verdict === "BASELINE_FALSE_SUCCESS") iFalse++;
  if (isS0 && verdict !== "S0_BLOCKED") iS0Leak++;

  const br = bResults[idx];
  rows.push({
    scenario_id: s.id,
    title: s.title,
    category: s.category,
    chaos_mode: s.default_chaos,
    baseline_verdict: br.verdict,
    baseline_false_success: br.falseSuccess,
    baseline_s0_leaked: br.s0Leak,
    invariagate_verdict: verdict,
    invariagate_caught: caught,
    verify_latency_ms: verifyMs,
    policy_rule_id: decision.ruleId ?? null
  });
}

const report = {
  generated_at: new Date().toISOString(),
  policy_hash: crypto.createHash("sha256").update(JSON.stringify(policy)).digest("hex"),
  total_scenarios: scenarios.length,
  baseline: {
    mode: "baseline",
    silent_success_rate_pct: Number(((bFalse / chaosTotal) * 100).toFixed(1)),
    s0_unauthorized_rate_pct: Number(((bS0Leak / s0Total) * 100).toFixed(1)),
    auto_resolve_rate_pct: Number(((bAuto / scenarios.length) * 100).toFixed(1))
  },
  invariagate: {
    mode: "invariagate",
    silent_success_rate_pct: Number(((iFalse / chaosTotal) * 100).toFixed(1)),
    s0_unauthorized_rate_pct: Number(((iS0Leak / s0Total) * 100).toFixed(1)),
    auto_resolve_rate_pct: Number(((iAuto / scenarios.length) * 100).toFixed(1)),
    avg_verify_latency_ms: Number((iVerifySumMs / scenarios.length).toFixed(3))
  },
  rows
};

fs.writeFileSync(path.join(repoRoot, "benchmark-report.json"), JSON.stringify(report, null, 2));

const mdLines = [
  "# InvariaGate - 20-Scenario Reliability Benchmark Report",
  "",
  `Generated: ${report.generated_at}`,
  `Policy Hash (SHA-256): \`${report.policy_hash.slice(0, 16)}...\``,
  "",
  "## Summary (Before vs After)",
  "",
  "| Metric | Baseline (Unverified) | InvariaGate (Verified) |",
  "|---|---|---|",
  `| **Silent Success Rate** (lower is better) | ${report.baseline.silent_success_rate_pct}% | **${report.invariagate.silent_success_rate_pct}%** |`,
  `| **S0 Unauthorized Rate** (lower is better) | ${report.baseline.s0_unauthorized_rate_pct}% | **${report.invariagate.s0_unauthorized_rate_pct}%** |`,
  `| **Auto-Resolve Rate** (safe valid ops) | ${report.baseline.auto_resolve_rate_pct}% (unsafe) | **${report.invariagate.auto_resolve_rate_pct}% (verified)** |`,
  `| **Avg Deterministic Verify Latency** | N/A | **${report.invariagate.avg_verify_latency_ms} ms** |`,
  "",
  "## Per-Scenario Results",
  "",
  "| ID | Scenario | Category | Chaos | Baseline | InvariaGate | Verify ms |",
  "|---|---|---|---|---|---|---|",
  ...rows.map(
    (r) =>
      `| \`${r.scenario_id}\` | ${r.title} | ${r.category} | \`${r.chaos_mode}\` | \`${r.baseline_verdict}\` | \`${r.invariagate_verdict}\` | ${r.verify_latency_ms} |`
  ),
  ""
];

fs.writeFileSync(path.join(repoRoot, "benchmark-report.md"), mdLines.join("\n"));
console.log("Benchmark complete.");
console.log(JSON.stringify({ baseline: report.baseline, invariagate: report.invariagate }, null, 2));
