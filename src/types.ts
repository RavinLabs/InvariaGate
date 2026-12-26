export interface Scenario {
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

export interface SpanRecord {
  span_id: string;
  trace_id: string;
  parent_span_id?: string | null;
  step_order: number;
  span_name: string;
  span_kind: string;
  status: string;
  input_json?: string | null;
  output_json?: string | null;
  latency_ms: number;
  started_at: string;
}

export interface ContextSnapshot {
  id: string;
  trace_id: string;
  system_prompt: string;
  user_prompt: string;
  entity_state_json: string;
  policy_version: string;
  policy_hash: string;
  context_chars: number;
  created_at: string;
}

export interface ApiCallRecord {
  id: string;
  trace_id: string;
  span_id?: string | null;
  provider: string;
  endpoint_or_cmd: string;
  request_redacted: string;
  response_raw: string;
  http_or_exit_code?: number | null;
  prompt_tokens?: number | null;
  completion_tokens?: number | null;
  estimated_cost_usd?: number | null;
  latency_ms: number;
  created_at: string;
}

export interface HitlItem {
  id: string;
  trace_id: string;
  ticket_id?: string | null;
  reason_code: string;
  severity: string;
  proposed_json: string;
  pre_state_json: string;
  actual_state_json?: string | null;
  policy_rule_id?: string | null;
  status: string;
  reviewer_note?: string | null;
  created_at: string;
  resolved_at?: string | null;
}

export interface LedgerReceipt {
  seq: number;
  trace_id: string;
  timestamp_utc: string;
  mode: string;
  action_type: string;
  target_id: string;
  policy_rule_id?: string | null;
  chaos_mode: string;
  pre_state_hash: string;
  expected_post_hash: string;
  actual_post_hash: string;
  verdict: string;
  prev_hash: string;
  record_hash: string;
}

export interface LedgerVerifyResult {
  valid: boolean;
  total_records: number;
  first_invalid_seq?: number | null;
  message: string;
}

export interface RunResult {
  trace_id: string;
  scenario_id?: string | null;
  mode: string;
  provider: string;
  chaos_mode: string;
  verdict: string;
  claimed_summary: string;
  claimed_state: Record<string, unknown>;
  actual_state: Record<string, unknown>;
  pre_state: Record<string, unknown>;
  policy_rule_id?: string | null;
  policy_reason?: string | null;
  retries_used: number;
  s0_prevented: boolean;
  silent_success_caught: boolean;
  auto_resolved: boolean;
  total_latency_ms: number;
  verify_latency_ms: number;
  receipt_hash: string;
  openui_lang?: string | null;
  spans: SpanRecord[];
  hitl_item?: HitlItem | null;
}

export interface TraceSummary {
  trace_id: string;
  scenario_id?: string | null;
  mode: string;
  provider: string;
  chaos_mode: string;
  user_request: string;
  verdict: string;
  claimed_summary?: string | null;
  auto_resolved: boolean;
  s0_prevented: boolean;
  silent_success_caught: boolean;
  total_latency_ms: number;
  verify_latency_ms?: number | null;
  created_at: string;
}

export interface TraceDetail {
  trace: TraceSummary;
  spans: SpanRecord[];
  context_snapshot?: ContextSnapshot | null;
  api_calls: ApiCallRecord[];
}

export interface ProviderStatus {
  id: string;
  label: string;
  available: boolean;
  detail: string;
}

export interface BenchmarkRow {
  scenario_id: string;
  title: string;
  category: string;
  chaos_mode: string;
  baseline_verdict: string;
  baseline_false_success: boolean;
  baseline_s0_leaked: boolean;
  invariagate_verdict: string;
  invariagate_caught: boolean;
  verify_latency_ms: number;
}

export interface BenchmarkSummary {
  mode: string;
  total: number;
  silent_success_rate: number;
  s0_unauthorized_rate: number;
  auto_resolve_rate: number;
  avg_verify_latency_ms: number;
}

export interface BenchmarkReport {
  generated_at: string;
  provider: string;
  baseline: BenchmarkSummary;
  invariagate: BenchmarkSummary;
  rows: BenchmarkRow[];
}
