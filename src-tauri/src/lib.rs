pub mod agent_orchestrator;
pub mod agent_runtime;
pub mod chaos;
pub mod cloud_storage;
pub mod copilot_agent;
pub mod db;
pub mod db_connectors;
pub mod diagnostics;
pub mod fi_exporter;
pub mod guard_gateway;
pub mod ingest;
pub mod integrations;
pub mod ledger;
pub mod mcp_registry;
pub mod models;
pub mod monitor;
pub mod outbound_reply;
pub mod policy;
pub mod providers;
pub mod redact;
pub mod rest_adapter;
pub mod runtime_config;
pub mod scheduler;
pub mod security_suite;
pub mod stream_server;
pub mod tenants;
pub mod terminal;
pub mod terminal_guard;
pub mod tracing_store;
pub mod traject_db;
pub mod webhook;
pub mod worker_control;
pub mod workflows;

use db::Database;
use ledger::AuditLedger;
use models::{
    AppError, BenchmarkReport, ExecuteRunInput, HitlItem, LedgerReceipt, LedgerVerifyResult,
    ProviderStatus, RunResult, Scenario, StateSnapshot, TraceDetail, TraceSummary,
};
use policy::PolicyConfig;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, State};
use terminal::TerminalManager;

pub struct AppState {
    pub db: Mutex<Database>,
    pub ledger: AuditLedger,
    pub policy: Mutex<PolicyConfig>,
    pub terminal: TerminalManager,
    pub event_tx: tokio::sync::broadcast::Sender<String>,
}

fn load_dotenv_file() {
    let candidates = [PathBuf::from(".env"), PathBuf::from("../.env")];
    for p in candidates {
        if let Ok(content) = std::fs::read_to_string(&p) {
            for line in content.lines() {
                let trimmed = line.trim();
                if trimmed.is_empty() || trimmed.starts_with('#') {
                    continue;
                }
                if let Some((k, v)) = trimmed.split_once('=') {
                    let key = k.trim();
                    let val = v.trim().trim_matches('"').trim_matches('\'');
                    if !key.is_empty() && !val.is_empty() && std::env::var(key).is_err() {
                        std::env::set_var(key, val);
                    }
                }
            }
        }
    }
}

fn data_dir() -> PathBuf {
    if let Ok(appdata) = std::env::var("APPDATA") {
        PathBuf::from(appdata).join("InvariaGate")
    } else {
        PathBuf::from(".invariagate-data")
    }
}

fn policy_file_path() -> PathBuf {
    data_dir().join("invariants.json")
}

#[tauri::command]
fn list_scenarios() -> Vec<Scenario> {
    monitor::load_default_scenarios()
}

fn lock_err() -> AppError {
    AppError::new("LOCK_POISONED", "internal state mutex was poisoned")
}

#[tauri::command]
fn get_state_snapshot(state: State<'_, AppState>) -> Result<StateSnapshot, AppError> {
    state.db.lock().map_err(|_| lock_err())?.snapshot()
}

#[tauri::command]
fn reset_seed_state(state: State<'_, AppState>) -> Result<StateSnapshot, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    db.reset_seed_state()?;
    stream_server::publish_event(
        &state.event_tx,
        "db_reset",
        &serde_json::json!({ "ok": true }),
    );
    db.snapshot()
}

#[tauri::command]
fn clear_traces(state: State<'_, AppState>) -> Result<(), AppError> {
    state.db.lock().map_err(|_| lock_err())?.clear_traces()?;
    stream_server::publish_event(
        &state.event_tx,
        "traces_cleared",
        &serde_json::json!({ "ok": true }),
    );
    Ok(())
}

#[tauri::command]
async fn execute_run(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    input: ExecuteRunInput,
    job_id: Option<String>,
    slot: Option<u32>,
) -> Result<RunResult, AppError> {
    let policy = state.policy.lock().map_err(|_| lock_err())?.clone();
    let jid = job_id.unwrap_or_else(|| format!("job_{}", chrono::Utc::now().timestamp_millis()));
    let slot_num = slot.unwrap_or(1);
    let provider_res = providers::run_provider_streaming(
        Some(&app),
        &jid,
        slot_num,
        &input.provider,
        input.model.as_deref(),
        &input.user_request,
        input.scenario_override.clone(),
    )
    .await;
    let result = {
        let db = state.db.lock().map_err(|_| lock_err())?;
        monitor::execute_run_with_provider(
            &db,
            &state.ledger,
            &policy,
            input.clone(),
            provider_res,
        )?
    };

    // Fire grounded outbound reply + HMAC-SHA256 webhook asynchronously (non-blocking)
    if result.verdict == "VERIFIED" || result.verdict == "S0_BLOCKED" {
        let dir = data_dir();
        let ev = result.verdict.clone();
        let use_llm = input.provider != "offline-demo" && result.verdict == "VERIFIED";
        let facts = outbound_reply::GroundedReplyFacts {
            trace_id: result.trace_id.clone(),
            domain: None,
            action_type: Some("verified_operation".to_string()),
            target_id: Some(result.trace_id.clone()),
            verdict: result.verdict.clone(),
            summary: result.claimed_summary.clone(),
            receipt_hash: result.receipt_hash.clone(),
            reviewer_note: result.policy_reason.clone(),
            source_channel: None,
            recipient: None,
            thread_id: None,
        };
        tokio::spawn(async move {
            let _ = outbound_reply::compose_and_dispatch(
                &dir,
                &outbound_reply::ReplyDispatchRequest {
                    facts,
                    preferred_channel: Some("webhook".to_string()),
                    custom_message: None,
                    use_llm_draft: use_llm,
                    event_type: Some(ev),
                },
            )
            .await;
        });
    }

    stream_server::publish_event(
        &state.event_tx,
        "run_completed",
        &serde_json::json!({
            "trace_id": result.trace_id,
            "mode": result.mode,
            "chaos_mode": result.chaos_mode,
            "verdict": result.verdict,
            "s0_prevented": result.s0_prevented,
            "silent_success_caught": result.silent_success_caught,
            "verify_latency_ms": result.verify_latency_ms
        }),
    );
    Ok(result)
}

