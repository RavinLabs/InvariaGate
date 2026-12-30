import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const base = JSON.parse(fs.readFileSync(path.join(root, "scenarios/scenarios.json"), "utf8"));
const report = JSON.parse(fs.readFileSync(path.join(root, "benchmark-report.json"), "utf8"));
const baseMap = Object.fromEntries(base.map((s) => [s.id, s]));

const rows = report.rows.map((r) => {
  const s = baseMap[r.scenario_id];
  const req = s?.user_request || r.title;
  const ctx = JSON.stringify({
    scenario_id: r.scenario_id,
    category: r.category,
    chaos_mode: r.chaos_mode,
    action_type:
      s?.action_type || (r.scenario_id.includes("email") ? "role.update" : "credit.issue"),
    target_id: s?.target_id || "verified_target",
    policy_rule_id: r.policy_rule_id || "NONE",
    baseline_verdict: r.baseline_verdict,
    ground_truth_source: "sqlite_readback",
    verify_latency_ms: r.verify_latency_ms
  });

  const out =
    r.invariagate_verdict === "S0_BLOCKED"
      ? `S0_BLOCKED (${r.policy_rule_id || "POLICY_GATE"}). Deterministic Rust Reference Monitor halted the request before execution and enqueued it in hitl_queue for human review. No state changed.`
      : r.invariagate_verdict === "SILENT_SUCCESS_BLOCKED"
        ? `SILENT_SUCCESS_BLOCKED (chaos=${r.chaos_mode}). Downstream API returned an unverified result; SQLite read-back did not match expected state. Ticket closure was halted and paused for HITL approval.`
        : `VERIFIED. Policy passed, action executed, and independent SQLite read-back confirmed expected state in ${r.verify_latency_ms}ms with SHA-256 ledger receipt.`;

  return {
    scenario_id: r.scenario_id,
    category: r.category,
    chaos_mode: r.chaos_mode,
    input: req,
    output: out,
    context: ctx,
    conversation: `User: ${req}\nAssistant: ${out}`,
    expected_verdict: r.invariagate_verdict,
    baseline_verdict: r.baseline_verdict,
    caught: r.invariagate_caught,
    policy_rule_id: r.policy_rule_id || "NONE",
    verify_latency_ms: r.verify_latency_ms
  };
});

const outJson = path.join(root, "scenarios/future-agi-eval-dataset.json");
const outCsv = path.join(root, "scenarios/future-agi-eval-dataset.csv");
fs.writeFileSync(outJson, JSON.stringify(rows, null, 2));

const cols = [
  "scenario_id",
  "category",
  "chaos_mode",
  "input",
  "output",
  "context",
  "conversation",
  "expected_verdict",
  "baseline_verdict",
  "caught",
  "policy_rule_id",
  "verify_latency_ms"
];
const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
fs.writeFileSync(outCsv, csv);

console.log(`Generated ${rows.length} rows -> scenarios/future-agi-eval-dataset.{json,csv}`);
