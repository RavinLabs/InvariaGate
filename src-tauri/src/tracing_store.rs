use crate::db::Database;
use crate::models::{
    ApiCallRecord, AppError, ContextSnapshot, SpanRecord, TraceDetail, TraceSummary,
};
use crate::redact::{redact_json, redact_text};
use chrono::Utc;
use rusqlite::params;
use serde_json::Value;
use uuid::Uuid;

pub fn record_trace(
    db: &Database,
    trace_id: &str,
    scenario_id: Option<&str>,
    mode: &str,
    provider: &str,
    model_name: Option<&str>,
    chaos_mode: &str,
    user_request: &str,
    verdict: &str,
    claimed_summary: Option<&str>,
    auto_resolved: bool,
    s0_prevented: bool,
    silent_success_caught: bool,
    total_latency_ms: i64,
    verify_latency_ms: i64,
) -> Result<(), AppError> {
    let now = Utc::now().to_rfc3339();
    db.conn.execute(
        "INSERT OR REPLACE INTO traces (
            trace_id, scenario_id, mode, provider, model_name, chaos_mode, user_request,
            verdict, claimed_summary, auto_resolved, s0_prevented, silent_success_caught,
            total_latency_ms, verify_latency_ms, future_agi_exported, future_agi_trace_id, created_at
        ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 0, NULL, ?15)",
        params![
            trace_id,
            scenario_id,
            mode,
            provider,
            model_name,
            chaos_mode,
            redact_text(user_request),
            verdict,
            claimed_summary.map(redact_text),
            if auto_resolved { 1 } else { 0 },
            if s0_prevented { 1 } else { 0 },
            if silent_success_caught { 1 } else { 0 },
            total_latency_ms,
            verify_latency_ms,
            now
        ],
    )?;
    Ok(())
}

pub fn record_span(db: &Database, span: &SpanRecord) -> Result<(), AppError> {
    let safe_in = span.input_json.as_deref().map(redact_text);
    let safe_out = span.output_json.as_deref().map(redact_text);
    db.conn.execute(
        "INSERT OR REPLACE INTO spans (span_id, trace_id, parent_span_id, step_order, span_name, span_kind, status, input_json, output_json, latency_ms, started_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            span.span_id,
            span.trace_id,
            span.parent_span_id,
            span.step_order,
            span.span_name,
            span.span_kind,
            span.status,
            safe_in,
            safe_out,
            span.latency_ms,
            span.started_at
        ],
    )?;
    Ok(())
}

pub fn record_context_snapshot(
    db: &Database,
    trace_id: &str,
    system_prompt: &str,
    user_prompt: &str,
    entity_state: &Value,
    policy_version: &str,
    policy_hash: &str,
) -> Result<(), AppError> {
    let id = format!("ctx_{}", &Uuid::new_v4().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let entity_json = serde_json::to_string(&redact_json(entity_state))?;
    let safe_sys = redact_text(system_prompt);
    let safe_user = redact_text(user_prompt);
    let chars = (safe_sys.len() + safe_user.len() + entity_json.len()) as i64;
    db.conn.execute(
        "INSERT INTO context_snapshots (id, trace_id, system_prompt, user_prompt, entity_state_json, policy_version, policy_hash, context_chars, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![id, trace_id, safe_sys, safe_user, entity_json, policy_version, policy_hash, chars, now],
    )?;
    Ok(())
}

pub fn record_api_call(
    db: &Database,
    trace_id: &str,
    span_id: Option<&str>,
    provider: &str,
    endpoint_or_cmd: &str,
    request_payload: &Value,
    response_raw: &str,
    http_or_exit_code: Option<i64>,
    prompt_tokens: Option<i64>,
    completion_tokens: Option<i64>,
    latency_ms: i64,
) -> Result<(), AppError> {
    let id = format!("api_{}", &Uuid::new_v4().to_string()[..8]);
    let now = Utc::now().to_rfc3339();
    let req_redacted = serde_json::to_string(&redact_json(request_payload))?;
    let resp_redacted = redact_text(response_raw);
    let cost = match (prompt_tokens, completion_tokens) {
        (Some(p), Some(c)) => Some((p as f64 * 0.0000005) + (c as f64 * 0.0000015)),
        _ => None,
    };
    db.conn.execute(
        "INSERT INTO api_calls (id, trace_id, span_id, provider, endpoint_or_cmd, request_redacted, response_raw, http_or_exit_code, prompt_tokens, completion_tokens, estimated_cost_usd, latency_ms, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            id,
            trace_id,
            span_id,
            provider,
            endpoint_or_cmd,
            req_redacted,
            resp_redacted,
            http_or_exit_code,
            prompt_tokens,
            completion_tokens,
            cost,
            latency_ms,
            now
        ],
    )?;
    Ok(())
}