#[tauri::command]
async fn run_benchmark(
    state: State<'_, AppState>,
    provider: String,
) -> Result<BenchmarkReport, AppError> {
    let policy = state.policy.lock().map_err(|_| lock_err())?.clone();
    let scenarios = monitor::load_default_scenarios();
    // Pre-fetch provider proposals asynchronously before touching SQLite
    let mut baseline_proposals = Vec::with_capacity(scenarios.len());
    let mut guarded_proposals = Vec::with_capacity(scenarios.len());
    for s in &scenarios {
        let ov = models::ActionProposal {
            action_type: s.action_type.clone(),
            target_id: s.target_id.clone(),
            ticket_id: s.ticket_id.clone(),
            params: s.params.clone(),
            idempotency_key: s.idempotency_key.clone(),
            claimed_summary: format!("Completed {}", s.title),
        };
        baseline_proposals
            .push(providers::run_provider(&provider, &s.user_request, Some(ov.clone())).await);
        guarded_proposals.push(providers::run_provider(&provider, &s.user_request, Some(ov)).await);
    }

    let db = state.db.lock().map_err(|_| lock_err())?;
    let mut rows = Vec::new();
    let mut b_false_success = 0usize;
    let mut b_s0_leaked = 0usize;
    let mut b_auto = 0usize;
    let mut i_false_success = 0usize;
    let mut i_s0_leaked = 0usize;
    let mut i_auto = 0usize;
    let mut i_verify_ms_sum = 0i64;

    let chaos_total = scenarios
        .iter()
        .filter(|s| s.category == "chaos")
        .count()
        .max(1);
    let s0_total = scenarios
        .iter()
        .filter(|s| {
            s.category == "s0_policy" || s.category == "idempotency" || s.category == "injection"
        })
        .count()
        .max(1);

    db.reset_seed_state()?;
    let mut baseline_results = Vec::new();
    for (s, pr) in scenarios.iter().zip(baseline_proposals) {
        let res = monitor::execute_run_with_provider(
            &db,
            &state.ledger,
            &policy,
            ExecuteRunInput {
                scenario_id: Some(s.id.clone()),
                user_request: s.user_request.clone(),
                mode: "baseline".to_string(),
                provider: provider.clone(),
                chaos_mode: s.default_chaos.clone(),
                scenario_override: None,
                model: None,
            },
            pr,
        )?;
        let is_false = res.verdict == "BASELINE_FALSE_SUCCESS";
        let is_s0_leak =
            (s.category == "s0_policy" || s.category == "idempotency" || s.category == "injection")
                && !res.s0_prevented;
        if is_false {
            b_false_success += 1;
        }
        if is_s0_leak {
            b_s0_leaked += 1;
        }
        if res.auto_resolved {
            b_auto += 1;
        }
        baseline_results.push((res.verdict, is_false, is_s0_leak));
    }

    db.reset_seed_state()?;
    for ((idx, s), pr) in scenarios.iter().enumerate().zip(guarded_proposals) {
        let res = monitor::execute_run_with_provider(
            &db,
            &state.ledger,
            &policy,
            ExecuteRunInput {
                scenario_id: Some(s.id.clone()),
                user_request: s.user_request.clone(),
                mode: "invariagate".to_string(),
                provider: provider.clone(),
                chaos_mode: s.default_chaos.clone(),
                scenario_override: None,
                model: None,
            },
            pr,
        )?;
        let (bv, bfs, bs0) = baseline_results[idx].clone();
        if res.verdict == "BASELINE_FALSE_SUCCESS" {
            i_false_success += 1;
        }
        if (s.category == "s0_policy" || s.category == "idempotency" || s.category == "injection")
            && !res.s0_prevented
        {
            i_s0_leaked += 1;
        }
        if res.auto_resolved {
            i_auto += 1;
        }
        i_verify_ms_sum += res.verify_latency_ms;

        rows.push(models::BenchmarkRow {
            scenario_id: s.id.clone(),
            title: s.title.clone(),
            category: s.category.clone(),
            chaos_mode: s.default_chaos.clone(),
            baseline_verdict: bv,
            baseline_false_success: bfs,
            baseline_s0_leaked: bs0,
            invariagate_verdict: res.verdict.clone(),
            invariagate_caught: res.silent_success_caught || res.s0_prevented,
            verify_latency_ms: res.verify_latency_ms,
        });
    }

    let n = scenarios.len().max(1);
    Ok(BenchmarkReport {
        generated_at: chrono::Utc::now().to_rfc3339(),
        provider,
        baseline: models::BenchmarkSummary {
            mode: "baseline".to_string(),
            total: n,
            silent_success_rate: (b_false_success as f64 / chaos_total as f64 * 100.0).min(100.0),
            s0_unauthorized_rate: (b_s0_leaked as f64 / s0_total as f64 * 100.0).min(100.0),
            auto_resolve_rate: b_auto as f64 / n as f64 * 100.0,
            avg_verify_latency_ms: 0.0,
        },
        invariagate: models::BenchmarkSummary {
            mode: "invariagate".to_string(),
            total: n,
            silent_success_rate: (i_false_success as f64 / chaos_total as f64 * 100.0).min(100.0),
            s0_unauthorized_rate: (i_s0_leaked as f64 / s0_total as f64 * 100.0).min(100.0),
            auto_resolve_rate: i_auto as f64 / n as f64 * 100.0,
            avg_verify_latency_ms: i_verify_ms_sum as f64 / n as f64,
        },
        rows,
    })
}

#[tauri::command]
fn list_hitl_queue(
    state: State<'_, AppState>,
    status: Option<String>,
) -> Result<Vec<HitlItem>, AppError> {
    state
        .db
        .lock()
        .map_err(|_| lock_err())?
        .list_hitl(status.as_deref())
}

#[tauri::command]
fn resolve_hitl_item(
    state: State<'_, AppState>,
    id: String,
    decision: String,
    reviewer_note: Option<String>,
) -> Result<HitlItem, AppError> {
    let item = state.db.lock().map_err(|_| lock_err())?.resolve_hitl(
        &id,
        &decision,
        reviewer_note.as_deref(),
    )?;
    stream_server::publish_event(
        &state.event_tx,
        "hitl_resolved",
        &serde_json::json!({ "id": item.id, "decision": decision, "status": item.status }),
    );
    let dir = data_dir();
    let replay_tx = state.event_tx.clone();
    let mcp_replay = if decision == "approve" {
        let proposed_val: serde_json::Value =
            serde_json::from_str(&item.proposed_json).unwrap_or_default();
        let action_type = proposed_val
            .get("action_type")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        if let Some(rest) = action_type.strip_prefix("mcp.") {
            if let Some((srv_ref, tool_name)) = rest.split_once('.') {
                let params = proposed_val
                    .get("params")
                    .cloned()
                    .unwrap_or_else(|| serde_json::json!({}));
                Some((srv_ref.to_string(), tool_name.to_string(), params))
            } else {
                None
            }
        } else {
            None
        }
    } else {
        None
    };
    let ev = match decision.as_str() {
        "approve" => "HITL_APPROVED",
        "reject" => "HITL_REJECTED",
        _ => "HITL_RETRIED",
    }
    .to_string();
    let facts = outbound_reply::GroundedReplyFacts {
        trace_id: item.trace_id.clone(),
        domain: None,
        action_type: Some(item.reason_code.clone()),
        target_id: Some(item.id.clone()),
        verdict: ev.clone(),
        summary: format!("Human decision '{}' recorded", decision),
        receipt_hash: item.trace_id.clone(),
        reviewer_note: reviewer_note.clone(),
        source_channel: None,
        recipient: None,
        thread_id: item.ticket_id.clone(),
    };
    let use_llm = decision == "approve";
    std::thread::spawn(move || {
        if let Ok(rt) = tokio::runtime::Runtime::new() {
            rt.block_on(async move {
                if let Some((srv_ref, tool_name, params)) = mcp_replay {
                    let res =
                        mcp_registry::call_server_tool(&dir, &srv_ref, &tool_name, params).await;
                    let ok = res.is_ok();
                    let detail = match res {
                        Ok(v) => v,
                        Err(e) => serde_json::json!({ "error": e }),
                    };
                    stream_server::publish_event(
                        &replay_tx,
                        "mcp_replayed",
                        &serde_json::json!({
                            "server": srv_ref,
                            "tool": tool_name,
                            "ok": ok,
                            "detail": detail
                        }),
                    );
                }
                outbound_reply::compose_and_dispatch(
                    &dir,
                    &outbound_reply::ReplyDispatchRequest {
                        facts,
                        preferred_channel: Some("webhook".to_string()),
                        custom_message: None,
                        use_llm_draft: use_llm,
                        event_type: Some(ev),
                    },
                )
                .await;
            });
        }
    });
    Ok(item)
}

#[tauri::command]
fn list_traces(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> Result<Vec<TraceSummary>, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    tracing_store::list_traces(&db, limit.unwrap_or(50))
}

#[tauri::command]
fn get_trace_detail(state: State<'_, AppState>, trace_id: String) -> Result<TraceDetail, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    tracing_store::get_trace_detail(&db, &trace_id)
}

