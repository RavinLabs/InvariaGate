use crate::agent_orchestrator::{AgentRunResult, AgentStreamEvent};
use crate::redact;
use serde_json::{json, Value};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use uuid::Uuid;

const DEFAULT_FI_OTLP_ENDPOINT: &str = "https://otlp.futureagi.com/v1/traces";

fn hex_id(bytes: usize) -> String {
    let mut raw = Uuid::new_v4().simple().to_string();
    if bytes == 8 {
        raw.truncate(16);
    }
    raw
}

fn attr_str(key: &str, val: &str) -> Value {
    json!({ "key": key, "value": { "stringValue": redact::redact_text(val) } })
}

fn attr_int(key: &str, val: i64) -> Value {
    json!({ "key": key, "value": { "intValue": val.to_string() } })
}

fn attr_bool(key: &str, val: bool) -> Value {
    json!({ "key": key, "value": { "boolValue": val } })
}

fn now_unix_nanos() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos()
}

/// Builds a standards-compliant OTLP/HTTP JSON trace payload for a live Worker run
/// (parent AGENT span + child TOOL / SUBAGENT spans) with all secrets redacted.
pub fn build_worker_otlp_payload(
    project_name: &str,
    user_request: &str,
    run: &AgentRunResult,
) -> Value {
    let trace_id = hex_id(16);
    let root_span_id = hex_id(8);
    let end_ns = now_unix_nanos();
    let total_ns = (run.total_latency_ms as u128) * 1_000_000;
    let start_ns = end_ns.saturating_sub(total_ns);

    let verdict = run.verdict.clone().unwrap_or_else(|| {
        if run.error.is_some() {
            "ERROR"
        } else {
            "COMPLETED"
        }
        .to_string()
    });
    let tags = json!([
        "live_worker",
        format!("slot_{}", run.slot),
        verdict.to_lowercase(),
        if run.paused_for_hitl {
            "hitl_paused"
        } else {
            "autonomous"
        }
    ])
    .to_string();

    let mut spans: Vec<Value> = Vec::new();
    spans.push(json!({
        "traceId": trace_id,
        "spanId": root_span_id,
        "name": format!("invariagate.worker:{}", run.job_id),
        "kind": 1,
        "startTimeUnixNano": start_ns.to_string(),
        "endTimeUnixNano": end_ns.to_string(),
        "attributes": [
            attr_str("fi.span.kind", "AGENT"),
            attr_str("input.value", user_request),
            attr_str("input.mime_type", "text/plain"),
            attr_str("output.value", if run.final_answer.is_empty() { run.error.as_deref().unwrap_or("") } else { &run.final_answer }),
            attr_str("output.mime_type", "text/plain"),
            attr_str("user.id", "invariagate-desktop-operator"),
            attr_str("llm.model_name", run.model.as_deref().unwrap_or(&run.provider)),
            attr_str("tag.tags", &tags),
            attr_str("invariagate.verdict", &verdict),
            attr_int("invariagate.rounds_used", run.rounds_used as i64),
            attr_int("invariagate.tools_called", run.tools_called as i64),
            attr_int("invariagate.subagents_spawned", run.subagents_spawned as i64),
            attr_int("invariagate.thinking_ms", run.thinking_ms as i64),
            attr_bool("invariagate.paused_for_hitl", run.paused_for_hitl),
        ],
        "status": {
            "code": if run.error.is_some() { 2 } else { 1 },
            "message": verdict
        }
    }));

    // Child spans for every real tool call and subagent completed during the run
    let mut cursor_ns = start_ns;
    for ev in &run.events {
        if ev.event == "tool.result" || ev.event == "subagent.done" {
            let dur_ns = (ev.latency_ms.unwrap_or(1) as u128) * 1_000_000;
            let s_ns = cursor_ns.min(end_ns);
            let e_ns = (s_ns + dur_ns).min(end_ns);
            cursor_ns = e_ns;
            spans.push(build_child_span(&trace_id, &root_span_id, ev, s_ns, e_ns));
        }
    }

    json!({
        "resourceSpans": [{
            "resource": {
                "attributes": [
                    attr_str("service.name", project_name),
                    attr_str("fi.project.name", project_name),
                    attr_str("invariagate.runtime", "tauri-v2-rust")
                ]
            },
            "scopeSpans": [{
                "scope": { "name": "invariagate-worker", "version": "0.5.2" },
                "spans": spans
            }]
        }]
    })
}

