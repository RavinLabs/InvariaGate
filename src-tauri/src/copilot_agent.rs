use crate::db::Database;
use crate::guard_gateway;
use crate::ledger::AuditLedger;
use crate::security_suite;
use crate::tenants;
use crate::tracing_store;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::Path;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopilotStep {
    /// "thought" | "tool" | "error"
    pub kind: String,
    pub title: String,
    /// "ok" | "error"
    pub status: String,
    pub latency_ms: u64,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CopilotTurnResponse {
    pub conversation_id: String,
    pub trace_id: Option<String>,
    pub provider: String,
    pub model: Option<String>,
    pub thinking: Option<String>,
    pub thinking_ms: u64,
    pub steps: Vec<CopilotStep>,
    pub answer_text: Option<String>,
    pub openui_lang: Option<String>,
    pub error: Option<String>,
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
        }
    ])
}

fn run_copilot_tool(
    db: &Database,
    ledger_path: &Path,
    data_dir: &Path,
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

pub async fn run_copilot_turn(
    db_path: &Path,
    ledger_path: &Path,
    data_dir: &Path,
    conversation_id: String,
    trace_id: Option<String>,
    provider: String,
    model_override: Option<String>,
    message: String,
) -> CopilotTurnResponse {
    let total_t0 = Instant::now();
    let mut steps: Vec<CopilotStep> = Vec::new();
    let mut thinking_chunks: Vec<String> = Vec::new();

    let case_facts = Database::open(db_path)
        .ok()
        .and_then(|db| build_local_case_facts(&db, trace_id.as_deref()));

    if provider != "nvidia-nim" {
        // Honest fallback for CLI/offline-demo: run live read-only diagnostics so UI still shows real tool activity
        if let Ok(db) = Database::open(db_path) {
            let t0 = Instant::now();
            let (ok, out) = run_copilot_tool(
                &db,
                ledger_path,
                data_dir,
                "ledger_verify_chain",
                &json!({}),
            );
            steps.push(CopilotStep {
                kind: "tool".into(),
                title: "ledger_verify_chain".into(),
                status: if ok { "ok" } else { "error" }.into(),
                latency_ms: t0.elapsed().as_millis() as u64,
                detail: out,
            });
            let t1 = Instant::now();
            let (ok2, out2) =
                run_copilot_tool(&db, ledger_path, data_dir, "kill_switch_status", &json!({}));
            steps.push(CopilotStep {
                kind: "tool".into(),
                title: "kill_switch_status".into(),
                status: if ok2 { "ok" } else { "error" }.into(),
                latency_ms: t1.elapsed().as_millis() as u64,
                detail: out2,
            });
        }
        return CopilotTurnResponse {
            conversation_id,
            trace_id,
            provider: provider.clone(),
            model: model_override,
            thinking: Some(format!(
                "Provider '{}' is not configured for multi-step OpenAI tool_calls chat yet; executed live Rust read-only tools instead.",
                provider
            )),
            thinking_ms: total_t0.elapsed().as_millis() as u64,
            steps,
            answer_text: Some(format!(
                "Ran live read-only checks for \"{}\". Select NVIDIA NIM (with a valid API key) in the top header picker for full multi-step AI reasoning and tool chaining.",
                message
            )),
            openui_lang: None,
            error: None,
        };
    }

    let api_key = std::env::var("NVIDIA_API_KEY").unwrap_or_default();
    if api_key.trim().is_empty() {
        return CopilotTurnResponse {
            conversation_id,
            trace_id,
            provider,
            model: model_override,
            thinking: None,
            thinking_ms: 0,
            steps,
            answer_text: None,
            openui_lang: None,
            error: Some(
                "NVIDIA_API_KEY is not set. Add it in Settings -> Providers or .env.".into(),
            ),
        };
    }

    let model = model_override
        .filter(|m| !m.trim().is_empty() && m.trim() != "default")
        .unwrap_or_else(|| {
            std::env::var("NVIDIA_MODEL")
                .unwrap_or_else(|_| "meta/llama-3.1-70b-instruct".to_string())
        });

    let system_prompt = "You are InvariaGate Copilot, a concise, grounded operations engineer. \
        You have real read-only Rust tools (ledger_verify_chain, kill_switch_status, security_regression_run, tenant_list, case_get_detail). \
        Call tools whenever you need real facts. Never invent numbers, hashes, or verdicts. \
        Give a clear, structured, natural-language answer (max 5 short lines) backed strictly by tool outputs and selected case facts.";

    let mut messages = vec![
        json!({ "role": "system", "content": system_prompt }),
        json!({
            "role": "user",
            "content": match case_facts {
                Some(ref f) => format!("Selected case context:\n{}\n\nAdmin question: {}", f, message),
                None => message.clone(),
            }
        }),
    ];

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return CopilotTurnResponse {
                conversation_id,
                trace_id,
                provider,
                model: Some(model),
                thinking: None,
                thinking_ms: total_t0.elapsed().as_millis() as u64,
                steps,
                answer_text: None,
                openui_lang: None,
                error: Some(format!("HTTP client error: {}", e)),
            };
        }
    };

    let tools = copilot_tool_definitions();
    let mut final_answer: Option<String> = None;
    let mut last_error: Option<String> = None;

    for _round in 0..3 {
        let body = json!({
            "model": model,
            "temperature": 0.2,
            "max_tokens": 1024,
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
                last_error = Some(format!("Network error calling {}: {}", model, e));
                break;
            }
        };

        let status = resp.status();
        let raw = resp.text().await.unwrap_or_default();
        if !status.is_success() {
            last_error = Some(format!(
                "NVIDIA API HTTP {} for model '{}': {}",
                status.as_u16(),
                model,
                raw.chars().take(240).collect::<String>()
            ));
            break;
        }

        let Ok(parsed) = serde_json::from_str::<Value>(&raw) else {
            last_error = Some("Invalid JSON returned from provider".into());
            break;
        };

        let msg = &parsed["choices"][0]["message"];
        if let Some(rc) = msg["reasoning_content"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
        {
            thinking_chunks.push(rc.trim().to_string());
        }

        let tool_calls = msg["tool_calls"].as_array().cloned().unwrap_or_default();
        if !tool_calls.is_empty() {
            messages.push(msg.clone());
            let Ok(db) = Database::open(db_path) else {
                last_error = Some("Failed to open SQLite DB for tool execution".into());
                break;
            };
            for tc in tool_calls {
                let tc_id = tc["id"].as_str().unwrap_or("call_1");
                let fn_name = tc["function"]["name"].as_str().unwrap_or("");
                let fn_args_raw = tc["function"]["arguments"].as_str().unwrap_or("{}");
                let fn_args: Value = serde_json::from_str(fn_args_raw).unwrap_or(json!({}));

                let t0 = Instant::now();
                let (ok, output) = run_copilot_tool(&db, ledger_path, data_dir, fn_name, &fn_args);
                let ms = t0.elapsed().as_millis() as u64;

                steps.push(CopilotStep {
                    kind: "tool".into(),
                    title: fn_name.to_string(),
                    status: if ok { "ok" } else { "error" }.into(),
                    latency_ms: ms,
                    detail: output.clone(),
                });

                messages.push(json!({
                    "role": "tool",
                    "tool_call_id": tc_id,
                    "content": output
                }));
            }
            continue;
        }

        let text = msg["content"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        if let Some(t) = text {
            final_answer = Some(t);
            break;
        } else {
            last_error = Some(format!(
                "Model '{}' returned an empty message. Try picking another model in the header picker.",
                model
            ));
            break;
        }
    }

    let thinking = if thinking_chunks.is_empty() {
        None
    } else {
        Some(thinking_chunks.join("\n\n"))
    };

    CopilotTurnResponse {
        conversation_id,
        trace_id,
        provider,
        model: Some(model),
        thinking,
        thinking_ms: total_t0.elapsed().as_millis() as u64,
        steps,
        answer_text: final_answer,
        openui_lang: None,
        error: last_error,
    }
}