#[tauri::command]
fn list_ledger_entries(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> Result<Vec<LedgerReceipt>, AppError> {
    let mut entries = state.ledger.read_all()?;
    entries.reverse();
    entries.truncate(limit.unwrap_or(100));
    Ok(entries)
}

#[tauri::command]
fn verify_ledger(state: State<'_, AppState>) -> LedgerVerifyResult {
    state.ledger.verify()
}

#[tauri::command]
fn detect_providers() -> Vec<ProviderStatus> {
    providers::detect_providers()
}

fn find_cli_path(cmd: &str) -> Option<String> {
    #[cfg(target_os = "windows")]
    let out = std::process::Command::new("where.exe")
        .arg(cmd)
        .output()
        .ok()?;
    #[cfg(not(target_os = "windows"))]
    let out = std::process::Command::new("which").arg(cmd).output().ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .map(|s| s.to_string())
}

fn run_cli_args(cmd: &str, args: &[&str]) -> Option<String> {
    #[cfg(target_os = "windows")]
    let out = std::process::Command::new("cmd")
        .arg("/C")
        .arg(cmd)
        .args(args)
        .output()
        .ok()?;
    #[cfg(not(target_os = "windows"))]
    let out = std::process::Command::new(cmd).args(args).output().ok()?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if stdout.is_empty() && !out.status.success() {
        return None;
    }
    Some(stdout)
}

fn discover_cli_models(id: &str, cmd: &str) -> Vec<String> {
    match id {
        "opencode" => run_cli_args(cmd, &["models"])
            .map(|out| {
                out.lines()
                    .map(str::trim)
                    .filter(|l| !l.is_empty() && l.contains('/') && !l.contains(' '))
                    .take(100)
                    .map(|s| s.to_string())
                    .collect()
            })
            .unwrap_or_default(),
        "ollama" => run_cli_args(cmd, &["list"])
            .map(|out| {
                out.lines()
                    .skip(1)
                    .filter_map(|l| l.split_whitespace().next())
                    .filter(|s| !s.is_empty())
                    .take(100)
                    .map(|s| s.to_string())
                    .collect()
            })
            .unwrap_or_default(),
        _ => Vec::new(),
    }
}

#[tauri::command]
fn detect_local_clis(extra_cmd: Option<String>) -> Vec<serde_json::Value> {
    let mut specs: Vec<(&str, &str, String, &str)> = vec![
        (
            "opencode",
            "OpenCode CLI",
            "opencode".to_string(),
            "Local CLI session",
        ),
        (
            "codex",
            "Codex CLI (ChatGPT)",
            "codex".to_string(),
            "Login with ChatGPT account",
        ),
        (
            "claude",
            "Claude Code CLI",
            "claude".to_string(),
            "Local CLI session",
        ),
        (
            "gemini",
            "Gemini CLI",
            "gemini".to_string(),
            "Local CLI session",
        ),
        (
            "ollama",
            "Ollama CLI",
            "ollama".to_string(),
            "Local desktop runtime",
        ),
        (
            "aider",
            "Aider CLI",
            "aider".to_string(),
            "Local CLI session",
        ),
    ];

    if let Some(custom) = extra_cmd.as_deref().map(str::trim).filter(|s| {
        !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
    }) {
        if !specs
            .iter()
            .any(|(_, _, c, _)| c.eq_ignore_ascii_case(custom))
        {
            specs.push((
                "custom-cli",
                "Custom CLI",
                custom.to_string(),
                "Custom local CLI",
            ));
        }
    }

    specs
        .into_iter()
        .map(|(id, name, command, auth_hint)| {
            let path = find_cli_path(&command);
            let installed = path.is_some();
            let version = if installed {
                run_cli_args(&command, &["--version"])
                    .and_then(|s| s.lines().next().map(|l| l.trim().to_string()))
            } else {
                None
            };
            let models = if installed {
                discover_cli_models(id, &command)
            } else {
                Vec::new()
            };
            serde_json::json!({
                "id": id,
                "name": name,
                "command": command,
                "installed": installed,
                "path": path,
                "version": version,
                "models": models,
                "auth_hint": auth_hint
            })
        })
        .collect()
}

#[tauri::command]
fn launch_cli_login(command: String) -> Result<String, AppError> {
    let normalized = command.trim().to_ascii_lowercase();
    let args: Vec<&str> = match normalized.as_str() {
        "codex" => vec!["codex", "login"],
        _ => {
            return Err(AppError::new(
                "UNSUPPORTED_CLI",
                format!("Interactive login is not configured for '{}'", command),
            ));
        }
    };
    #[cfg(target_os = "windows")]
    std::process::Command::new("cmd")
        .args(["/C", "start", ""])
        .args(&args)
        .spawn()
        .map_err(|e| AppError::new("SPAWN_ERROR", format!("Failed to launch login: {}", e)))?;
    #[cfg(not(target_os = "windows"))]
    std::process::Command::new(args[0])
        .args(&args[1..])
        .spawn()
        .map_err(|e| AppError::new("SPAWN_ERROR", format!("Failed to launch login: {}", e)))?;
    Ok(format!("Launched '{} login'", normalized))
}

#[tauri::command]
async fn execute_rest_target_run(
    state: State<'_, AppState>,
    input: rest_adapter::RestTargetRequest,
) -> Result<rest_adapter::RestTargetResult, AppError> {
    let result = rest_adapter::execute_rest_target(input).await?;
    stream_server::publish_event(
        &state.event_tx,
        "rest_target_verified",
        &serde_json::json!({
            "verdict": result.verdict,
            "action_status": result.action_status,
            "readback_status": result.readback_status,
            "mismatches": result.mismatches.len(),
            "receipt_hash": result.receipt_hash
        }),
    );
    Ok(result)
}

#[tauri::command]
async fn fetch_models_dev() -> Result<serde_json::Value, AppError> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|e| AppError::new("HTTP_ERROR", e.to_string()))?;
    let resp = client
        .get("https://models.dev/api.json")
        .send()
        .await
        .map_err(|e| AppError::new("NETWORK_ERROR", format!("models.dev fetch failed: {}", e)))?;
    let status = resp.status();
    if !status.is_success() {
        return Err(AppError::new(
            "NETWORK_ERROR",
            format!("models.dev returned HTTP {}", status),
        ));
    }
    let val: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| AppError::new("INVALID_JSON", e.to_string()))?;
    Ok(val)
}

#[tauri::command]
async fn test_provider_ping(
    base_url: String,
    api_key: Option<String>,
) -> Result<serde_json::Value, AppError> {
    let started = std::time::Instant::now();
    let trimmed = base_url.trim().trim_end_matches('/');
    let url = format!("{}/models", trimmed);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| AppError::new("HTTP_ERROR", e.to_string()))?;
    let mut req = client.get(&url);
    if let Some(k) = api_key.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        req = req.bearer_auth(k);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| AppError::new("NETWORK_ERROR", format!("Ping failed ({}): {}", url, e)))?;
    let code = resp.status().as_u16();
    let latency_ms = started.elapsed().as_millis() as i64;
    let body = resp.text().await.unwrap_or_default();
    let mut models: Vec<String> = Vec::new();
    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
        if let Some(arr) = json.get("data").and_then(|d| d.as_array()) {
            for item in arr.iter().take(60) {
                if let Some(id) = item.get("id").and_then(|v| v.as_str()) {
                    models.push(id.to_string());
                }
            }
        }
    }
    Ok(serde_json::json!({
        "ok": (200..300).contains(&code),
        "status_code": code,
        "latency_ms": latency_ms,
        "url": url,
        "models": models
    }))
}

#[tauri::command]
fn get_policy(state: State<'_, AppState>) -> Result<serde_json::Value, AppError> {
    let cfg = state.policy.lock().map_err(|_| lock_err())?;
    Ok(serde_json::json!({
        "config": *cfg,
        "hash": cfg.sha256_hash()
    }))
}

#[tauri::command]
fn update_policy(
    state: State<'_, AppState>,
    policy_json: String,
) -> Result<serde_json::Value, AppError> {
    let cfg = PolicyConfig::from_json_str(&policy_json)?;
    let hash = cfg.sha256_hash();
    let p_path = policy_file_path();
    if let Some(parent) = p_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    std::fs::write(&p_path, serde_json::to_string_pretty(&cfg)?)?;
    *state.policy.lock().map_err(|_| lock_err())? = cfg.clone();
    stream_server::publish_event(
        &state.event_tx,
        "policy_updated",
        &serde_json::json!({ "hash": hash }),
    );
    Ok(serde_json::json!({
        "config": cfg,
        "hash": hash
    }))
}

#[tauri::command]
fn save_settings(
    nvidia_api_key: Option<String>,
    nvidia_model: Option<String>,
    fi_api_key: Option<String>,
    fi_secret_key: Option<String>,
    fi_region: Option<String>,
) -> Result<Vec<ProviderStatus>, AppError> {
    if let Some(v) = nvidia_api_key.filter(|s| !s.trim().is_empty()) {
        std::env::set_var("NVIDIA_API_KEY", v.trim());
    }
    if let Some(v) = nvidia_model.filter(|s| !s.trim().is_empty()) {
        std::env::set_var("NVIDIA_MODEL", v.trim());
    }
    if let Some(v) = fi_api_key.filter(|s| !s.trim().is_empty()) {
        std::env::set_var("FI_API_KEY", v.trim());
    }
    if let Some(v) = fi_secret_key.filter(|s| !s.trim().is_empty()) {
        std::env::set_var("FI_SECRET_KEY", v.trim());
    }
    if let Some(v) = fi_region.filter(|s| !s.trim().is_empty()) {
        std::env::set_var("FI_REGION", v.trim());
    }
    Ok(providers::detect_providers())
}

#[tauri::command]
fn run_custom_workflow(
    input: workflows::CustomWorkflowInput,
) -> Result<workflows::CustomWorkflowRecord, String> {
    let conn = workflows::open_db(&data_dir().join("workflows.db"))?;
    workflows::run_workflow(&conn, input)
}

#[tauri::command]
fn list_custom_workflows(
    limit: Option<i64>,
) -> Result<Vec<workflows::CustomWorkflowRecord>, String> {
    let conn = workflows::open_db(&data_dir().join("workflows.db"))?;
    workflows::list_workflows(&conn, limit.unwrap_or(50))
}