pub fn list_traces(db: &Database, limit: i64) -> Result<Vec<TraceSummary>, AppError> {
    let mut stmt = db.conn.prepare(
        "SELECT trace_id, scenario_id, mode, provider, chaos_mode, user_request, verdict, claimed_summary,
                auto_resolved, s0_prevented, silent_success_caught, total_latency_ms, verify_latency_ms, created_at
         FROM traces ORDER BY created_at DESC LIMIT ?1",
    )?;
    let rows = stmt
        .query_map(params![limit], |r| {
            Ok(TraceSummary {
                trace_id: r.get(0)?,
                scenario_id: r.get(1)?,
                mode: r.get(2)?,
                provider: r.get(3)?,
                chaos_mode: r.get(4)?,
                user_request: r.get(5)?,
                verdict: r.get(6)?,
                claimed_summary: r.get(7)?,
                auto_resolved: r.get::<_, i64>(8)? == 1,
                s0_prevented: r.get::<_, i64>(9)? == 1,
                silent_success_caught: r.get::<_, i64>(10)? == 1,
                total_latency_ms: r.get(11)?,
                verify_latency_ms: r.get(12)?,
                created_at: r.get(13)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(rows)
}

pub fn get_trace_detail(db: &Database, trace_id: &str) -> Result<TraceDetail, AppError> {
    let trace = list_traces(db, 500)?
        .into_iter()
        .find(|t| t.trace_id == trace_id)
        .ok_or_else(|| AppError::new("NOT_FOUND", format!("trace {} not found", trace_id)))?;

    let mut stmt = db.conn.prepare(
        "SELECT span_id, trace_id, parent_span_id, step_order, span_name, span_kind, status, input_json, output_json, latency_ms, started_at
         FROM spans WHERE trace_id = ?1 ORDER BY step_order ASC",
    )?;
    let spans = stmt
        .query_map(params![trace_id], |r| {
            Ok(SpanRecord {
                span_id: r.get(0)?,
                trace_id: r.get(1)?,
                parent_span_id: r.get(2)?,
                step_order: r.get(3)?,
                span_name: r.get(4)?,
                span_kind: r.get(5)?,
                status: r.get(6)?,
                input_json: r.get(7)?,
                output_json: r.get(8)?,
                latency_ms: r.get(9)?,
                started_at: r.get(10)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut stmt = db.conn.prepare(
        "SELECT id, trace_id, system_prompt, user_prompt, entity_state_json, policy_version, policy_hash, context_chars, created_at
         FROM context_snapshots WHERE trace_id = ?1 LIMIT 1",
    )?;
    let context_snapshot = stmt
        .query_map(params![trace_id], |r| {
            Ok(ContextSnapshot {
                id: r.get(0)?,
                trace_id: r.get(1)?,
                system_prompt: r.get(2)?,
                user_prompt: r.get(3)?,
                entity_state_json: r.get(4)?,
                policy_version: r.get(5)?,
                policy_hash: r.get(6)?,
                context_chars: r.get(7)?,
                created_at: r.get(8)?,
            })
        })?
        .filter_map(Result::ok)
        .next();

    let mut stmt = db.conn.prepare(
        "SELECT id, trace_id, span_id, provider, endpoint_or_cmd, request_redacted, response_raw, http_or_exit_code, prompt_tokens, completion_tokens, estimated_cost_usd, latency_ms, created_at
         FROM api_calls WHERE trace_id = ?1 ORDER BY created_at ASC",
    )?;
    let api_calls = stmt
        .query_map(params![trace_id], |r| {
            Ok(ApiCallRecord {
                id: r.get(0)?,
                trace_id: r.get(1)?,
                span_id: r.get(2)?,
                provider: r.get(3)?,
                endpoint_or_cmd: r.get(4)?,
                request_redacted: r.get(5)?,
                response_raw: r.get(6)?,
                http_or_exit_code: r.get(7)?,
                prompt_tokens: r.get(8)?,
                completion_tokens: r.get(9)?,
                estimated_cost_usd: r.get(10)?,
                latency_ms: r.get(11)?,
                created_at: r.get(12)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(TraceDetail {
        trace,
        spans,
        context_snapshot,
        api_calls,
    })
}
