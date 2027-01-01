use crate::db::Database;
use crate::guard_gateway::{self, GuardEvaluateInput};
use crate::ledger::AuditLedger;
use crate::policy::PolicyConfig;
use crate::security_suite;
use crate::tenants;
use crate::terminal_guard;
use crate::tracing_store;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::path::Path;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use uuid::Uuid;

pub const COPILOT_STREAM_EVENT: &str = "copilot:stream";

const ALLOWED_TABLES: &[&str] = &[
    "accounts",
    "subscriptions",
    "orders",
    "tickets",
    "idempotency_keys",
    "hitl_queue",
    "traces",
    "spans",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopilotStep {
    /// "thought" | "tool" | "narration" | "error"
    pub kind: String,
    pub call_id: Option<String>,
    pub title: String,
    pub verb_active: Option<String>,
    pub verb_done: Option<String>,
    /// "running" | "ok" | "error"
    pub status: String,
    pub started_at: String,
    pub ended_at: Option<String>,
    pub latency_ms: u64,
    pub args_preview: Option<String>,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopilotTurnResponse {
    pub turn_id: String,
    pub conversation_id: String,
    pub trace_id: Option<String>,
    pub provider: String,
    pub model: Option<String>,
    pub thinking: Option<String>,
    pub thinking_ms: u64,
    pub narrations: Vec<String>,
    pub steps: Vec<CopilotStep>,
    pub answer_text: Option<String>,
    pub openui_lang: Option<String>,
    pub duration_ms: u64,
    pub error: Option<String>,
    #[serde(default)]
    pub omega_run_id: Option<String>,
    #[serde(default)]
    pub waiting_for_approval: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CopilotStreamPayload {
    pub event: String,
    pub conversation_id: String,
    pub turn_id: String,
    pub timestamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub delta: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub call_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub verb_active: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub verb_done: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub args_preview: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub elapsed_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub latency_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub openui_lang: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

fn emit_event(app: Option<&AppHandle>, payload: CopilotStreamPayload) {
    if let Some(handle) = app {
        let _ = handle.emit(COPILOT_STREAM_EVENT, &payload);
    }
}

fn base_payload(event: &str, conv_id: &str, turn_id: &str) -> CopilotStreamPayload {
    CopilotStreamPayload {
        event: event.to_string(),
        conversation_id: conv_id.to_string(),
        turn_id: turn_id.to_string(),
        timestamp: now_iso(),
        provider: None,
        model: None,
        delta: None,
        text: None,
        call_id: None,
        tool_name: None,
        verb_active: None,
        verb_done: None,
        args_preview: None,
        status: None,
        detail: None,
        elapsed_ms: None,
        latency_ms: None,
        openui_lang: None,
        error: None,
    }
}

/// OpenCode-inspired active/past verb pairs for crisp runtime activity rows.
fn tool_verbs(name: &str) -> (&'static str, &'static str) {
    match name {
        "ledger_verify_chain" => ("Verifying", "Verified"),
        "kill_switch_status" => ("Checking", "Checked"),
        "security_regression_run" => ("Probing", "Probed"),
        "tenant_list" => ("Listing", "Listed"),
        "case_get_detail" => ("Reading", "Read"),
        "traces_list_recent" => ("Scanning", "Scanned"),
        "db_list_tables" => ("Listing", "Listed"),
        "db_describe_table" => ("Inspecting", "Inspected"),
        "db_query_readonly" => ("Querying", "Queried"),
        "terminal_guard_classify" => ("Guarding", "Guarded"),
        "policy_get_summary" => ("Reading", "Read"),
        "guard_evaluate_action" => ("Evaluating", "Evaluated"),
        other => {
            if other.contains("write") {
                ("Writing", "Wrote")
            } else if other.contains("edit") {
                ("Editing", "Edited")
            } else {
                ("Running", "Ran")
            }
        }
    }
}

fn copilot_tool_definitions() -> Value {
    json!([
        {
            "type": "function",
            "function": {
                "name": "ledger_verify_chain",
                "description": "Verify the SHA-256 hash-chained audit ledger integrity and count total receipts.",
                "parameters": { "type": "object", "properties": {}, "required": [] }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "kill_switch_status",
                "description": "Read live Security Gateway status: global/tool/tenant kill switch and blocked attack counters.",
                "parameters": { "type": "object", "properties": {}, "required": [] }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "security_regression_run",
                "description": "Run the 15-probe offline Rust security regression suite against live guards.",
                "parameters": { "type": "object", "properties": {}, "required": [] }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "tenant_list",
                "description": "List all isolated B2B company tenants and their policy credit caps.",
                "parameters": { "type": "object", "properties": {}, "required": [] }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "case_get_detail",
                "description": "Fetch full ground-truth trace details, verdict, spans, and user request for a trace_id.",
                "parameters": {
                    "type": "object",
                    "properties": { "trace_id": { "type": "string" } },
                    "required": ["trace_id"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "traces_list_recent",
                "description": "List recent verification traces/cases with verdict, latency, mode, and user request.",
                "parameters": {
                    "type": "object",
                    "properties": { "limit": { "type": "integer", "minimum": 1, "maximum": 30 } },
                    "required": []
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "db_list_tables",
                "description": "List allowlisted SQLite tables in invariagate.db.",
                "parameters": { "type": "object", "properties": {}, "required": [] }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "db_describe_table",
                "description": "Inspect columns and types for an allowlisted table in invariagate.db.",
                "parameters": {
                    "type": "object",
                    "properties": { "table": { "type": "string", "enum": ALLOWED_TABLES } },
                    "required": ["table"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "db_query_readonly",
                "description": "Execute a safe read-only SQL SELECT query against invariagate.db (LIMIT auto-capped at 25 rows; mutations blocked).",
                "parameters": {
                    "type": "object",
                    "properties": { "sql": { "type": "string", "description": "Single SELECT statement only" } },
                    "required": ["sql"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "terminal_guard_classify",
                "description": "Classify a shell/terminal command through InvariaGate's deterministic Terminal Guard (ALLOW, REQUIRE_APPROVAL, or DENY).",
                "parameters": {
                    "type": "object",
                    "properties": { "command": { "type": "string" } },
                    "required": ["command"]
                }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "policy_get_summary",
                "description": "Read the active Policy-as-Code ruleset and its SHA-256 hash.",
                "parameters": { "type": "object", "properties": {}, "required": [] }
            }
        },
        {
            "type": "function",
            "function": {
                "name": "guard_evaluate_action",
                "description": "Dry-run InvariaGate's Security Gateway guard evaluation on a proposed tool call or payload.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "tool_name": { "type": "string" },
                        "tenant_id": { "type": "string" },
                        "payload_text": { "type": "string" },
                        "target_url": { "type": "string" },
                        "mutates_state": { "type": "boolean" }
                    },
                    "required": ["tool_name", "payload_text"]
                }
            }
        }
    ])
}

fn validate_readonly_sql(sql: &str) -> Result<String, String> {
    let trimmed = sql.trim().trim_end_matches(';').trim();
    if trimmed.is_empty() {
        return Err("Empty SQL query".into());
    }
    if trimmed.contains(';') {
        return Err("Multiple SQL statements are blocked".into());
    }
    let upper = trimmed.to_uppercase();
    if !upper.starts_with("SELECT ") && !upper.starts_with("WITH ") {
        return Err("Only read-only SELECT / WITH queries are permitted".into());
    }
    for forbidden in [
        "INSERT ", "UPDATE ", "DELETE ", "DROP ", "ALTER ", "CREATE ", "REPLACE ", "ATTACH ",
        "DETACH ", "PRAGMA ", "VACUUM",
    ] {
        if upper.contains(forbidden) {
            return Err(format!(
                "Blocked keyword '{}' in read-only query",
                forbidden.trim()
            ));
        }
    }
    if !upper.contains(" LIMIT ") {
        Ok(format!("{} LIMIT 25", trimmed))
    } else {
        Ok(trimmed.to_string())
    }
}

fn run_readonly_query(db: &Database, raw_sql: &str) -> (bool, String) {
    let sql = match validate_readonly_sql(raw_sql) {
        Ok(s) => s,
        Err(e) => return (false, format!("SQL Guard BLOCKED: {}", e)),
    };
    let conn = &db.conn;
    let mut stmt = match conn.prepare(&sql) {
        Ok(s) => s,
        Err(e) => return (false, format!("SQL prepare error: {}", e)),
    };
    let col_names: Vec<String> = stmt.column_names().iter().map(|s| s.to_string()).collect();
    let rows_res = stmt.query_map([], |row| {
        let mut obj = serde_json::Map::new();
        for (i, col) in col_names.iter().enumerate() {
            let v: rusqlite::types::Value = row.get(i)?;
            let jv = match v {
                rusqlite::types::Value::Null => Value::Null,
                rusqlite::types::Value::Integer(n) => json!(n),
                rusqlite::types::Value::Real(f) => json!(f),
                rusqlite::types::Value::Text(s) => json!(s),
                rusqlite::types::Value::Blob(b) => json!(format!("<blob {} bytes>", b.len())),
            };
            obj.insert(col.clone(), jv);
        }
        Ok(Value::Object(obj))
    });
    match rows_res {
        Ok(iter) => {
            let mut rows = Vec::new();
            for r in iter.take(25).flatten() {
                rows.push(r);
            }
            let out = json!({
                "sql": sql,
                "row_count": rows.len(),
                "columns": col_names,
                "rows": rows
            });
            (true, serde_json::to_string_pretty(&out).unwrap_or_default())
        }
        Err(e) => (false, format!("SQL execution error: {}", e)),
    }
}

fn run_copilot_tool(
    db: &Database,
    ledger_path: &Path,
    data_dir: &Path,
    policy: &PolicyConfig,
    name: &str,
    args: &Value,
) -> (bool, String) {
    match name {
        "ledger_verify_chain" => match AuditLedger::new(ledger_path.to_path_buf()) {
            Ok(l) => {
                let v = l.verify();
                (
                    v.valid,
                    serde_json::to_string_pretty(&v).unwrap_or_default(),
                )
            }
            Err(e) => (false, format!("Ledger error: {}", e.message)),
        },
        "kill_switch_status" => {
            let s = guard_gateway::get_status(data_dir);
            (true, serde_json::to_string_pretty(&s).unwrap_or_default())
        }
        "security_regression_run" => {
            let r = security_suite::run_security_regression_suite();
            let summary = json!({
                "total_probes": r.total_probes,
                "passed": r.passed,
                "failed": r.failed,
                "all_passed": r.all_passed,
                "avg_latency_us": r.avg_latency_us,
                "p95_latency_us": r.p95_latency_us,
                "by_category": r.by_category
            });
            (
                r.all_passed,
                serde_json::to_string_pretty(&summary).unwrap_or_default(),
            )
        }
        "tenant_list" => match tenants::open_and_seed(&data_dir.join("tenants.db")) {
            Ok(conn) => match tenants::list_tenants(&conn) {
                Ok(list) => (
                    true,
                    serde_json::to_string_pretty(&list).unwrap_or_default(),
                ),
                Err(e) => (false, e),
            },
            Err(e) => (false, e),
        },
        "case_get_detail" => {
            let tid = args["trace_id"].as_str().unwrap_or("");
            if tid.trim().is_empty() {
                return (false, "Missing trace_id".into());
            }
            match tracing_store::get_trace_detail(db, tid) {
                Ok(d) => {
                    let slim = json!({
                        "trace_id": d.trace.trace_id,
                        "verdict": d.trace.verdict,
                        "mode": d.trace.mode,
                        "chaos_mode": d.trace.chaos_mode,
                        "verify_latency_ms": d.trace.verify_latency_ms,
                        "user_request": d.trace.user_request,
                        "claimed_summary": d.trace.claimed_summary,
                        "spans": d.spans.iter().map(|s| json!({
                            "step": s.step_order,
                            "name": s.span_name,
                            "kind": s.span_kind,
                            "status": s.status,
                            "latency_ms": s.latency_ms
                        })).collect::<Vec<_>>()
                    });
                    (
                        true,
                        serde_json::to_string_pretty(&slim).unwrap_or_default(),
                    )
                }
                Err(e) => (false, format!("Trace not found: {}", e.message)),
            }
        }
        "traces_list_recent" => {
            let limit = args["limit"].as_u64().unwrap_or(10).clamp(1, 30) as i64;
            match tracing_store::list_traces(db, limit) {
                Ok(list) => {
                    let slim: Vec<Value> = list
                        .into_iter()
                        .map(|t| {
                            json!({
                                "trace_id": t.trace_id,
                                "verdict": t.verdict,
                                "mode": t.mode,
                                "verify_latency_ms": t.verify_latency_ms,
                                "user_request": t.user_request,
                                "created_at": t.created_at
                            })
                        })
                        .collect();
                    (
                        true,
                        serde_json::to_string_pretty(
                            &json!({ "count": slim.len(), "traces": slim }),
                        )
                        .unwrap_or_default(),
                    )
                }
                Err(e) => (false, format!("Failed to list traces: {}", e.message)),
            }
        }
        "db_list_tables" => (
            true,
            serde_json::to_string_pretty(&json!({ "tables": ALLOWED_TABLES })).unwrap_or_default(),
        ),
        "db_describe_table" => {
            let tbl = args["table"].as_str().unwrap_or("");
            if !ALLOWED_TABLES.contains(&tbl) {
                return (
                    false,
                    format!(
                        "Table '{}' is not in the allowlist: {:?}",
                        tbl, ALLOWED_TABLES
                    ),
                );
            }
            let pragma = format!("PRAGMA table_info({})", tbl);
            let mut stmt = match db.conn.prepare(&pragma) {
                Ok(s) => s,
                Err(e) => return (false, format!("Describe error: {}", e)),
            };
            let cols: Vec<Value> = stmt
                .query_map([], |row| {
                    Ok(json!({
                        "name": row.get::<_, String>(1)?,
                        "type": row.get::<_, String>(2)?,
                        "notnull": row.get::<_, i64>(3)? == 1,
                        "pk": row.get::<_, i64>(5)? == 1
                    }))
                })
                .ok()
                .map(|it| it.flatten().collect())
                .unwrap_or_default();
            (
                true,
                serde_json::to_string_pretty(&json!({ "table": tbl, "columns": cols }))
                    .unwrap_or_default(),
            )
        }
        "db_query_readonly" => {
            let sql = args["sql"].as_str().unwrap_or("");
            run_readonly_query(db, sql)
        }
        "terminal_guard_classify" => {
            let cmd = args["command"].as_str().unwrap_or("");
            if cmd.trim().is_empty() {
                return (false, "Missing command".into());
            }
            let cls = terminal_guard::classify_command(cmd);
            (true, serde_json::to_string_pretty(&cls).unwrap_or_default())
        }
        "policy_get_summary" => {
            let out = json!({
                "policy_hash": policy.sha256_hash(),
                "config": policy
            });
            (true, serde_json::to_string_pretty(&out).unwrap_or_default())
        }
        "guard_evaluate_action" => {
            let input = GuardEvaluateInput {
                tool_name: args["tool_name"].as_str().unwrap_or("unknown").to_string(),
                tenant_id: args["tenant_id"].as_str().unwrap_or("default").to_string(),
                payload_text: args["payload_text"].as_str().unwrap_or("").to_string(),
                target_url: args["target_url"].as_str().map(ToString::to_string),
                mutates_state: args["mutates_state"].as_bool().unwrap_or(false),
                require_evidence: false,
                evidence: None,
                max_calls_per_minute: None,
                bypass_rate_limit: true,
            };
            let res = guard_gateway::evaluate_guard(data_dir, &input);
            (true, serde_json::to_string_pretty(&res).unwrap_or_default())
        }
        other => (false, format!("Unknown tool: {}", other)),
    }
}

fn build_local_case_facts(db: &Database, trace_id: Option<&str>) -> Option<Value> {
    let tid = trace_id?.trim();
    if tid.is_empty() {
        return None;
    }
    tracing_store::get_trace_detail(db, tid).ok().map(|d| {
        json!({
            "trace_id": d.trace.trace_id,
            "verdict": d.trace.verdict,
            "mode": d.trace.mode,
            "chaos_mode": d.trace.chaos_mode,
            "verify_latency_ms": d.trace.verify_latency_ms,
            "user_request": d.trace.user_request,
            "claimed_summary": d.trace.claimed_summary,
            "spans_count": d.spans.len()
        })
    })
}

fn esc_json(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string())
}

/// Checks whether text looks like OpenUI Lang syntax (has `root = ...`).
fn looks_like_openui_lang(text: &str) -> bool {
    let trimmed = text.trim();
    let has_root = trimmed
        .lines()
        .any(|l| l.trim_start().starts_with("root =") || l.trim_start().starts_with("root="));
    if !has_root {
        return false;
    }
    const KNOWN_COMPONENTS: &[&str] = &[
        "HeroBanner(",
        "MetricGrid(",
        "BarChart(",
        "StepTimeline(",
        "DataTable(",
        "SectionCard(",
        "FactList(",
        "InsightList(",
        "CodeSnippet(",
        "ActionVerdict(",
        "QuickActions(",
        "VerdictBanner(",
        "PolicyRuleCard(",
        "StateComparisonCard(",
        "ReceiptCard(",
    ];
    let has_component = KNOWN_COMPONENTS.iter().any(|c| trimmed.contains(c));
    // Require at least 2 assignment lines (root + component) so broken single-line responses don't render blank
    let assign_count = trimmed
        .lines()
        .filter(|l| {
            let t = l.trim();
            t.contains(" = ") && !t.starts_with("root")
        })
        .count();
    has_component && assign_count >= 1
}

/// Strip markdown code fences around OpenUI Lang if the LLM wrapped it.
fn strip_openui_fence(text: &str) -> String {
    let trimmed = text.trim();
    if let Some(rest) = trimmed.strip_prefix("```") {
        let after_lang = rest.split_once('\n').map(|(_, body)| body).unwrap_or(rest);
        let body = after_lang
            .trim_end()
            .strip_suffix("```")
            .unwrap_or(after_lang);
        if looks_like_openui_lang(body) {
            return body.trim().to_string();
        }
    }
    trimmed.to_string()
}

fn clean_md_inline(s: &str) -> String {
    s.replace("**", "").replace('`', "").trim().to_string()
}

fn split_title_detail(item: &str) -> (String, String) {
    let cleaned = clean_md_inline(item);
    if let Some((k, v)) = cleaned.split_once(':') {
        let kt = k.trim();
        let vt = v.trim();
        if !kt.is_empty() && kt.len() <= 56 && !vt.is_empty() {
            return (kt.to_string(), vt.to_string());
        }
    }
    for sep in [" — ", " – ", " - "] {
        if let Some((k, v)) = cleaned.split_once(sep) {
            let kt = k.trim();
            let vt = v.trim();
            if !kt.is_empty() && kt.len() <= 56 && !vt.is_empty() {
                return (kt.to_string(), vt.to_string());
            }
        }
    }
    // Never invent broken 2-word titles like "Execute external" or "Store or"
    (cleaned, String::new())
}

fn is_md_separator_row(line: &str) -> bool {
    let trimmed = line.trim();
    if !trimmed.contains('-') || !trimmed.contains('|') {
        return false;
    }
    trimmed
        .chars()
        .all(|c| c == '|' || c == '-' || c == ':' || c.is_whitespace())
}

fn parse_md_table_row(line: &str) -> Vec<String> {
    let trimmed = line.trim().trim_matches('|');
    trimmed
        .split('|')
        .map(|cell| clean_md_inline(cell))
        .collect()
}

fn is_numbered_list_item(line: &str) -> Option<&str> {
    let bytes = line.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0
        && i + 1 < bytes.len()
        && (bytes[i] == b'.' || bytes[i] == b')')
        && bytes[i + 1] == b' '
    {
        Some(line[i + 2..].trim())
    } else {
        None
    }
}

/// Deterministic fallback converter: transforms ANY plain text / markdown (headings, tables,
/// bullets, numbered lists, prose) into crisp OpenUI Lang.
/// Ensures the OpenUI chat output ALWAYS renders cleanly via @openuidev/react-lang <Renderer>.
pub fn ensure_openui_lang(raw: &str, headline_hint: &str) -> String {
    let cleaned = strip_openui_fence(raw);
    if looks_like_openui_lang(&cleaned) {
        return cleaned;
    }

    let mut hero_title: Option<String> = None;
    let mut hero_intro: Vec<String> = Vec::new();
    let mut bullets: Vec<(String, String)> = Vec::new();
    let mut timeline_steps: Vec<(String, String)> = Vec::new();
    let mut table_cols: Vec<String> = Vec::new();
    let mut table_rows: Vec<Vec<String>> = Vec::new();
    let mut extra_notes: Vec<String> = Vec::new();
    let mut in_table = false;
    let mut table_header_seen = false;

    for raw_line in cleaned.lines() {
        let t = raw_line.trim();
        if t.is_empty() {
            in_table = false;
            table_header_seen = false;
            continue;
        }
        // Skip markdown horizontal rules
        if t == "---" || t == "***" || t == "___" {
            in_table = false;
            table_header_seen = false;
            continue;
        }
        // Markdown table rows -> real DataTable(columns, rows)
        if t.starts_with('|') && t.ends_with('|') && t.matches('|').count() >= 2 {
            if is_md_separator_row(t) {
                in_table = true;
                continue;
            }
            let cells = parse_md_table_row(t);
            if !in_table && !table_header_seen {
                if table_cols.is_empty() {
                    table_cols = cells;
                }
                table_header_seen = true;
                in_table = true;
                continue;
            }
            if cells.len() >= 2 {
                table_rows.push(cells);
            }
            continue;
        }
        in_table = false;
        table_header_seen = false;

        // Markdown headings become crisp section titles (never dumped into hero subtitle)
        if t.starts_with('#') {
            let heading = clean_md_inline(t.trim_start_matches('#').trim());
            if !heading.is_empty() && hero_title.is_none() && hero_intro.is_empty() {
                hero_title = Some(heading);
            }
            continue;
        }

        // Bullet or numbered list items (UTF-8 safe: "•" is 3 bytes!)
        if let Some(rest) = t
            .strip_prefix("- ")
            .or_else(|| t.strip_prefix("* "))
            .or_else(|| t.strip_prefix("• "))
        {
            let item = rest.trim();
            if !item.is_empty() {
                bullets.push(split_title_detail(item));
            }
            continue;
        }
        if let Some(num_item) = is_numbered_list_item(t) {
            if !num_item.is_empty() {
                timeline_steps.push(split_title_detail(num_item));
            }
            continue;
        }

        // Regular prose
        let plain = clean_md_inline(t);
        if plain.is_empty() {
            continue;
        }
        if hero_intro.len() < 2
            && plain.len() <= 240
            && bullets.is_empty()
            && table_rows.is_empty()
            && timeline_steps.is_empty()
        {
            hero_intro.push(plain);
        } else {
            extra_notes.push(plain);
        }
    }

    let final_title = hero_title
        .or_else(|| {
            let hint = clean_md_inline(headline_hint);
            if !hint.is_empty() && hint.len() <= 80 {
                Some(hint)
            } else {
                None
            }
        })
        .or_else(|| {
            if !hero_intro.is_empty() && hero_intro[0].len() <= 72 {
                Some(hero_intro.remove(0))
            } else {
                None
            }
        })
        .unwrap_or_else(|| "InvariaGate Response".to_string());

    let hero_sub = if !hero_intro.is_empty() {
        hero_intro.join(" ")
    } else if !table_rows.is_empty() || !bullets.is_empty() || !timeline_steps.is_empty() {
        format!(
            "{} structured item(s) returned",
            table_rows.len() + bullets.len() + timeline_steps.len()
        )
    } else {
        String::new()
    };

    // Judge tone from the headline/intro ONLY so harmless bullet lists never trigger a red alert banner
    let tone_haystack = format!("{} {}", final_title, hero_sub).to_lowercase();
    let tone = if tone_haystack.contains("blocked")
        || tone_haystack.contains("tampered")
        || tone_haystack.contains("failed")
        || tone_haystack.contains("error")
        || tone_haystack.contains("refused")
    {
        "blocked"
    } else if tone_haystack.contains("approval required")
        || tone_haystack.contains("escalat")
        || tone_haystack.contains("paused")
        || tone_haystack.contains("warning")
    {
        "warn"
    } else if tone_haystack.contains("verified")
        || tone_haystack.contains("passed")
        || tone_haystack.contains("healthy")
    {
        "verified"
    } else {
        "info"
    };

    let mut lines: Vec<String> = Vec::new();
    let mut children: Vec<String> = Vec::new();

    children.push("hero".to_string());
    lines.push(format!(
        "hero = HeroBanner({}, {}, {}, \"LIVE\")",
        esc_json(&final_title),
        esc_json(&hero_sub),
        esc_json(tone)
    ));

    let section_count = [
        !table_rows.is_empty(),
        !bullets.is_empty(),
        !timeline_steps.is_empty(),
    ]
    .iter()
    .filter(|&&b| b)
    .count();
    if section_count >= 2 {
        let mut metrics = Vec::new();
        if !table_rows.is_empty() {
            metrics.push(json!({ "label": "Table Rows", "value": table_rows.len().to_string(), "tone": "accent" }));
        }
        if !bullets.is_empty() {
            metrics.push(json!({ "label": "Highlights", "value": bullets.len().to_string(), "tone": "info" }));
        }
        if !timeline_steps.is_empty() {
            metrics.push(json!({ "label": "Steps", "value": timeline_steps.len().to_string(), "tone": "verified" }));
        }
        children.push("metrics".to_string());
        lines.push(format!(
            "metrics = MetricGrid({})",
            serde_json::to_string(&Value::Array(metrics)).unwrap_or_else(|_| "[]".into())
        ));
    }

    if !table_rows.is_empty() && !table_cols.is_empty() {
        children.push("data_table".to_string());
        lines.push(format!(
            "data_table = DataTable({}, {})",
            serde_json::to_string(&table_cols).unwrap_or_else(|_| "[]".into()),
            serde_json::to_string(&table_rows).unwrap_or_else(|_| "[]".into())
        ));
    }

    if !timeline_steps.is_empty() {
        let steps_json = Value::Array(
            timeline_steps
                .iter()
                .enumerate()
                .map(|(i, (k, v))| {
                    json!({
                        "step": (i + 1).to_string(),
                        "label": k,
                        "detail": if v.is_empty() { Value::Null } else { json!(v) },
                        "status": "accent"
                    })
                })
                .collect(),
        );
        children.push("workflow".to_string());
        lines.push(format!(
            "workflow = StepTimeline(\"Workflow Steps\", {})",
            serde_json::to_string(&steps_json).unwrap_or_else(|_| "[]".into())
        ));
    }

    if !bullets.is_empty() {
        let items_json = Value::Array(
            bullets
                .iter()
                .map(|(k, v)| {
                    let vl = v.to_lowercase();
                    let item_tone =
                        if vl.contains("valid") || vl.contains("passed") || vl.contains("verified")
                        {
                            "verified"
                        } else if vl.contains("refused") || vl.contains("tamper") {
                            "blocked"
                        } else {
                            "info"
                        };
                    json!({ "title": k, "detail": v, "tone": item_tone })
                })
                .collect(),
        );
        children.push("insights".to_string());
        lines.push(format!(
            "insights = InsightList({})",
            serde_json::to_string(&items_json).unwrap_or_else(|_| "[]".into())
        ));
    }

    if !extra_notes.is_empty() {
        children.push("notes".to_string());
        lines.push(format!(
            "notes = SectionCard(\"Summary\", {}, \"info\")",
            esc_json(&extra_notes.join(" "))
        ));
    }

    lines.insert(
        0,
        format!("root = ResponseStack([{}])", children.join(", ")),
    );
    lines.join("\n")
}

#[derive(Default)]
struct StreamedToolCall {
    id: String,
    name: String,
    arguments: String,
}

const OPENUI_SYSTEM_PROMPT: &str = r#"You are InvariaGate Copilot, a grounded real-time operations engineer.
You have real read-only Rust tools:
- ledger_verify_chain, kill_switch_status, security_regression_run, tenant_list
- case_get_detail, traces_list_recent, policy_get_summary
- db_list_tables, db_describe_table, db_query_readonly (SELECT only)
- terminal_guard_classify, guard_evaluate_action

Always call tools whenever you need real facts. Never invent numbers, hashes, or verdicts.

CRITICAL OUTPUT FORMAT:
Your FINAL answer MUST be valid OpenUI Lang (NOT Markdown, NOT JSON prose, NOT code fences).
Assign components to variables and connect them with `root = ResponseStack([...])`.

Available OpenUI Lang components:
- ResponseStack(children) — root vertical animated container
- HeroBanner(title, subtitle, tone, badge) — tone: "verified" | "warn" | "blocked" | "info" | "accent"
- MetricGrid(items) — items: [{"label":"...", "value":"...", "tone":"verified|warn|blocked|info|accent", "hint":"..."}]
- BarChart(title, items) — animated chart: [{"label":"...", "value":42, "unit":"ms", "tone":"accent|verified|info|warn|blocked"}]
- StepTimeline(title, steps) — animated workflow: [{"step":"1", "label":"...", "detail":"...", "status":"accent|verified|info|warn"}]
- DataTable(columns, rows) — columns: ["Col1","Col2"], rows: [["v1","v2"]]
- SectionCard(title, body, tone) — concise summary card
- FactList(items) — items: [{"label":"...", "value":"...", "status":"verified|warn|blocked|info"}]
- InsightList(items) — items: [{"title":"...", "detail":"...", "tone":"verified|warn|blocked|info"}]
- CodeSnippet(label, code) — SQL, command, or SHA-256 hash snippet
- ActionVerdict(action, verdict, detail) — verdict: "ALLOW" | "REQUIRE_APPROVAL" | "DENY" | "VERIFIED" | "HOLD" | "S0_BLOCKED"
- QuickActions(title, actions) — clickable follow-up buttons: [{"label":"...", "prompt":"...", "tone":"accent"}]

Be creative and vary layouts naturally — combine MetricGrid, DataTable, BarChart, StepTimeline, SectionCard, FactList, CodeSnippet, and QuickActions instead of repeating only InsightList rows!

Example final answer:
root = ResponseStack([hero, metrics, chart, table, timeline, actions])
hero = HeroBanner("System Healthy", "All runtime invariants verified against live Rust state.", "verified", "PASS")
metrics = MetricGrid([{"label":"Receipts","value":"134","tone":"verified"},{"label":"Probes","value":"15/15","tone":"verified"}])
chart = BarChart("Latency Breakdown", [{"label":"Verify","value":0.06,"unit":"ms","tone":"verified"},{"label":"HMAC","value":0.01,"unit":"ms","tone":"accent"}])
table = DataTable(["Component","Status"], [["Ledger","VALID"],["Kill Switch","Disabled"]])
timeline = StepTimeline("Request Flow", [{"step":"1","label":"Ingest","detail":"HMAC verified","status":"verified"},{"step":"2","label":"Guard","detail":"Policy checked","status":"accent"}])
actions = QuickActions("Explore Next", [{"label":"Verify Ledger","prompt":"Verify the SHA-256 ledger chain","tone":"accent"}])
"#;

pub async fn run_copilot_turn(
    app: Option<&AppHandle>,
    db_path: &Path,
    ledger_path: &Path,
    data_dir: &Path,
    policy: PolicyConfig,
    conversation_id: String,
    trace_id: Option<String>,
    provider: String,
    model_override: Option<String>,
    message: String,
) -> CopilotTurnResponse {
    let total_t0 = Instant::now();
    let turn_id = format!("turn_{}", Uuid::new_v4().simple());
    let mut steps: Vec<CopilotStep> = Vec::new();
    let mut narrations: Vec<String> = Vec::new();
    let mut thinking_chunks: Vec<String> = Vec::new();

    let resolved_model = model_override
        .clone()
        .filter(|m| !m.trim().is_empty() && m.trim() != "default")
        .unwrap_or_else(|| {
            if provider == "nvidia-nim" {
                std::env::var("NVIDIA_MODEL")
                    .unwrap_or_else(|_| "meta/llama-3.1-70b-instruct".to_string())
            } else {
                provider.clone()
            }
        });

    let mut started = base_payload("turn_started", &conversation_id, &turn_id);
    started.provider = Some(provider.clone());
    started.model = Some(resolved_model.clone());
    emit_event(app, started);

    let case_facts = Database::open(db_path)
        .ok()
        .and_then(|db| build_local_case_facts(&db, trace_id.as_deref()));

    let rt_cfg = crate::runtime_config::load_config(data_dir);
    if rt_cfg.active_runtime == crate::runtime_config::RUNTIME_OMEGA {
        let route_msg = format!(
            "Routing OpenUI Case Copilot turn to Future AGI Omega ({})...",
            if rt_cfg.omega_base_url.trim().is_empty() {
                "unconfigured URL"
            } else {
                &rt_cfg.omega_base_url
            }
        );
        narrations.push(route_msg.clone());
        let mut np = base_payload("narration", &conversation_id, &turn_id);
        np.text = Some(route_msg);
        emit_event(app, np);

        let omega_ctx = json!({
            "conversation_id": conversation_id,
            "trace_id": trace_id,
            "case_facts": case_facts,
            "source": "invariagate_openui_copilot"
        });
        let omega_prompt = format!(
            "{}\n\n{}\n\nUser request:\n{}",
            "Respond ONLY in valid OpenUI Lang (NO markdown fences, NO prose outside assignments). Start with `root = ResponseStack([...])`. Use a creative mix of components that fit the question: HeroBanner, MetricGrid, BarChart, StepTimeline, DataTable, SectionCard, FactList, InsightList, CodeSnippet, ActionVerdict, QuickActions.",
            "Example components:\n- HeroBanner(title, subtitle, tone, badge)\n- MetricGrid([{\"label\":\"...\",\"value\":\"...\",\"tone\":\"accent\"}])\n- BarChart(title, [{\"label\":\"...\",\"value\":10,\"unit\":\"...\",\"tone\":\"accent\"}])\n- StepTimeline(title, [{\"step\":\"1\",\"label\":\"...\",\"detail\":\"...\",\"status\":\"verified\"}])\n- DataTable([\"Col1\",\"Col2\"], [[\"a\",\"b\"]])\n- QuickActions(\"Next Steps\", [{\"label\":\"...\",\"prompt\":\"...\"}])",
            message
        );
        match crate::runtime_config::run_omega_turn_stream(
            data_dir,
            "openui_copilot",
            &conversation_id,
            &omega_prompt,
            omega_ctx,
            |ev_name, val| {
                if let Some(delta) = val
                    .get("delta")
                    .or_else(|| val.pointer("/content/text"))
                    .and_then(Value::as_str)
                {
                    if !delta.is_empty() {
                        let mut p = base_payload("thinking_delta", &conversation_id, &turn_id);
                        p.delta = Some(delta.to_string());
                        emit_event(app, p);
                    }
                } else if ev_name == "run.started" || ev_name == "node.started" {
                    let label = val
                        .get("nodeId")
                        .or_else(|| val.get("kind"))
                        .and_then(Value::as_str)
                        .unwrap_or("omega");
                    let mut p = base_payload("narration", &conversation_id, &turn_id);
                    p.text = Some(format!("Omega: {}...", label));
                    emit_event(app, p);
                }
            },
        )
        .await
        {
            Ok(omega_res) => {
                // Surface Omega's REAL workflow nodes & tool calls with timestamps and latency ms
                let mut tool_summary_lines: Vec<String> = Vec::new();
                for (idx, step) in omega_res.steps.iter().enumerate() {
                    let node_id = step
                        .get("nodeId")
                        .or_else(|| step.get("kind"))
                        .and_then(Value::as_str)
                        .unwrap_or("node");
                    let st_status = step.get("status").and_then(Value::as_str).unwrap_or("ok");
                    let started_at = step
                        .get("startedAt")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                        .unwrap_or_else(now_iso);
                    let ended_at = step
                        .get("endedAt")
                        .and_then(Value::as_str)
                        .map(str::to_string);
                    let step_ms = match (
                        chrono::DateTime::parse_from_rfc3339(&started_at).ok(),
                        ended_at
                            .as_deref()
                            .and_then(|e| chrono::DateTime::parse_from_rfc3339(e).ok()),
                    ) {
                        (Some(s), Some(e)) => (e - s).num_milliseconds().max(0) as u64,
                        _ => 0,
                    };
                    let mapped_status = if st_status == "failed" {
                        "error"
                    } else {
                        // Completed nodes and paused "waiting" nodes must NOT spin forever as "running"
                        "ok"
                    };
                    let verb_done_label = if st_status == "waiting" {
                        "Paused"
                    } else if st_status == "failed" {
                        "Failed"
                    } else {
                        "Ran"
                    };
                    let call_id = format!("omega_step_{}_{}", idx, node_id);
                    let mut detail_parts = vec![format!("status: {}", st_status)];
                    if let Some(tools) = step
                        .pointer("/output/toolResults")
                        .and_then(Value::as_array)
                    {
                        if !tools.is_empty() {
                            let names: Vec<&str> = tools
                                .iter()
                                .filter_map(|t| t.get("name").and_then(Value::as_str))
                                .collect();
                            detail_parts.push(format!("tools: {}", names.join(", ")));
                        }
                    }
                    let detail = detail_parts.join(" · ");
                    tool_summary_lines
                        .push(format!("- `{}` ({} · {} ms)", node_id, st_status, step_ms));

                    let mut ts = base_payload("tool_start", &conversation_id, &turn_id);
                    ts.call_id = Some(call_id.clone());
                    ts.tool_name = Some(format!("omega.{}", node_id));
                    ts.verb_active = Some("Running".to_string());
                    ts.verb_done = Some("Ran".to_string());
                    emit_event(app, ts);

                    let mut te = base_payload("tool_done", &conversation_id, &turn_id);
                    te.call_id = Some(call_id.clone());
                    te.tool_name = Some(format!("omega.{}", node_id));
                    te.verb_active = Some("Running".to_string());
                    te.verb_done = Some(verb_done_label.to_string());
                    te.status = Some(mapped_status.to_string());
                    te.latency_ms = Some(step_ms);
                    te.detail = Some(detail.clone());
                    emit_event(app, te);

                    steps.push(CopilotStep {
                        kind: "tool".to_string(),
                        call_id: Some(call_id),
                        title: format!("omega.{}", node_id),
                        verb_active: Some("Running".to_string()),
                        verb_done: Some(verb_done_label.to_string()),
                        status: mapped_status.to_string(),
                        started_at,
                        ended_at,
                        latency_ms: step_ms,
                        args_preview: None,
                        detail,
                    });
                }

                let thinking_summary = format!(
                    "Omega run `{}` finished in **{} ms** across **{}** workflow node(s) (status: `{}`).\n\n{}",
                    omega_res.run_id.as_deref().unwrap_or("unknown"),
                    omega_res.latency_ms,
                    steps.len(),
                    omega_res.workflow_status.as_deref().unwrap_or("ok"),
                    if tool_summary_lines.is_empty() {
                        "- No step records returned by Omega.".to_string()
                    } else {
                        tool_summary_lines.join("\n")
                    }
                );
                let mut td = base_payload("thinking_delta", &conversation_id, &turn_id);
                td.delta = Some(thinking_summary.clone());
                td.elapsed_ms = Some(omega_res.latency_ms);
                emit_event(app, td);
                let mut tdone = base_payload("thinking_done", &conversation_id, &turn_id);
                tdone.elapsed_ms = Some(omega_res.latency_ms);
                emit_event(app, tdone);

                let openui_lang = omega_res
                    .openui_lang
                    .unwrap_or_else(|| ensure_openui_lang(&omega_res.text, &message));
                let mut od = base_payload("openui_delta", &conversation_id, &turn_id);
                od.openui_lang = Some(openui_lang.clone());
                emit_event(app, od);

                let duration_ms = total_t0.elapsed().as_millis() as u64;
                let mut done = base_payload("turn_done", &conversation_id, &turn_id);
                done.elapsed_ms = Some(duration_ms);
                done.openui_lang = Some(openui_lang.clone());
                emit_event(app, done);

                let waiting_for_approval = omega_res.waiting_for_approval
                    || omega_res
                        .steps
                        .iter()
                        .any(|s| s.get("status").and_then(Value::as_str) == Some("waiting"));

                // Record full OpenGround Omega trajectory into hash-chained TrajectDB
                if let Ok(tid) = crate::traject_db::begin_trajectory(
                    data_dir,
                    &turn_id,
                    "omega_openground",
                    omega_res.model.as_deref(),
                    "default",
                    &message,
                ) {
                    let mut prev_h = "GENESIS".to_string();
                    for (idx, st) in steps.iter().enumerate() {
                        prev_h = crate::traject_db::record_step(
                            data_dir,
                            &tid,
                            idx,
                            &st.title,
                            &st.kind,
                            &st.status,
                            st.latency_ms,
                            Some(&st.title),
                            "",
                            &st.detail,
                            &prev_h,
                        )
                        .unwrap_or(prev_h);
                    }
                    let _ = crate::traject_db::finish_trajectory(
                        data_dir,
                        &tid,
                        if waiting_for_approval {
                            "waiting"
                        } else {
                            "succeeded"
                        },
                    );
                }

                return CopilotTurnResponse {
                    turn_id,
                    conversation_id,
                    trace_id: omega_res.trace_id.or(trace_id),
                    provider: "omega".to_string(),
                    model: omega_res.model.or_else(|| Some(rt_cfg.omega_agent_id)),
                    thinking: Some(thinking_summary),
                    thinking_ms: omega_res.latency_ms,
                    narrations,
                    steps,
                    answer_text: Some(omega_res.text),
                    openui_lang: Some(openui_lang),
                    duration_ms,
                    error: None,
                    omega_run_id: omega_res.run_id,
                    waiting_for_approval,
                };
            }
            Err(omega_err) => {
                if !rt_cfg.fallback_to_native {
                    let mut ep = base_payload("turn_error", &conversation_id, &turn_id);
                    ep.error = Some(omega_err.clone());
                    emit_event(app, ep);

                    let duration_ms = total_t0.elapsed().as_millis() as u64;
                    let mut done = base_payload("turn_done", &conversation_id, &turn_id);
                    done.elapsed_ms = Some(duration_ms);
                    done.error = Some(omega_err.clone());
                    emit_event(app, done);

                    return CopilotTurnResponse {
                        turn_id,
                        conversation_id,
                        trace_id,
                        provider: "omega".to_string(),
                        model: Some(rt_cfg.omega_agent_id),
                        thinking: None,
                        thinking_ms: 0,
                        narrations,
                        steps,
                        answer_text: None,
                        openui_lang: None,
                        duration_ms,
                        error: Some(omega_err),
                        omega_run_id: None,
                        waiting_for_approval: false,
                    };
                }
                let fb_msg = format!(
                    "Omega request failed ({}). Explicit fallback is ON — continuing with InvariaGate Native.",
                    omega_err
                );
                narrations.push(fb_msg.clone());
                let mut np = base_payload("narration", &conversation_id, &turn_id);
                np.text = Some(fb_msg);
                emit_event(app, np);
            }
        }
    }

    // Honest offline / non-NVIDIA fallback with real live streaming events & OpenUI Lang output
    if provider != "nvidia-nim" {
        let narration = format!(
            "Running live Rust diagnostics for provider '{}'...",
            provider
        );
        narrations.push(narration.clone());
        let mut np = base_payload("narration", &conversation_id, &turn_id);
        np.text = Some(narration);
        emit_event(app, np);

        let t_think = Instant::now();
        let think_msg = format!(
            "Provider **{}** is running in local diagnostic mode.\n\n- Executing live Rust read-only tools (`ledger_verify_chain`, `kill_switch_status`, `security_regression_run`).\n- Switch to **NVIDIA NIM** in the header picker for full multi-step AI reasoning & SQL/tool chaining.",
            provider
        );
        thinking_chunks.push(think_msg.clone());
        let mut tp = base_payload("thinking_delta", &conversation_id, &turn_id);
        tp.delta = Some(think_msg);
        tp.elapsed_ms = Some(t_think.elapsed().as_millis() as u64);
        emit_event(app, tp);
        let mut td = base_payload("thinking_done", &conversation_id, &turn_id);
        td.elapsed_ms = Some(t_think.elapsed().as_millis() as u64);
        emit_event(app, td);

        let mut summary_items: Vec<Value> = Vec::new();
        if let Ok(db) = Database::open(db_path) {
            for tool_name in [
                "ledger_verify_chain",
                "kill_switch_status",
                "security_regression_run",
            ] {
                let call_id = format!("call_{}", Uuid::new_v4().simple());
                let (v_act, v_done) = tool_verbs(tool_name);
                let started_at = now_iso();

                let mut ts = base_payload("tool_start", &conversation_id, &turn_id);
                ts.call_id = Some(call_id.clone());
                ts.tool_name = Some(tool_name.into());
                ts.verb_active = Some(v_act.into());
                ts.verb_done = Some(v_done.into());
                ts.args_preview = Some("{}".into());
                emit_event(app, ts);

                let t0 = Instant::now();
                let (ok, out) =
                    run_copilot_tool(&db, ledger_path, data_dir, &policy, tool_name, &json!({}));
                let ms = t0.elapsed().as_millis() as u64;
                let ended_at = now_iso();

                let mut te = base_payload("tool_done", &conversation_id, &turn_id);
                te.call_id = Some(call_id.clone());
                te.tool_name = Some(tool_name.into());
                te.verb_active = Some(v_act.into());
                te.verb_done = Some(v_done.into());
                te.status = Some(if ok { "ok" } else { "error" }.into());
                te.latency_ms = Some(ms);
                te.detail = Some(out.clone());
                emit_event(app, te);

                steps.push(CopilotStep {
                    kind: "tool".into(),
                    call_id: Some(call_id),
                    title: tool_name.into(),
                    verb_active: Some(v_act.into()),
                    verb_done: Some(v_done.into()),
                    status: if ok { "ok" } else { "error" }.into(),
                    started_at,
                    ended_at: Some(ended_at),
                    latency_ms: ms,
                    args_preview: Some("{}".into()),
                    detail: out.clone(),
                });

                summary_items.push(json!({
                    "label": tool_name,
                    "value": if ok { format!("PASS ({}ms)", ms) } else { format!("CHECK ({}ms)", ms) },
                    "status": if ok { "verified" } else { "warn" }
                }));
            }
        }

        let openui = format!(
            "root = ResponseStack([hero, facts])\nhero = HeroBanner(\"Local Diagnostics Complete\", {}, \"verified\", \"LIVE\")\nfacts = FactList({})",
            esc_json(&format!("Ran live Rust read-only checks for \"{}\". Select NVIDIA NIM for full AI reasoning.", message)),
            serde_json::to_string(&summary_items).unwrap_or_else(|_| "[]".into())
        );

        let mut od = base_payload("openui_delta", &conversation_id, &turn_id);
        od.delta = Some(openui.clone());
        od.openui_lang = Some(openui.clone());
        emit_event(app, od);

        let duration_ms = total_t0.elapsed().as_millis() as u64;
        let mut done = base_payload("turn_done", &conversation_id, &turn_id);
        done.elapsed_ms = Some(duration_ms);
        done.openui_lang = Some(openui.clone());
        emit_event(app, done);

        return CopilotTurnResponse {
            turn_id,
            conversation_id,
            trace_id,
            provider,
            model: Some(resolved_model),
            thinking: Some(thinking_chunks.join("\n\n")),
            thinking_ms: duration_ms,
            narrations,
            steps,
            answer_text: None,
            openui_lang: Some(openui),
            duration_ms,
            error: None,
            omega_run_id: None,
            waiting_for_approval: false,
        };
    }

    let api_key = std::env::var("NVIDIA_API_KEY").unwrap_or_default();
    if api_key.trim().is_empty() {
        let err = "NVIDIA_API_KEY is not set. Add it in Settings -> Providers or .env.".to_string();
        let mut ep = base_payload("turn_error", &conversation_id, &turn_id);
        ep.error = Some(err.clone());
        emit_event(app, ep);
        let mut done = base_payload("turn_done", &conversation_id, &turn_id);
        done.error = Some(err.clone());
        done.elapsed_ms = Some(total_t0.elapsed().as_millis() as u64);
        emit_event(app, done);
        return CopilotTurnResponse {
            turn_id,
            conversation_id,
            trace_id,
            provider,
            model: Some(resolved_model),
            thinking: None,
            thinking_ms: 0,
            narrations,
            steps,
            answer_text: None,
            openui_lang: None,
            duration_ms: total_t0.elapsed().as_millis() as u64,
            error: Some(err),
            omega_run_id: None,
            waiting_for_approval: false,
        };
    }

    let mut messages = vec![
        json!({ "role": "system", "content": OPENUI_SYSTEM_PROMPT }),
        json!({
            "role": "user",
            "content": match case_facts {
                Some(ref f) => format!("Selected case context:\n{}\n\nAdmin request: {}", f, message),
                None => message.clone(),
            }
        }),
    ];

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            let err = format!("HTTP client error: {}", e);
            let mut ep = base_payload("turn_error", &conversation_id, &turn_id);
            ep.error = Some(err.clone());
            emit_event(app, ep);
            return CopilotTurnResponse {
                turn_id,
                conversation_id,
                trace_id,
                provider,
                model: Some(resolved_model),
                thinking: None,
                thinking_ms: total_t0.elapsed().as_millis() as u64,
                narrations,
                steps,
                answer_text: None,
                openui_lang: None,
                duration_ms: total_t0.elapsed().as_millis() as u64,
                error: Some(err),
                omega_run_id: None,
                waiting_for_approval: false,
            };
        }
    };

    let tools = copilot_tool_definitions();
    let mut final_raw: Option<String> = None;
    let mut last_error: Option<String> = None;
    let mut total_thinking_ms: u64 = 0;

    for round in 0..5 {
        let body = json!({
            "model": resolved_model,
            "temperature": 0.2,
            "max_tokens": 1536,
            "stream": true,
            "messages": messages,
            "tools": tools,
            "tool_choice": "auto"
        });

        let resp = match client
            .post("https://integrate.api.nvidia.com/v1/chat/completions")
            .bearer_auth(&api_key)
            .json(&body)
            .send()
            .await
        {
            Ok(r) => r,
            Err(e) => {
                last_error = Some(format!("Network error calling {}: {}", resolved_model, e));
                break;
            }
        };

        let status = resp.status();
        if !status.is_success() {
            let raw = resp.text().await.unwrap_or_default();
            last_error = Some(format!(
                "NVIDIA API HTTP {} for model '{}': {}",
                status.as_u16(),
                resolved_model,
                raw.chars().take(240).collect::<String>()
            ));
            break;
        }

        let round_t0 = Instant::now();
        let mut thinking_started_at: Option<Instant> = None;
        let mut round_thinking = String::new();
        let mut round_content = String::new();
        let mut tool_calls_map: BTreeMap<usize, StreamedToolCall> = BTreeMap::new();
        let mut inside_think_tag = false;
        let mut pending_tag_buf = String::new();

        let mut sse_buf = String::new();
        let mut resp = resp;

        loop {
            let bytes = match resp.chunk().await {
                Ok(Some(b)) => b,
                Ok(None) => break,
                Err(e) => {
                    last_error = Some(format!("Stream read error: {}", e));
                    break;
                }
            };
            sse_buf.push_str(&String::from_utf8_lossy(&bytes));

            while let Some(nl_pos) = sse_buf.find('\n') {
                let line = sse_buf[..nl_pos].trim().to_string();
                sse_buf.drain(..=nl_pos);

                if !line.starts_with("data:") {
                    continue;
                }
                let data = line[5..].trim();
                if data.is_empty() || data == "[DONE]" {
                    continue;
                }

                let Ok(parsed) = serde_json::from_str::<Value>(data) else {
                    continue;
                };
                let delta = &parsed["choices"][0]["delta"];

                // 1) Native reasoning_content streaming (DeepSeek/Nemotron/Qwen/etc.)
                if let Some(rc) = delta["reasoning_content"].as_str() {
                    if !rc.is_empty() {
                        if thinking_started_at.is_none() {
                            thinking_started_at = Some(Instant::now());
                        }
                        round_thinking.push_str(rc);
                        let mut tp = base_payload("thinking_delta", &conversation_id, &turn_id);
                        tp.delta = Some(rc.to_string());
                        tp.elapsed_ms = Some(round_t0.elapsed().as_millis() as u64);
                        emit_event(app, tp);
                    }
                }

                // 2) Content token streaming (with inline <think>...</think> routing!)
                if let Some(c) = delta["content"].as_str() {
                    if !c.is_empty() {
                        pending_tag_buf.push_str(c);

                        // Process <think> and </think> markers cleanly
                        while !pending_tag_buf.is_empty() {
                            if !inside_think_tag {
                                if let Some(idx) = pending_tag_buf.find("<think>") {
                                    let before = pending_tag_buf[..idx].to_string();
                                    if !before.is_empty() {
                                        round_content.push_str(&before);
                                        let mut od = base_payload(
                                            "openui_delta",
                                            &conversation_id,
                                            &turn_id,
                                        );
                                        od.delta = Some(before);
                                        od.openui_lang = Some(strip_openui_fence(&round_content));
                                        emit_event(app, od);
                                    }
                                    pending_tag_buf.drain(..idx + 7);
                                    inside_think_tag = true;
                                    if thinking_started_at.is_none() {
                                        thinking_started_at = Some(Instant::now());
                                    }
                                } else if pending_tag_buf.ends_with('<')
                                    || pending_tag_buf.ends_with("<t")
                                    || pending_tag_buf.ends_with("<th")
                                    || pending_tag_buf.ends_with("<thi")
                                    || pending_tag_buf.ends_with("<thin")
                                    || pending_tag_buf.ends_with("<think")
                                {
                                    break;
                                } else {
                                    let emit_chunk = std::mem::take(&mut pending_tag_buf);
                                    round_content.push_str(&emit_chunk);
                                    let mut od =
                                        base_payload("openui_delta", &conversation_id, &turn_id);
                                    od.delta = Some(emit_chunk);
                                    od.openui_lang = Some(strip_openui_fence(&round_content));
                                    emit_event(app, od);
                                }
                            } else if let Some(idx) = pending_tag_buf.find("</think>") {
                                let t_chunk = pending_tag_buf[..idx].to_string();
                                if !t_chunk.is_empty() {
                                    round_thinking.push_str(&t_chunk);
                                    let mut tp =
                                        base_payload("thinking_delta", &conversation_id, &turn_id);
                                    tp.delta = Some(t_chunk);
                                    tp.elapsed_ms = Some(round_t0.elapsed().as_millis() as u64);
                                    emit_event(app, tp);
                                }
                                pending_tag_buf.drain(..idx + 8);
                                inside_think_tag = false;
                            } else {
                                let t_chunk = std::mem::take(&mut pending_tag_buf);
                                round_thinking.push_str(&t_chunk);
                                let mut tp =
                                    base_payload("thinking_delta", &conversation_id, &turn_id);
                                tp.delta = Some(t_chunk);
                                tp.elapsed_ms = Some(round_t0.elapsed().as_millis() as u64);
                                emit_event(app, tp);
                            }
                        }
                    }
                }

                // 3) Tool call delta accumulation
                if let Some(tcs) = delta["tool_calls"].as_array() {
                    for tc in tcs {
                        let idx = tc["index"].as_u64().unwrap_or(0) as usize;
                        let entry = tool_calls_map.entry(idx).or_default();
                        if let Some(id) = tc["id"].as_str() {
                            entry.id = id.to_string();
                        }
                        if let Some(fn_name) = tc["function"]["name"].as_str() {
                            entry.name.push_str(fn_name);
                        }
                        if let Some(args_part) = tc["function"]["arguments"].as_str() {
                            entry.arguments.push_str(args_part);
                        }
                    }
                }
            }
        }

        // Flush any leftover tag buffer
        if !pending_tag_buf.is_empty() {
            if inside_think_tag {
                round_thinking.push_str(&pending_tag_buf);
            } else {
                round_content.push_str(&pending_tag_buf);
            }
        }

        if let Some(t_start) = thinking_started_at {
            let ms = t_start.elapsed().as_millis() as u64;
            total_thinking_ms += ms;
            let mut td = base_payload("thinking_done", &conversation_id, &turn_id);
            td.elapsed_ms = Some(ms);
            emit_event(app, td);
        }

        if !round_thinking.trim().is_empty() {
            thinking_chunks.push(round_thinking.trim().to_string());
        }

        // Execute tool calls if emitted
        if !tool_calls_map.is_empty() {
            let assistant_tool_calls: Vec<Value> = tool_calls_map
                .values()
                .map(|tc| {
                    let id = if tc.id.is_empty() {
                        format!("call_{}", Uuid::new_v4().simple())
                    } else {
                        tc.id.clone()
                    };
                    json!({
                        "id": id,
                        "type": "function",
                        "function": {
                            "name": tc.name,
                            "arguments": if tc.arguments.trim().is_empty() { "{}" } else { tc.arguments.as_str() }
                        }
                    })
                })
                .collect();

            let mut assistant_msg = json!({
                "role": "assistant",
                "tool_calls": assistant_tool_calls
            });
            if !round_content.trim().is_empty() {
                let narration = round_content.trim().to_string();
                narrations.push(narration.clone());
                let mut np = base_payload("narration", &conversation_id, &turn_id);
                np.text = Some(narration.clone());
                emit_event(app, np);
                assistant_msg["content"] = json!(narration);
            }
            messages.push(assistant_msg);

            let Ok(db) = Database::open(db_path) else {
                last_error = Some("Failed to open SQLite DB for tool execution".into());
                break;
            };

            for (i, tc_val) in assistant_tool_calls.iter().enumerate() {
                let tc_id = tc_val["id"].as_str().unwrap_or("call_1").to_string();
                let fn_name = tc_val["function"]["name"]
                    .as_str()
                    .unwrap_or("")
                    .to_string();
                let fn_args_raw = tc_val["function"]["arguments"].as_str().unwrap_or("{}");
                let fn_args: Value = serde_json::from_str(fn_args_raw).unwrap_or(json!({}));
                let (v_act, v_done) = tool_verbs(&fn_name);
                let started_at = now_iso();

                let args_preview = if fn_args_raw.chars().count() > 140 {
                    let prefix: String = fn_args_raw.chars().take(140).collect();
                    format!("{}...", prefix)
                } else {
                    fn_args_raw.to_string()
                };

                let mut ts = base_payload("tool_start", &conversation_id, &turn_id);
                ts.call_id = Some(tc_id.clone());
                ts.tool_name = Some(fn_name.clone());
                ts.verb_active = Some(v_act.into());
                ts.verb_done = Some(v_done.into());
                ts.args_preview = Some(args_preview.clone());
                emit_event(app, ts);

                let t0 = Instant::now();
                let (ok, output) =
                    run_copilot_tool(&db, ledger_path, data_dir, &policy, &fn_name, &fn_args);
                let ms = t0.elapsed().as_millis() as u64;
                let ended_at = now_iso();

                let mut te = base_payload("tool_done", &conversation_id, &turn_id);
                te.call_id = Some(tc_id.clone());
                te.tool_name = Some(fn_name.clone());
                te.verb_active = Some(v_act.into());
                te.verb_done = Some(v_done.into());
                te.status = Some(if ok { "ok" } else { "error" }.into());
                te.latency_ms = Some(ms);
                te.detail = Some(output.clone());
                emit_event(app, te);

                steps.push(CopilotStep {
                    kind: "tool".into(),
                    call_id: Some(tc_id.clone()),
                    title: fn_name,
                    verb_active: Some(v_act.into()),
                    verb_done: Some(v_done.into()),
                    status: if ok { "ok" } else { "error" }.into(),
                    started_at,
                    ended_at: Some(ended_at),
                    latency_ms: ms,
                    args_preview: Some(args_preview),
                    detail: output.clone(),
                });

                messages.push(json!({
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "content": output
                }));

                if i + 1 == assistant_tool_calls.len() && round < 4 {
                    let narr = format!(
                        "Synthesizing OpenUI output from {} tool result(s)...",
                        assistant_tool_calls.len()
                    );
                    narrations.push(narr.clone());
                    let mut np = base_payload("narration", &conversation_id, &turn_id);
                    np.text = Some(narr);
                    emit_event(app, np);
                }
            }
            continue;
        }

        if !round_content.trim().is_empty() {
            final_raw = Some(round_content.trim().to_string());
            break;
        }

        if last_error.is_none() {
            last_error = Some(format!(
                "Model '{}' returned an empty message. Try picking another model in the header picker.",
                resolved_model
            ));
        }
        break;
    }

    let final_openui = final_raw
        .as_deref()
        .map(|raw| ensure_openui_lang(raw, &message));

    if let Some(ref lang) = final_openui {
        let mut od = base_payload("openui_delta", &conversation_id, &turn_id);
        od.openui_lang = Some(lang.clone());
        emit_event(app, od);
    }

    if let Some(ref err) = last_error {
        let mut ep = base_payload("turn_error", &conversation_id, &turn_id);
        ep.error = Some(err.clone());
        emit_event(app, ep);
    }

    let duration_ms = total_t0.elapsed().as_millis() as u64;
    let thinking_final = if thinking_chunks.is_empty() {
        None
    } else {
        Some(thinking_chunks.join("\n\n"))
    };

    let mut done = base_payload("turn_done", &conversation_id, &turn_id);
    done.elapsed_ms = Some(duration_ms);
    done.openui_lang = final_openui.clone();
    done.error = last_error.clone();
    emit_event(app, done);

    CopilotTurnResponse {
        turn_id,
        conversation_id,
        trace_id,
        provider,
        model: Some(resolved_model),
        thinking: thinking_final,
        thinking_ms: if total_thinking_ms > 0 {
            total_thinking_ms
        } else {
            duration_ms
        },
        narrations,
        steps,
        answer_text: None,
        openui_lang: final_openui,
        duration_ms,
        error: last_error,
        omega_run_id: None,
        waiting_for_approval: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_omega_markdown_table_and_lists_to_clean_openui_lang() {
        let sample = "\
I'm a Reliable Local Omega Agent. Here's what I can do:

## Declared Tools
| Tool | Purpose |
|------|---------|
| `search_docs` | Search reviewed docs |
| `approval_request` | Create approval request |

## What I Don't Do
- No arbitrary code execution or failed calls
- Plan-first execution: every request gets a plan

---
1. You ask something.
";
        let out = ensure_openui_lang(sample, "what can you do for me?");
        assert!(
            out.contains("\"info\""),
            "must not trigger red blocked tone"
        );
        assert!(
            !out.contains("|------|"),
            "must not leak raw table separator"
        );
        assert!(
            !out.contains("## Declared Tools"),
            "must not leak raw heading"
        );
        assert!(!out.contains("`search_docs`"), "must strip raw backticks");
        assert!(
            !out.contains("\"title\":\"Detail\""),
            "must not repeat generic Detail title"
        );
        assert!(
            out.contains("DataTable("),
            "must render markdown table as DataTable"
        );
        assert!(
            out.contains("StepTimeline("),
            "must render numbered steps as StepTimeline"
        );
        assert!(
            out.contains("MetricGrid("),
            "must render summary MetricGrid"
        );
        assert!(
            out.contains("InsightList("),
            "must render bullets as InsightList"
        );
    }

    #[test]
    fn unicode_bullets_do_not_panic_openui_converter() {
        let sample =
            "Overview\n• First item: safe UTF-8 handling\n• Second item — no byte slicing\n";
        let out = ensure_openui_lang(sample, "Unicode check");
        assert!(out.contains("First item"));
        assert!(out.contains("Second item"));
    }
}