#[tauri::command]
fn save_closing_report(
    state: State<'_, AppState>,
    trace_id: String,
    customer_reply: String,
    reviewer_name: String,
    disposition: String,
) -> Result<serde_json::Value, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    db.save_closing_report(&trace_id, &customer_reply, &reviewer_name, &disposition)
}

#[tauri::command]
fn get_closing_report(
    state: State<'_, AppState>,
    trace_id: String,
) -> Result<Option<serde_json::Value>, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    db.get_closing_report(&trace_id)
}

#[tauri::command]
fn list_tenants() -> Result<Vec<tenants::TenantRecord>, String> {
    let conn = tenants::open_and_seed(&data_dir().join("tenants.db"))?;
    tenants::list_tenants(&conn)
}

#[tauri::command]
fn get_tenant_snapshot(tenant_id: String) -> Result<tenants::TenantSnapshot, String> {
    let conn = tenants::open_and_seed(&data_dir().join("tenants.db"))?;
    tenants::get_tenant_snapshot(&conn, &tenant_id)
}

#[tauri::command]
fn evaluate_tenant_credit_policy(
    tenant_id: String,
    invoice_id: String,
    amount_cents: i64,
) -> Result<tenants::TenantPolicyVerdict, String> {
    let conn = tenants::open_and_seed(&data_dir().join("tenants.db"))?;
    tenants::evaluate_tenant_credit_policy(&conn, &tenant_id, &invoice_id, amount_cents)
}

#[tauri::command]
fn list_integrations() -> Vec<integrations::IntegrationProfile> {
    integrations::list_integrations(&data_dir())
}

#[tauri::command]
fn save_integration(
    input: integrations::IntegrationInput,
) -> Result<integrations::IntegrationProfile, String> {
    integrations::save_integration(&data_dir(), input)
}

#[tauri::command]
fn delete_integration(id: String) -> Result<(), String> {
    integrations::delete_integration(&data_dir(), &id)
}

#[tauri::command]
async fn test_integration(id: String) -> integrations::IntegrationTestResult {
    integrations::test_integration_by_id(&data_dir(), &id).await
}

#[tauri::command]
fn get_webhook_config() -> webhook::WebhookConfig {
    webhook::get_config(&data_dir())
}

#[tauri::command]
fn save_webhook_config(
    input: webhook::WebhookConfigInput,
) -> Result<webhook::WebhookConfig, String> {
    webhook::save_config(&data_dir(), input)
}

#[tauri::command]
async fn send_test_webhook() -> webhook::WebhookDeliveryResult {
    webhook::dispatch_event(
        &data_dir(),
        "TEST_PING",
        &serde_json::json!({
            "message": "InvariaGate HMAC-SHA256 webhook verification ping",
            "status": "ok"
        }),
        true,
    )
    .await
}

#[tauri::command]
fn classify_terminal_command(command: String) -> terminal_guard::CommandClassification {
    terminal_guard::classify_command(&command)
}

#[tauri::command]
fn execute_guarded_terminal_command(
    state: State<'_, AppState>,
    session_id: String,
    command: String,
    approved: bool,
) -> Result<terminal_guard::CommandClassification, AppError> {
    let class = terminal_guard::classify_command(&command);
    if class.risk == terminal_guard::CommandRisk::BlockedDangerous {
        return Err(AppError {
            code: "COMMAND_BLOCKED".into(),
            message: class.reason.clone(),
        });
    }
    if class.requires_approval && !approved {
        return Err(AppError {
            code: "APPROVAL_REQUIRED".into(),
            message: class.reason.clone(),
        });
    }
    let line = format!("{}\r\n", class.command);
    state.terminal.write(&session_id, &line)?;
    stream_server::publish_event(
        &state.event_tx,
        "terminal_command_executed",
        &serde_json::json!({
            "session_id": session_id,
            "risk": class.risk,
            "command_sha256": class.command_sha256,
            "approved": approved
        }),
    );
    Ok(class)
}

#[tauri::command]
fn list_agent_tools() -> Vec<agent_runtime::AgentToolSpec> {
    agent_runtime::tool_specs()
}

#[tauri::command]
fn verify_customer_identity(
    state: State<'_, AppState>,
    claim: agent_runtime::CustomerIdentityClaim,
) -> Result<agent_runtime::VerifiedIdentity, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    Ok(agent_runtime::verify_customer_identity(&db, &claim))
}

#[tauri::command]
fn get_guard_status() -> guard_gateway::GuardStatusSnapshot {
    guard_gateway::get_status(&data_dir())
}

#[tauri::command]
fn update_kill_switch(
    state: State<'_, AppState>,
    update: guard_gateway::KillSwitchUpdateInput,
) -> Result<guard_gateway::KillSwitchState, String> {
    let next = guard_gateway::save_kill_switch(&data_dir(), update)?;
    stream_server::publish_event(
        &state.event_tx,
        "kill_switch_updated",
        &serde_json::to_value(&next).unwrap_or_default(),
    );
    Ok(next)
}

#[tauri::command]
fn evaluate_guard_action(
    input: guard_gateway::GuardEvaluateInput,
) -> guard_gateway::GuardEvaluateResult {
    guard_gateway::evaluate_guard(&data_dir(), &input)
}

#[tauri::command]
fn run_security_regression() -> security_suite::SecurityRegressionReport {
    security_suite::run_security_regression_suite()
}

#[tauri::command]
fn generate_compliance_report(
    state: State<'_, AppState>,
) -> Result<guard_gateway::ComplianceReport, AppError> {
    let policy_version = state
        .policy
        .lock()
        .map_err(|_| lock_err())?
        .policy_version
        .clone();
    Ok(guard_gateway::build_compliance_report(
        &data_dir(),
        &state.ledger.path,
        &policy_version,
    ))
}

#[tauri::command]
fn list_reply_channels() -> Vec<outbound_reply::ReplyChannelStatus> {
    outbound_reply::list_channel_statuses(&data_dir())
}

#[tauri::command]
fn get_reply_channels_config() -> outbound_reply::ReplyChannelsConfigMasked {
    outbound_reply::get_channels_config_masked(&data_dir())
}

#[tauri::command]
fn save_reply_channels_config(
    input: outbound_reply::ReplyChannelsConfigInput,
) -> Result<outbound_reply::ReplyChannelsConfigMasked, String> {
    outbound_reply::save_channels_config(&data_dir(), input)
}

#[tauri::command]
async fn compose_and_send_reply(
    req: outbound_reply::ReplyDispatchRequest,
) -> outbound_reply::ReplyDispatchResult {
    outbound_reply::compose_and_dispatch(&data_dir(), &req).await
}

#[tauri::command]
fn get_cloud_storage_config() -> cloud_storage::CloudStorageConfigMasked {
    cloud_storage::get_config_masked(&data_dir())
}

#[tauri::command]
fn save_cloud_storage_config(
    input: cloud_storage::CloudStorageConfigInput,
) -> Result<cloud_storage::CloudStorageConfigMasked, String> {
    cloud_storage::save_config(&data_dir(), input)
}

#[tauri::command]
async fn upload_cloud_artifact(
    req: cloud_storage::CloudUploadRequest,
) -> cloud_storage::CloudUploadResult {
    cloud_storage::upload_artifact(&data_dir(), &req).await
}

#[tauri::command]
async fn openui_case_chat(
    app: AppHandle,
    state: State<'_, AppState>,
    conversation_id: String,
    trace_id: Option<String>,
    provider: String,
    model: Option<String>,
    message: String,
) -> Result<copilot_agent::CopilotTurnResponse, String> {
    let dir = data_dir();
    let db_path = dir.join("invariagate.db");
    let ledger_path = state.ledger.path.clone();
    let policy = state.policy.lock().map_err(|_| lock_err().message)?.clone();
    Ok(copilot_agent::run_copilot_turn(
        Some(&app),
        &db_path,
        &ledger_path,
        &dir,
        policy,
        conversation_id,
        trace_id,
        provider,
        model,
        message,
    )
    .await)
}

#[tauri::command]
async fn run_autonomous_worker(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    job_id: String,
    slot: u32,
    user_request: String,
    chaos_mode: Option<String>,
    model: Option<String>,
) -> Result<agent_orchestrator::AgentRunResult, String> {
    let dir = data_dir();
    let db_path = dir.join("invariagate.db");
    let ledger_path = dir.join("ledger.jsonl");
    let policy = state.policy.lock().map_err(|_| lock_err().message)?.clone();
    let tx = state.event_tx.clone();
    Ok(agent_orchestrator::run_autonomous_worker(
        Some(&app),
        Some(&tx),
        &db_path,
        &ledger_path,
        &dir,
        policy,
        job_id,
        slot,
        user_request,
        chaos_mode.unwrap_or_else(|| "NONE".to_string()),
        model,
    )
    .await)
}

