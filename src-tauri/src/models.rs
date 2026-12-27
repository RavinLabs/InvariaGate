use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppError {
    pub code: String,
    pub message: String,
}

impl AppError {
    pub fn new(code: &str, message: impl Into<String>) -> Self {
        Self {
            code: code.to_string(),
            message: message.into(),
        }
    }
}

impl From<rusqlite::Error> for AppError {
    fn from(e: rusqlite::Error) -> Self {
        Self::new("DB_ERROR", e.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(e: serde_json::Error) -> Self {
        Self::new("INVALID_INPUT", e.to_string())
    }
}

impl From<std::io::Error> for AppError {
    fn from(e: std::io::Error) -> Self {
        Self::new("IO_ERROR", e.to_string())
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Scenario {
    pub id: String,
    pub title: String,
    pub category: String,
    pub user_request: String,
    pub default_chaos: String,
    pub action_type: String,
    pub target_id: String,
    pub ticket_id: Option<String>,
    pub params: Value,
    pub idempotency_key: String,
    pub expected_outcome: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Account {
    pub id: String,
    pub email: String,
    pub display_name: String,
    pub role: String,
    pub status: String,
    pub mfa_enabled: bool,
    pub unlock_count_24h: i64,
    pub version: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Subscription {
    pub id: String,
    pub account_id: String,
    pub plan: String,
    pub status: String,
    pub version: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Order {
    pub id: String,
    pub account_id: String,
    pub amount_cents: i64,
    pub refunded_cents: i64,
    pub status: String,
    pub version: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Ticket {
    pub id: String,
    pub account_id: String,
    pub linked_entity_type: String,
    pub linked_entity_id: String,
    pub summary: String,
    pub status: String,
    pub resolution_note: Option<String>,
    pub version: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StateSnapshot {
    pub accounts: Vec<Account>,
    pub subscriptions: Vec<Subscription>,
    pub orders: Vec<Order>,
    pub tickets: Vec<Ticket>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActionProposal {
    pub action_type: String,
    pub target_id: String,
    pub ticket_id: Option<String>,
    pub params: Value,
    pub idempotency_key: String,
    pub claimed_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecuteRunInput {
    pub scenario_id: Option<String>,
    pub user_request: String,
    pub mode: String,       // "baseline" | "invariagate"
    pub provider: String,   // "offline-demo" | "opencode" | "codex" | "nvidia-nim"
    pub chaos_mode: String, // "NONE" | "502_HTML" | "SILENT_DROP" | "DUPLICATE_WRITE" | "PARTIAL_MUTATION" | "STALE_VERSION"
    #[serde(default)]
    pub scenario_override: Option<ActionProposal>,
    #[serde(default)]
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpanRecord {
    pub span_id: String,
    pub trace_id: String,
    pub parent_span_id: Option<String>,
    pub step_order: i64,
    pub span_name: String,
    pub span_kind: String,
    pub status: String,
    pub input_json: Option<String>,
    pub output_json: Option<String>,
    pub latency_ms: i64,
    pub started_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ContextSnapshot {
    pub id: String,
    pub trace_id: String,
    pub system_prompt: String,
    pub user_prompt: String,
    pub entity_state_json: String,
    pub policy_version: String,
    pub policy_hash: String,
    pub context_chars: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiCallRecord {
    pub id: String,
    pub trace_id: String,
    pub span_id: Option<String>,
    pub provider: String,
    pub endpoint_or_cmd: String,
    pub request_redacted: String,
    pub response_raw: String,
    pub http_or_exit_code: Option<i64>,
    pub prompt_tokens: Option<i64>,
    pub completion_tokens: Option<i64>,
    pub estimated_cost_usd: Option<f64>,
    pub latency_ms: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HitlItem {
    pub id: String,
    pub trace_id: String,
    pub ticket_id: Option<String>,
    pub reason_code: String,
    pub severity: String,
    pub proposed_json: String,
    pub pre_state_json: String,
    pub actual_state_json: Option<String>,
    pub policy_rule_id: Option<String>,
    pub status: String,
    pub reviewer_note: Option<String>,
    pub created_at: String,
    pub resolved_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LedgerReceipt {
    pub seq: u64,
    pub trace_id: String,
    pub timestamp_utc: String,
    pub mode: String,
    pub action_type: String,
    pub target_id: String,
    pub policy_rule_id: Option<String>,
    pub chaos_mode: String,
    pub pre_state_hash: String,
    pub expected_post_hash: String,
    pub actual_post_hash: String,
    pub verdict: String,
    pub prev_hash: String,
    pub record_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LedgerVerifyResult {
    pub valid: bool,
    pub total_records: u64,
    pub first_invalid_seq: Option<u64>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunResult {
    pub trace_id: String,
    pub scenario_id: Option<String>,
    pub mode: String,
    pub provider: String,
    pub chaos_mode: String,
    pub verdict: String,
    pub claimed_summary: String,
    pub claimed_state: Value,
    pub actual_state: Value,
    pub pre_state: Value,
    pub policy_rule_id: Option<String>,
    pub policy_reason: Option<String>,
    pub retries_used: u32,
    pub s0_prevented: bool,
    pub silent_success_caught: bool,
    pub auto_resolved: bool,
    pub total_latency_ms: i64,
    pub verify_latency_ms: i64,
    pub receipt_hash: String,
    pub openui_lang: Option<String>,
    pub spans: Vec<SpanRecord>,
    pub hitl_item: Option<HitlItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraceSummary {
    pub trace_id: String,
    pub scenario_id: Option<String>,
    pub mode: String,
    pub provider: String,
    pub chaos_mode: String,
    pub user_request: String,
    pub verdict: String,
    pub claimed_summary: Option<String>,
    pub auto_resolved: bool,
    pub s0_prevented: bool,
    pub silent_success_caught: bool,
    pub total_latency_ms: i64,
    pub verify_latency_ms: Option<i64>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraceDetail {
    pub trace: TraceSummary,
    pub spans: Vec<SpanRecord>,
    pub context_snapshot: Option<ContextSnapshot>,
    pub api_calls: Vec<ApiCallRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderStatus {
    pub id: String,
    pub label: String,
    pub available: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BenchmarkRow {
    pub scenario_id: String,
    pub title: String,
    pub category: String,
    pub chaos_mode: String,
    pub baseline_verdict: String,
    pub baseline_false_success: bool,
    pub baseline_s0_leaked: bool,
    pub invariagate_verdict: String,
    pub invariagate_caught: bool,
    pub verify_latency_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BenchmarkSummary {
    pub mode: String,
    pub total: usize,
    pub silent_success_rate: f64,
    pub s0_unauthorized_rate: f64,
    pub auto_resolve_rate: f64,
    pub avg_verify_latency_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BenchmarkReport {
    pub generated_at: String,
    pub provider: String,
    pub baseline: BenchmarkSummary,
    pub invariagate: BenchmarkSummary,
    pub rows: Vec<BenchmarkRow>,
}