fn build_child_span(
    trace_id: &str,
    parent_span_id: &str,
    ev: &AgentStreamEvent,
    start_ns: u128,
    end_ns: u128,
) -> Value {
    let is_tool = ev.event == "tool.result";
    let name = if is_tool {
        format!("tool.{}", ev.tool_name.as_deref().unwrap_or("unknown"))
    } else {
        format!("subagent.{}", ev.agent_id)
    };
    let kind = if is_tool { "TOOL" } else { "RETRIEVER" };
    let status = ev.status.as_deref().unwrap_or("ok");
    let detail = ev.detail.as_deref().unwrap_or("");
    let preview: String = detail.chars().take(1200).collect();

    json!({
        "traceId": trace_id,
        "spanId": hex_id(8),
        "parentSpanId": parent_span_id,
        "name": name,
        "kind": 1,
        "startTimeUnixNano": start_ns.to_string(),
        "endTimeUnixNano": end_ns.to_string(),
        "attributes": [
            attr_str("fi.span.kind", kind),
            attr_str("input.value", ev.args_preview.as_deref().unwrap_or(&name)),
            attr_str("output.value", &preview),
            attr_str("invariagate.status", status),
            attr_int("invariagate.latency_ms", ev.latency_ms.unwrap_or(0) as i64)
        ],
        "status": {
            "code": if status == "error" || status == "blocked" { 2 } else { 1 },
            "message": status
        }
    })
}

/// Fire-and-forget async export to Future AGI Cloud when FI_API_KEY + FI_SECRET_KEY are set.
pub fn spawn_export_worker_run(user_request: String, run: AgentRunResult) {
    let api_key = std::env::var("FI_API_KEY").unwrap_or_default();
    let secret_key = std::env::var("FI_SECRET_KEY").unwrap_or_default();
    if api_key.trim().is_empty() || secret_key.trim().is_empty() {
        return;
    }
    let project_name = std::env::var("FI_PROJECT_NAME")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "invariagate-hackathon".to_string());
    let endpoint = std::env::var("FI_OTLP_ENDPOINT")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_FI_OTLP_ENDPOINT.to_string());

    let payload = build_worker_otlp_payload(&project_name, &user_request, &run);
    tokio::spawn(async move {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(8))
            .build()
            .unwrap_or_default();
        let _ = client
            .post(&endpoint)
            .header("Content-Type", "application/json")
            .header("x-api-key", api_key.trim())
            .header("x-secret-key", secret_key.trim())
            .json(&payload)
            .send()
            .await;
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::agent_orchestrator::AgentMode;

    #[test]
    fn builds_redacted_otlp_payload_with_parent_and_child_spans() {
        let run = AgentRunResult {
            job_id: "job_test".into(),
            slot: 1,
            provider: "nvidia-nim".into(),
            omega_run_id: None,
            model: Some("meta/llama-3.1-70b-instruct".into()),
            final_answer: "Checked with token Bearer secret_abc123".into(),
            thinking_ms: 420,
            total_latency_ms: 1500,
            rounds_used: 2,
            tools_called: 1,
            subagents_spawned: 1,
            verdict: Some("VERIFIED".into()),
            trace_id: Some("tr_1".into()),
            paused_for_hitl: false,
            error: None,
            events: vec![AgentStreamEvent {
                event: "tool.result".into(),
                job_id: "job_test".into(),
                slot: 1,
                agent_id: "primary_orchestrator".into(),
                agent_mode: AgentMode::Primary,
                parent_call_id: None,
                timestamp: "2026-12-30T00:00:00Z".into(),
                delta: None,
                call_id: Some("c1".into()),
                tool_name: Some("db_query_readonly".into()),
                verb_active: None,
                verb_done: Some("Queried".into()),
                args_preview: Some("SELECT * FROM orders".into()),
                status: Some("ok".into()),
                detail: Some("{\"count\":4}".into()),
                latency_ms: Some(12),
                trace_id: None,
                verdict: None,
                error: None,
            }],
        };

        let payload =
            build_worker_otlp_payload("invariagate-hackathon", "Inspect order ord_1004", &run);
        let spans = payload["resourceSpans"][0]["scopeSpans"][0]["spans"]
            .as_array()
            .unwrap();
        assert_eq!(spans.len(), 2);
        let rendered = payload.to_string();
        assert!(!rendered.contains("secret_abc123"));
        assert!(rendered.contains("meta/llama-3.1-70b-instruct"));
        assert!(rendered.contains("tool.db_query_readonly"));
    }
}