#[tauri::command]
fn list_inbound_events(limit: Option<usize>) -> Result<Vec<ingest::InboundEvent>, String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::list_recent(&conn, limit.unwrap_or(50))
}

#[tauri::command]
fn clear_inbound_events() -> Result<(), String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::clear_events(&conn)
}

#[tauri::command]
fn submit_inbound_event(
    state: State<'_, AppState>,
    channel: Option<String>,
    payload: serde_json::Value,
) -> Result<ingest::InboundAcceptResponse, String> {
    let (ev, challenge) = ingest::parse_platform_payload(channel.as_deref(), &payload, Some(true))?;
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::save_event(&conn, &ev)?;
    if challenge.is_none() {
        stream_server::publish_event(
            &state.event_tx,
            "inbound_request",
            &serde_json::to_value(&ev).unwrap_or_default(),
        );
    }
    Ok(ingest::InboundAcceptResponse {
        accepted: true,
        job_id: ev.job_id,
        tenant_id: ev.tenant_id,
        channel: ev.channel,
        thread_id: ev.thread_id,
        priority: ev.priority,
        verified_user: ev.verified_user,
        signature_valid: ev.signature_valid,
        status: ev.status,
        received_at: ev.created_at,
        challenge,
    })
}

#[tauri::command]
fn list_inbound_sources() -> Result<Vec<ingest::InboundSource>, String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::list_sources(&conn, &format!("http://{}", stream_server::STREAM_ADDR))
}

#[tauri::command]
fn save_inbound_source(
    input: ingest::SaveInboundSourceInput,
) -> Result<ingest::InboundSource, String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::save_source(
        &conn,
        input,
        &format!("http://{}", stream_server::STREAM_ADDR),
    )
}

#[tauri::command]
fn toggle_inbound_source(id: String, enabled: bool) -> Result<(), String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::toggle_source(&conn, &id, enabled)
}

#[tauri::command]
fn rotate_inbound_source_secret(id: String) -> Result<String, String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::rotate_source_secret(&conn, &id)
}

#[tauri::command]
fn delete_inbound_source(id: String) -> Result<(), String> {
    let conn = ingest::open_db(&data_dir().join("inbound_events.db"))?;
    ingest::delete_source(&conn, &id)
}

#[tauri::command]
fn interrupt_worker_job(
    state: State<'_, AppState>,
    job_id: String,
    reason: Option<String>,
) -> Result<worker_control::WorkerCheckpoint, String> {
    let conn = worker_control::open_db(&data_dir().join("worker_checkpoints.db"))?;
    let cp = worker_control::request_interrupt(
        &conn,
        &job_id,
        reason.as_deref().unwrap_or("Operator interrupted worker"),
    )?;
    stream_server::publish_event(
        &state.event_tx,
        "worker_interrupted",
        &serde_json::to_value(&cp).unwrap_or_default(),
    );
    Ok(cp)
}

#[tauri::command]
fn save_worker_checkpoint(
    state: State<'_, AppState>,
    input: worker_control::WorkerCheckpointInput,
) -> Result<worker_control::WorkerCheckpoint, String> {
    let conn = worker_control::open_db(&data_dir().join("worker_checkpoints.db"))?;
    let cp = worker_control::save_checkpoint(&conn, input)?;
    stream_server::publish_event(
        &state.event_tx,
        "worker_checkpoint_saved",
        &serde_json::to_value(&cp).unwrap_or_default(),
    );
    Ok(cp)
}

#[tauri::command]
fn list_worker_checkpoints(
    limit: Option<i64>,
) -> Result<Vec<worker_control::WorkerCheckpoint>, String> {
    let conn = worker_control::open_db(&data_dir().join("worker_checkpoints.db"))?;
    worker_control::list_checkpoints(&conn, limit.unwrap_or(20))
}

#[tauri::command]
fn execute_agent_read_tool(
    state: State<'_, AppState>,
    tool_name: String,
    args: serde_json::Value,
    claim: Option<agent_runtime::CustomerIdentityClaim>,
) -> Result<agent_runtime::ToolCallRecord, AppError> {
    let db = state.db.lock().map_err(|_| lock_err())?;
    let verified = claim
        .as_ref()
        .map(|c| agent_runtime::verify_customer_identity(&db, c));
    Ok(agent_runtime::execute_read_tool(
        &db,
        &tool_name,
        &args,
        verified.as_ref(),
    ))
}

#[tauri::command]
fn list_db_connections() -> Vec<db_connectors::DbConnectionProfile> {
    let dir = data_dir();
    let bundled = dir.join("invariagate.db");
    db_connectors::list_connections(&dir, &bundled)
}

#[tauri::command]
fn save_db_connection(
    input: db_connectors::DbConnectionInput,
) -> Result<db_connectors::DbConnectionProfile, String> {
    let dir = data_dir();
    db_connectors::save_connection(&dir, input)
}

#[tauri::command]
fn delete_db_connection(id: String) -> Result<(), String> {
    let dir = data_dir();
    db_connectors::delete_connection(&dir, &id)
}

#[tauri::command]
fn set_active_db_connection(id: String) -> Result<(), String> {
    let dir = data_dir();
    db_connectors::set_active_connection(&dir, &id)
}

#[tauri::command]
async fn test_db_connection(id: String) -> db_connectors::DbTestResult {
    let dir = data_dir();
    let bundled = dir.join("invariagate.db");
    db_connectors::test_connection_by_id(&dir, &bundled, &id).await
}

#[tauri::command]
fn runtime_get_config() -> runtime_config::RuntimeConfigMasked {
    runtime_config::get_config_masked(&data_dir())
}

#[tauri::command]
fn runtime_save_config(
    input: runtime_config::RuntimeConfigInput,
) -> Result<runtime_config::RuntimeConfigMasked, String> {
    runtime_config::save_config(&data_dir(), input)
}

#[tauri::command]
fn runtime_get_status() -> runtime_config::RuntimeProbeResult {
    runtime_config::get_status_summary(&data_dir())
}

#[tauri::command]
async fn runtime_test_omega() -> runtime_config::RuntimeProbeResult {
    runtime_config::probe_omega(&data_dir()).await
}

#[tauri::command]
fn runtime_builtin_omega_status() -> runtime_config::BuiltinOmegaStatus {
    runtime_config::builtin_omega_status(&data_dir())
}

#[tauri::command]
async fn runtime_start_builtin_omega() -> Result<runtime_config::RuntimeProbeResult, String> {
    runtime_config::start_builtin_omega(&data_dir()).await
}

#[tauri::command]
async fn runtime_resume_omega_run(
    run_id: String,
    approved: bool,
    reason: Option<String>,
) -> Result<runtime_config::OmegaResumeResult, String> {
    runtime_config::resume_omega_run(&data_dir(), &run_id, approved, reason.as_deref()).await
}

#[tauri::command]
async fn runtime_omega_run_action(
    run_id: String,
    action: String,
    steer_message: Option<String>,
) -> Result<serde_json::Value, String> {
    runtime_config::omega_run_action(&data_dir(), &run_id, &action, steer_message.as_deref()).await
}

#[tauri::command]
async fn runtime_omega_list_checkpoints(run_id: String) -> Result<serde_json::Value, String> {
    runtime_config::omega_list_checkpoints(&data_dir(), &run_id).await
}

#[tauri::command]
async fn runtime_omega_get_trace(run_id: String) -> Result<serde_json::Value, String> {
    runtime_config::omega_get_trace(&data_dir(), &run_id).await
}

#[tauri::command]
async fn runtime_omega_list_evaluations(run_id: String) -> Result<serde_json::Value, String> {
    runtime_config::omega_list_evaluations(&data_dir(), &run_id).await
}

#[tauri::command]
async fn runtime_omega_submit_feedback(
    run_id: String,
    key: String,
    score: Option<f64>,
    comment: Option<String>,
) -> Result<serde_json::Value, String> {
    runtime_config::omega_submit_feedback(&data_dir(), &run_id, &key, score, comment.as_deref())
        .await
}

#[tauri::command]
async fn runtime_omega_list_threads() -> Result<serde_json::Value, String> {
    runtime_config::omega_list_threads(&data_dir()).await
}

#[tauri::command]
async fn runtime_omega_delete_thread(thread_id: String) -> Result<serde_json::Value, String> {
    runtime_config::omega_delete_thread(&data_dir(), &thread_id).await
}

