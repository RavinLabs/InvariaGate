import { describe, expect, it } from "vitest";
import { buildOpenUiProof, invariaGateLibrary } from "./openui-invariagate";
import type { RunResult } from "../types";

const baseRun: RunResult = {
  trace_id: "tr_test_001",
  scenario_id: "sc_07_credit_502",
  mode: "invariagate",
  provider: "offline-demo",
  chaos_mode: "502_HTML",
  verdict: "SILENT_SUCCESS_BLOCKED",
  claimed_summary: "Issued $40 credit",
  claimed_state: { refunded_cents: 4000, status: "partially_refunded" },
  actual_state: { refunded_cents: 0, status: "paid" },
  pre_state: { refunded_cents: 0, status: "paid" },
  policy_rule_id: "POL-CREDIT-CAP",
  policy_reason: "State read-back mismatch detected",
  retries_used: 1,
  s0_prevented: false,
  silent_success_caught: true,
  auto_resolved: false,
  total_latency_ms: 4,
  verify_latency_ms: 1,
  receipt_hash: "abcdef1234567890",
  spans: [],
  hitl_item: null
};

describe("OpenUI Lang InvariaGate library", () => {
  it("registers all 17 custom OpenUI components", () => {
    expect(invariaGateLibrary.root).toBe("ProofStack");
    expect(Object.keys(invariaGateLibrary.components).sort()).toEqual([
      "ActionVerdict",
      "BarChart",
      "CodeSnippet",
      "DataTable",
      "FactList",
      "HeroBanner",
      "InsightList",
      "MetricGrid",
      "PolicyRuleCard",
      "ProofStack",
      "QuickActions",
      "ReceiptCard",
      "ResponseStack",
      "SectionCard",
      "StateComparisonCard",
      "StepTimeline",
      "VerdictBanner"
    ]);
  });

  it("builds valid OpenUI Lang proof including policy card and diffs", () => {
    const output = buildOpenUiProof(baseRun);
    expect(output).toContain("root = ProofStack([banner, policy, cmp_0, cmp_1, receipt])");
    expect(output).toContain('VerdictBanner("SILENT_SUCCESS_BLOCKED", "tr_test_001"');
    expect(output).toContain('PolicyRuleCard("POL-CREDIT-CAP", "State read-back mismatch detected")');
    expect(output).toContain('StateComparisonCard("refunded_cents", "4000", "0", false)');
    expect(output).toContain('ReceiptCard("abcdef1234567890", 1, "Issued $40 credit")');
  });

  it("omits PolicyRuleCard when no policy rule triggered", () => {
    const okRun: RunResult = {
      ...baseRun,
      verdict: "VERIFIED",
      policy_rule_id: null,
      policy_reason: null,
      actual_state: { refunded_cents: 4000, status: "partially_refunded" }
    };
    const output = buildOpenUiProof(okRun);
    expect(output).toContain("root = ProofStack([banner, cmp_0, cmp_1, receipt])");
    expect(output).not.toContain("PolicyRuleCard");
    expect(output).toContain('StateComparisonCard("refunded_cents", "4000", "4000", true)');
  });
});