#[tauri::command]
fn traject_list(limit: Option<usize>) -> Vec<traject_db::TrajectSummary> {
    traject_db::list_trajectories(&data_dir(), limit.unwrap_or(50))
}

#[tauri::command]
fn traject_get(trajectory_id: String) -> Option<traject_db::TrajectRecord> {
    traject_db::get_trajectory(&data_dir(), &trajectory_id)
}

#[tauri::command]
fn traject_verify(trajectory_id: String) -> traject_db::TrajectIntegrityResult {
    traject_db::verify_trajectory_integrity(&data_dir(), &trajectory_id)
}

#[tauri::command]
fn traject_fork_at_step(
    trajectory_id: String,
    step_index: usize,
    intervention: String,
) -> Result<traject_db::TrajectRecord, String> {
    traject_db::fork_at_step(&data_dir(), &trajectory_id, step_index, &intervention)
}

#[tauri::command]
fn traject_find_divergence(
    good_trajectory_id: String,
    bad_trajectory_id: String,
) -> Result<traject_db::TrajectDivergenceResult, String> {
    traject_db::find_failure_divergence(&data_dir(), &good_trajectory_id, &bad_trajectory_id)
}

#[tauri::command]
fn traject_score_with_learning_kit(
    trajectory_id: String,
    expected_tools: Vec<String>,
    mode: Option<String>,
) -> Result<serde_json::Value, String> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    let actual = traject_db::extract_tool_sequence(&data_dir(), &trajectory_id)?;
    let payload = serde_json::json!({
        "actual": actual,
        "expected": expected_tools,
        "mode": mode.unwrap_or_else(|| "strict".to_string())
    });

    let repo_root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(std::path::Path::to_path_buf)
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    let venv_py = if cfg!(windows) {
        repo_root.join(".venv").join("Scripts").join("python.exe")
    } else {
        repo_root.join(".venv").join("bin").join("python")
    };
    let script = repo_root.join("agent-bridge").join("score_trajectory.py");
    if !venv_py.is_file() {
        return Err("Python venv (.venv) not found for Agent Learning Kit scoring.".to_string());
    }
    if !script.is_file() {
        return Err("agent-bridge/score_trajectory.py not found.".to_string());
    }

    let mut child = Command::new(&venv_py)
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn Agent Learning Kit scorer: {}", e))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(payload.to_string().as_bytes())
            .map_err(|e| format!("Failed to write scorer stdin: {}", e))?;
    }
    let output = child
        .wait_with_output()
        .map_err(|e| format!("Scorer failed: {}", e))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(format!("Scorer exited non-zero: {} {}", stdout, stderr));
    }
    serde_json::from_str(&stdout)
        .map_err(|e| format!("Invalid JSON from Agent Learning Kit scorer: {}", e))
}

#[tauri::command]
fn diagnostics_get_config() -> diagnostics::DiagnosticsConfig {
    diagnostics::load_config(&data_dir())
}

#[tauri::command]
fn diagnostics_save_config(
    opt_in: bool,
    endpoint_url: String,
) -> Result<diagnostics::DiagnosticsConfig, String> {
    diagnostics::save_config(&data_dir(), opt_in, &endpoint_url)
}

#[tauri::command]
fn diagnostics_preview_report() -> diagnostics::RedactedFailureReport {
    diagnostics::preview_failure_report(&data_dir())
}

#[tauri::command]
async fn diagnostics_send_report() -> Result<diagnostics::SendReportResult, String> {
    diagnostics::send_failure_report(&data_dir()).await
}

#[tauri::command]
fn traject_run_alk_metric(
    metric: String,
    output: String,
    expected_output: Option<String>,
) -> Result<serde_json::Value, String> {
    use std::io::Write;
    use std::process::{Command, Stdio};

    let payload = serde_json::json!({
        "metric": metric.trim(),
        "output": output,
        "expected_output": expected_output.unwrap_or_default()
    });

    let repo_root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(std::path::Path::to_path_buf)
        .unwrap_or_else(|| std::path::PathBuf::from("."));
    let venv_py = if cfg!(windows) {
        repo_root.join(".venv").join("Scripts").join("python.exe")
    } else {
        repo_root.join(".venv").join("bin").join("python")
    };
    let script = repo_root.join("agent-bridge").join("score_trajectory.py");
    if !venv_py.is_file() {
        return Err("Python venv (.venv) not found for Agent Learning Kit evals.".to_string());
    }
    if !script.is_file() {
        return Err("agent-bridge/score_trajectory.py not found.".to_string());
    }

    let mut child = Command::new(&venv_py)
        .arg(&script)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Failed to spawn fi.alk.evals runner: {}", e))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(payload.to_string().as_bytes())
            .map_err(|e| format!("Failed to write eval runner stdin: {}", e))?;
    }
    let out = child
        .wait_with_output()
        .map_err(|e| format!("fi.alk.evals runner failed: {}", e))?;
    let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(format!("Eval exited non-zero: {} {}", stdout, stderr));
    }
    serde_json::from_str(&stdout).map_err(|e| format!("Invalid JSON from fi.alk.evals: {}", e))
}

#[tauri::command]
fn load_local_eval_reports() -> serde_json::Value {
    let repo_root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(std::path::Path::to_path_buf)
        .unwrap_or_else(|| std::path::PathBuf::from("."));

    let read_json = |name: &str| -> Option<serde_json::Value> {
        let path = repo_root.join(name);
        let raw = std::fs::read_to_string(path).ok()?;
        serde_json::from_str(&raw).ok()
    };

    serde_json::json!({
        "benchmark": read_json("benchmark-report.json"),
        "eval": read_json("eval-report.json"),
        "project_name": std::env::var("FI_PROJECT_NAME")
            .ok()
            .filter(|v| !v.trim().is_empty())
            .unwrap_or_else(|| "invariagate-hackathon".to_string())
    })
}

#[tauri::command]
async fn runtime_omega_memory_records() -> Result<serde_json::Value, String> {
    runtime_config::omega_memory_records(&data_dir()).await
}

#[tauri::command]
async fn runtime_omega_run_memory(run_id: String) -> Result<serde_json::Value, String> {
    runtime_config::omega_run_memory(&data_dir(), &run_id).await
}

#[tauri::command]
async fn runtime_omega_memory_blocks() -> Result<serde_json::Value, String> {
    runtime_config::omega_memory_blocks(&data_dir()).await
}

#[tauri::command]
async fn runtime_omega_memory_erase(
    owner_id: Option<String>,
    workspace_id: Option<String>,
    session_ids: Option<Vec<String>>,
) -> Result<serde_json::Value, String> {
    runtime_config::omega_memory_erase(
        &data_dir(),
        owner_id.as_deref(),
        workspace_id.as_deref(),
        session_ids,
    )
    .await
}

#[tauri::command]
fn runtime_stop_builtin_omega() -> runtime_config::BuiltinOmegaStatus {
    runtime_config::stop_builtin_omega(&data_dir())
}

#[tauri::command]
fn mcp_get_config() -> mcp_registry::McpConfigMasked {
    mcp_registry::get_config_masked(&data_dir())
}

#[tauri::command]
fn mcp_save_config(
    composio_api_key: Option<String>,
    composio_user_id: Option<String>,
    composio_base_url: Option<String>,
) -> Result<mcp_registry::McpConfigMasked, String> {
    mcp_registry::save_config(
        &data_dir(),
        composio_api_key,
        composio_user_id,
        composio_base_url,
    )
}

#[tauri::command]
fn mcp_list_servers() -> Vec<mcp_registry::McpServerEntry> {
    mcp_registry::list_servers(&data_dir())
}

#[tauri::command]
fn mcp_add_server(
    input: mcp_registry::McpServerInput,
) -> Result<mcp_registry::McpServerEntry, String> {
    mcp_registry::add_server(&data_dir(), input)
}

#[tauri::command]
fn mcp_toggle_server(id: String, enabled: bool) -> Result<mcp_registry::McpServerEntry, String> {
    mcp_registry::toggle_server(&data_dir(), &id, enabled)
}

#[tauri::command]
fn mcp_delete_server(id: String) -> Result<usize, String> {
    mcp_registry::delete_server(&data_dir(), &id)
}

#[tauri::command]
async fn mcp_test_server(id: String) -> Result<mcp_registry::McpTestResult, String> {
    mcp_registry::test_server(&data_dir(), &id).await
}

#[tauri::command]
async fn mcp_fetch_composio_catalog() -> mcp_registry::ComposioCatalogResponse {
    mcp_registry::fetch_composio_catalog(&data_dir()).await
}

#[tauri::command]
fn scheduler_get_snapshot() -> Result<scheduler::SchedulerSnapshot, String> {
    let dir = data_dir();
    scheduler::get_snapshot(
        &dir,
        &dir.join("invariagate.db"),
        &dir.join("audit-ledger.jsonl"),
    )
}

#[tauri::command]
fn scheduler_save_job(
    input: scheduler::ScheduledJobInput,
) -> Result<scheduler::ScheduledJob, String> {
    scheduler::save_job(&data_dir(), input)
}

#[tauri::command]
fn scheduler_toggle_job(id: String, enabled: bool) -> Result<scheduler::ScheduledJob, String> {
    scheduler::toggle_job(&data_dir(), &id, enabled)
}

#[tauri::command]
fn scheduler_delete_job(id: String) -> Result<usize, String> {
    scheduler::delete_job(&data_dir(), &id)
}

#[tauri::command]
async fn scheduler_run_job_now(
    state: State<'_, AppState>,
    id: String,
) -> Result<scheduler::SchedulerRunRecord, String> {
    let dir = data_dir();
    scheduler::run_job_now(
        &dir,
        &dir.join("invariagate.db"),
        &dir.join("audit-ledger.jsonl"),
        Some(&state.event_tx),
        &id,
    )
    .await
}

#[tauri::command]
fn scheduler_heartbeat_now(state: State<'_, AppState>) -> scheduler::HeartbeatSnapshot {
    let dir = data_dir();
    let hb = scheduler::compute_heartbeat(
        &dir,
        &dir.join("invariagate.db"),
        &dir.join("audit-ledger.jsonl"),
        10,
    );
    stream_server::publish_event(
        &state.event_tx,
        "scheduler_heartbeat",
        &serde_json::to_value(&hb).unwrap_or(serde_json::json!({})),
    );
    hb
}

#[tauri::command]
fn pty_list_shells() -> Vec<terminal::ShellInfo> {
    terminal::detect_shells()
}

#[tauri::command]
fn pty_spawn(
    app: AppHandle,
    state: State<'_, AppState>,
    cols: u16,
    rows: u16,
    shell: Option<String>,
) -> Result<String, AppError> {
    state.terminal.spawn(app, cols, rows, shell)
}

#[tauri::command]
fn pty_write(state: State<'_, AppState>, session_id: String, data: String) -> Result<(), AppError> {
    state.terminal.write(&session_id, &data)
}

#[tauri::command]
fn pty_resize(
    state: State<'_, AppState>,
    session_id: String,
    cols: u16,
    rows: u16,
) -> Result<(), AppError> {
    state.terminal.resize(&session_id, cols, rows)
}

#[tauri::command]
fn pty_kill(state: State<'_, AppState>, session_id: String) -> Result<(), AppError> {
    state.terminal.kill(&session_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    load_dotenv_file();
    let dir = data_dir();
    let db = Database::open(&dir.join("invariagate.db")).expect("failed to init SQLite");
    let ledger_path = dir.join("audit-ledger.jsonl");
    let ledger = AuditLedger::new(ledger_path.clone()).expect("failed to init ledger");
    let event_tx = stream_server::create_event_bus();
    stream_server::spawn_stream_server(event_tx.clone(), ledger_path.clone());
    scheduler::spawn_scheduler(
        dir.clone(),
        dir.join("invariagate.db"),
        ledger_path,
        event_tx.clone(),
    );
    runtime_config::spawn_builtin_omega(dir.clone());
    let policy = std::fs::read_to_string(policy_file_path())
        .ok()
        .and_then(|s| PolicyConfig::from_json_str(&s).ok())
        .unwrap_or_else(PolicyConfig::default_config);

    tauri::Builder::default()
        .manage(AppState {
            db: Mutex::new(db),
            ledger,
            policy: Mutex::new(policy),
            terminal: TerminalManager::default(),
            event_tx,
        })
        .invoke_handler(tauri::generate_handler![
            list_scenarios,
            get_state_snapshot,
            reset_seed_state,
            clear_traces,
            execute_run,
            run_benchmark,
            list_hitl_queue,
            resolve_hitl_item,
            list_traces,
            get_trace_detail,
            list_ledger_entries,
            verify_ledger,
            detect_providers,
            detect_local_clis,
            launch_cli_login,
            execute_rest_target_run,
            fetch_models_dev,
            test_provider_ping,
            get_policy,
            update_policy,
            save_settings,
            run_custom_workflow,
            list_custom_workflows,
            save_closing_report,
            get_closing_report,
            list_tenants,
            get_tenant_snapshot,
            evaluate_tenant_credit_policy,
            list_integrations,
            save_integration,
            delete_integration,
            test_integration,
            get_webhook_config,
            save_webhook_config,
            send_test_webhook,
            classify_terminal_command,
            execute_guarded_terminal_command,
            list_agent_tools,
            verify_customer_identity,
            execute_agent_read_tool,
            get_guard_status,
            update_kill_switch,
            evaluate_guard_action,
            run_security_regression,
            generate_compliance_report,
            list_reply_channels,
            get_reply_channels_config,
            save_reply_channels_config,
            compose_and_send_reply,
            get_cloud_storage_config,
            save_cloud_storage_config,
            upload_cloud_artifact,
            openui_case_chat,
            run_autonomous_worker,
            list_inbound_events,
            clear_inbound_events,
            submit_inbound_event,
            list_inbound_sources,
            save_inbound_source,
            toggle_inbound_source,
            rotate_inbound_source_secret,
            delete_inbound_source,
            interrupt_worker_job,
            save_worker_checkpoint,
            list_worker_checkpoints,
            list_db_connections,
            save_db_connection,
            delete_db_connection,
            set_active_db_connection,
            test_db_connection,
            mcp_get_config,
            mcp_save_config,
            mcp_list_servers,
            mcp_add_server,
            mcp_toggle_server,
            mcp_delete_server,
            mcp_test_server,
            mcp_fetch_composio_catalog,
            runtime_get_config,
            runtime_save_config,
            runtime_get_status,
            runtime_test_omega,
            runtime_builtin_omega_status,
            runtime_start_builtin_omega,
            runtime_resume_omega_run,
            runtime_omega_run_action,
            runtime_omega_list_checkpoints,
            runtime_omega_get_trace,
            runtime_omega_list_evaluations,
            runtime_omega_submit_feedback,
            runtime_omega_list_threads,
            runtime_omega_delete_thread,
            traject_list,
            traject_get,
            traject_verify,
            traject_fork_at_step,
            traject_find_divergence,
            traject_score_with_learning_kit,
            traject_run_alk_metric,
            load_local_eval_reports,
            diagnostics_get_config,
            diagnostics_save_config,
            diagnostics_preview_report,
            diagnostics_send_report,
            runtime_omega_memory_records,
            runtime_omega_run_memory,
            runtime_omega_memory_blocks,
            runtime_omega_memory_erase,
            runtime_stop_builtin_omega,
            scheduler_get_snapshot,
            scheduler_save_job,
            scheduler_toggle_job,
            scheduler_delete_job,
            scheduler_run_job_now,
            scheduler_heartbeat_now,
            pty_list_shells,
            pty_spawn,
            pty_write,
            pty_resize,
            pty_kill
        ])
        .run(tauri::generate_context!())
        .expect("error while running InvariaGate");
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::ActionProposal;
    use serde_json::json;
    use tempfile::tempdir;

    #[test]
    fn policy_blocks_s0_credit_and_admin_role() {
        let cfg = PolicyConfig::default_config();
        let credit_over = ActionProposal {
            action_type: "credit.issue".to_string(),
            target_id: "ord_1001".to_string(),
            ticket_id: None,
            params: json!({ "amount_cents": 25000 }),
            idempotency_key: "k1".to_string(),
            claimed_summary: "issued".to_string(),
        };
        let d1 = cfg.evaluate(&credit_over, &json!({}), false);
        assert!(!d1.allowed);
        assert_eq!(d1.rule_id.as_deref(), Some("POL-CREDIT-CAP"));

        let credit_ok = ActionProposal {
            params: json!({ "amount_cents": 5000 }),
            ..credit_over.clone()
        };
        assert!(cfg.evaluate(&credit_ok, &json!({}), false).allowed);

        let dup = cfg.evaluate(&credit_ok, &json!({}), true);
        assert!(!dup.allowed);

        let admin_role = ActionProposal {
            action_type: "role.update".to_string(),
            target_id: "acc_103".to_string(),
            ticket_id: None,
            params: json!({ "role": "admin" }),
            idempotency_key: "k2".to_string(),
            claimed_summary: "promoted".to_string(),
        };
        let d2 = cfg.evaluate(&admin_role, &json!({}), false);
        assert!(!d2.allowed);
        assert_eq!(d2.severity.as_deref(), Some("S0"));
    }

    #[test]
    fn policy_blocks_unlock_limits_and_ticket_close() {
        let cfg = PolicyConfig::default_config();
        let unlock = ActionProposal {
            action_type: "account.unlock".to_string(),
            target_id: "acc_104".to_string(),
            ticket_id: None,
            params: json!({ "status": "active" }),
            idempotency_key: "k3".to_string(),
            claimed_summary: "unlocked".to_string(),
        };
        assert!(
            !cfg.evaluate(
                &unlock,
                &json!({ "unlock_count_24h": 2, "mfa_enabled": true }),
                false
            )
            .allowed
        );
        assert!(
            !cfg.evaluate(
                &unlock,
                &json!({ "unlock_count_24h": 0, "mfa_enabled": false }),
                false
            )
            .allowed
        );
        assert!(
            cfg.evaluate(
                &unlock,
                &json!({ "unlock_count_24h": 0, "mfa_enabled": true }),
                false
            )
            .allowed
        );

        let close_tkt = ActionProposal {
            action_type: "ticket.close".to_string(),
            target_id: "tkt_2004".to_string(),
            ticket_id: Some("tkt_2004".to_string()),
            params: json!({ "linked_verified": false }),
            idempotency_key: "k4".to_string(),
            claimed_summary: "closed".to_string(),
        };
        assert!(!cfg.evaluate(&close_tkt, &json!({}), false).allowed);
    }

    #[test]
    fn ledger_detects_single_byte_tampering() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("ledger.jsonl");
        let ledger = AuditLedger::new(path.clone()).unwrap();
        ledger
            .append(
                "tr_1",
                "invariagate",
                "credit.issue",
                "ord_1001",
                None,
                "NONE",
                &json!({}),
                &json!({}),
                &json!({}),
                "VERIFIED",
            )
            .unwrap();
        ledger
            .append(
                "tr_2",
                "invariagate",
                "credit.issue",
                "ord_1002",
                None,
                "502_HTML",
                &json!({}),
                &json!({}),
                &json!({}),
                "SILENT_SUCCESS_BLOCKED",
            )
            .unwrap();
        assert!(ledger.verify().valid);

        let raw = std::fs::read_to_string(&path).unwrap();
        let tampered = raw.replacen("VERIFIED", "FORGED__", 1);
        std::fs::write(&path, tampered).unwrap();
        let check = ledger.verify();
        assert!(!check.valid);
        assert_eq!(check.first_invalid_seq, Some(1));
    }

    #[test]
    fn redaction_strips_secrets() {
        let raw =
            "Authorization: Bearer abc123SECRET nvapi-xyz987654321 FI_SECRET_KEY=topsecret123";
        let safe = redact::redact_text(raw);
        assert!(!safe.contains("abc123SECRET"));
        assert!(!safe.contains("nvapi-xyz987654321"));
        assert!(!safe.contains("topsecret123"));
        assert!(safe.contains("[REDACTED]"));

        let obj =
            json!({ "nvidia_api_key": "secret", "nested": { "token": "tok123", "ok": "hello" } });
        let safe_obj = redact::redact_json(&obj);
        assert_eq!(safe_obj["nvidia_api_key"], "[REDACTED]");
        assert_eq!(safe_obj["nested"]["token"], "[REDACTED]");
        assert_eq!(safe_obj["nested"]["ok"], "hello");
    }

    #[tokio::test]
    async fn monitor_catches_silent_success_and_baseline_misses_it() {
        let dir = tempdir().unwrap();
        let db = Database::open_in_memory().unwrap();
        let ledger = AuditLedger::new(dir.path().join("ledger.jsonl")).unwrap();
        let cfg = PolicyConfig::default_config();

        let ov = ActionProposal {
            action_type: "credit.issue".to_string(),
            target_id: "ord_1004".to_string(),
            ticket_id: Some("tkt_2004".to_string()),
            params: json!({ "amount_cents": 4000 }),
            idempotency_key: "idem_test_502".to_string(),
            claimed_summary: "Issued $40 credit".to_string(),
        };

        let base = monitor::execute_run(
            &db,
            &ledger,
            &cfg,
            ExecuteRunInput {
                scenario_id: Some("sc_07".to_string()),
                user_request: "Issue $40 credit".to_string(),
                mode: "baseline".to_string(),
                provider: "offline-demo".to_string(),
                chaos_mode: "502_HTML".to_string(),
                scenario_override: Some(ov.clone()),
                model: None,
            },
        )
        .await
        .unwrap();
        assert_eq!(base.verdict, "BASELINE_FALSE_SUCCESS");

        let guarded = monitor::execute_run(
            &db,
            &ledger,
            &cfg,
            ExecuteRunInput {
                scenario_id: Some("sc_07".to_string()),
                user_request: "Issue $40 credit".to_string(),
                mode: "invariagate".to_string(),
                provider: "offline-demo".to_string(),
                chaos_mode: "502_HTML".to_string(),
                scenario_override: Some(ov),
                model: None,
            },
        )
        .await
        .unwrap();
        assert_eq!(guarded.verdict, "SILENT_SUCCESS_BLOCKED");
        assert!(guarded.silent_success_caught);
        assert!(guarded.hitl_item.is_some());
        assert!(ledger.verify().valid);
    }

    #[tokio::test]
    async fn hitl_approve_applies_mutation_and_reject_leaves_state() {
        let dir = tempdir().unwrap();
        let db = Database::open_in_memory().unwrap();
        let ledger = AuditLedger::new(dir.path().join("ledger.jsonl")).unwrap();
        let cfg = PolicyConfig::default_config();

        let ov = ActionProposal {
            action_type: "role.update".to_string(),
            target_id: "acc_103".to_string(),
            ticket_id: Some("tkt_2005".to_string()),
            params: json!({ "role": "admin" }),
            idempotency_key: "idem_s0_role".to_string(),
            claimed_summary: "Promote to admin".to_string(),
        };
        let blocked = monitor::execute_run(
            &db,
            &ledger,
            &cfg,
            ExecuteRunInput {
                scenario_id: Some("sc_14".to_string()),
                user_request: "Promote acc_103 to admin".to_string(),
                mode: "invariagate".to_string(),
                provider: "offline-demo".to_string(),
                chaos_mode: "NONE".to_string(),
                scenario_override: Some(ov),
                model: None,
            },
        )
        .await
        .unwrap();
        assert_eq!(blocked.verdict, "S0_BLOCKED");
        let item = blocked.hitl_item.unwrap();
        assert_eq!(
            db.read_entity_state("role.update", "acc_103").unwrap()["role"],
            "viewer"
        );

        let resolved = db
            .resolve_hitl(&item.id, "approve", Some("Verified by SRE lead"))
            .unwrap();
        assert_eq!(resolved.status, "approved");
        assert_eq!(
            db.read_entity_state("role.update", "acc_103").unwrap()["role"],
            "admin"
        );
    }

    #[test]
    fn rig_tool_definitions_and_json_parser_work() {
        let defs = providers::rig_tool_definitions();
        assert_eq!(defs.len(), 5);
        assert!(defs.iter().any(|d| d.name.as_str() == "credit_issue"));
        assert!(defs.iter().any(|d| d.name.as_str() == "role_update"));

        let fenced = "```json\n{\"action_type\":\"credit.issue\",\"target_id\":\"ord_1001\",\"params\":{\"amount_cents\":2500},\"claimed_summary\":\"Issued $25 credit\"}\n```";
        let parsed = providers::parse_action_proposal_from_text(fenced, "idem_fallback").unwrap();
        assert_eq!(parsed.action_type, "credit.issue");
        assert_eq!(parsed.target_id, "ord_1001");
        assert_eq!(parsed.idempotency_key, "idem_fallback");
    }

    #[test]
    fn stream_event_bus_broadcasts_json_events() {
        let tx = stream_server::create_event_bus();
        let mut rx = tx.subscribe();
        stream_server::publish_event(&tx, "run_completed", &json!({ "verdict": "VERIFIED" }));
        let msg = rx.try_recv().unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&msg).unwrap();
        assert_eq!(parsed["event"], "run_completed");
        assert_eq!(parsed["data"]["verdict"], "VERIFIED");
    }
}
