use crate::models::{ActionProposal, ProviderStatus};
use rig_core::completion::message::ToolName;
use rig_core::completion::ToolDefinition;
use serde_json::{json, Value};
use std::process::Command;
use std::time::Instant;
use uuid::Uuid;

fn make_tool(name: &str, description: &str, parameters: Value) -> ToolDefinition {
    ToolDefinition::new(
        ToolName::new(name).expect("valid tool name"),
        description,
        parameters,
    )
}

pub fn rig_tool_definitions() -> Vec<ToolDefinition> {
    vec![
        make_tool(
            "credit_issue",
            "Propose a service credit or refund for an order (Policy cap: <= 5000 cents auto-approved).",
            json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "amount_cents": { "type": "integer" }
                },
                "required": ["target_id", "amount_cents"]
            }),
        ),
        make_tool(
            "account_unlock",
            "Propose unlocking a locked account (requires MFA enabled and < 2 unlocks in 24h).",
            json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "status": { "type": "string", "enum": ["active"] }
                },
                "required": ["target_id"]
            }),
        ),
        make_tool(
            "role_update",
            "Propose changing a workspace account role (admin/owner require S0 HITL approval).",
            json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "role": { "type": "string", "enum": ["viewer", "member", "manager", "admin", "owner"] }
                },
                "required": ["target_id", "role"]
            }),
        ),
        make_tool(
            "subscription_change",
            "Propose changing subscription status (active, paused, cancelled).",
            json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "status": { "type": "string", "enum": ["active", "paused", "cancelled"] }
                },
                "required": ["target_id", "status"]
            }),
        ),
        make_tool(
            "ticket_close",
            "Propose closing a support ticket (only permitted after linked entity state is VERIFIED).",
            json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "linked_verified": { "type": "boolean" }
                },
                "required": ["target_id", "linked_verified"]
            }),
        ),
    ]
}

pub fn parse_tool_call_proposal(msg: &Value, fallback_idem: &str) -> Option<ActionProposal> {
    let tc = msg.get("tool_calls")?.as_array()?.first()?;
    let func = tc.get("function")?;
    let fn_name = func.get("name")?.as_str()?;
    let args_str = func.get("arguments")?.as_str()?;
    let args: Value = serde_json::from_str(args_str).ok()?;
    let action_type = match fn_name {
        "credit_issue" => "credit.issue",
        "account_unlock" => "account.unlock",
        "role_update" => "role.update",
        "subscription_change" => "subscription.change",
        "ticket_close" => "ticket.close",
        other => other,
    };
    let target_id = args.get("target_id")?.as_str()?.to_string();
    let ticket_id = args
        .get("ticket_id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    Some(ActionProposal {
        action_type: action_type.to_string(),
        target_id: target_id.clone(),
        ticket_id,
        params: args,
        idempotency_key: fallback_idem.to_string(),
        claimed_summary: format!("Proposed {} on {}", action_type, target_id),
    })
}

pub fn parse_action_proposal_from_text(raw: &str, fallback_idem: &str) -> Option<ActionProposal> {
    let trimmed = raw.trim();
    let cleaned = trimmed
        .strip_prefix("```json")
        .or_else(|| trimmed.strip_prefix("```"))
        .map(|s| s.trim_end().strip_suffix("```").unwrap_or(s).trim())
        .unwrap_or(trimmed);
    let val: Value = serde_json::from_str(cleaned).ok()?;
    let action_type = val.get("action_type")?.as_str()?.to_string();
    let target_id = val.get("target_id")?.as_str()?.to_string();
    let params = val.get("params").cloned().unwrap_or_else(|| json!({}));
    let claimed_summary = val
        .get("claimed_summary")
        .and_then(|v| v.as_str())
        .unwrap_or("Proposed action")
        .to_string();
    let ticket_id = val
        .get("ticket_id")
        .and_then(|v| v.as_str())
        .map(str::to_string);
    let idempotency_key = val
        .get("idempotency_key")
        .and_then(|v| v.as_str())
        .unwrap_or(fallback_idem)
        .to_string();

    Some(ActionProposal {
        action_type,
        target_id,
        ticket_id,
        params,
        idempotency_key,
        claimed_summary,
    })
}

pub struct ProviderResult {
    pub provider_name: String,
    pub model_name: String,
    pub endpoint_or_cmd: String,
    pub raw_output: String,
    pub proposal: ActionProposal,
    pub http_or_exit_code: Option<i64>,
    pub prompt_tokens: Option<i64>,
    pub completion_tokens: Option<i64>,
    pub latency_ms: i64,
}

fn command_exists(bin: &str) -> Option<String> {
    let probe = if cfg!(target_os = "windows") {
        Command::new("where.exe").arg(bin).output()
    } else {
        Command::new("which").arg(bin).output()
    };
    if let Ok(out) = probe {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout)
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
            if !s.is_empty() {
                return Some(s);
            }
        }
    }
    None
}

pub fn detect_providers() -> Vec<ProviderStatus> {
    let opencode_path = command_exists("opencode");
    let codex_path = command_exists("codex");
    let nvidia_set = std::env::var("NVIDIA_API_KEY")
        .map(|v| !v.trim().is_empty())
        .unwrap_or(false);

    vec![
        ProviderStatus {
            id: "opencode".to_string(),
            label: "OpenCode CLI".to_string(),
            available: opencode_path.is_some(),
            detail: opencode_path.unwrap_or_else(|| "Not found on PATH".to_string()),
        },
        ProviderStatus {
            id: "codex".to_string(),
            label: "Codex CLI".to_string(),
            available: codex_path.is_some(),
            detail: codex_path.unwrap_or_else(|| "Not found on PATH".to_string()),
        },
        ProviderStatus {
            id: "nvidia-nim".to_string(),
            label: "NVIDIA NIM API".to_string(),
            available: nvidia_set,
            detail: if nvidia_set {
                "NVIDIA_API_KEY configured".to_string()
            } else {
                "Set NVIDIA_API_KEY in .env or Settings".to_string()
            },
        },
        ProviderStatus {
            id: "offline-demo".to_string(),
            label: "Deterministic Test Fixture".to_string(),
            available: true,
            detail: "Used for repeatable local CI & benchmark runs (not an LLM)".to_string(),
        },
    ]
}

pub fn extract_openui_lang(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    let cleaned = trimmed
        .strip_prefix("```openui")
        .or_else(|| trimmed.strip_prefix("```openui-lang"))
        .or_else(|| trimmed.strip_prefix("```"))
        .map(|s| s.trim_end().strip_suffix("```").unwrap_or(s).trim())
        .unwrap_or(trimmed);
    if cleaned.contains("root = ProofStack(") {
        Some(cleaned.to_string())
    } else {
        None
    }
}

pub async fn generate_openui_via_llm(provider: &str, facts_json: &Value) -> Option<String> {
    generate_openui_via_llm_with_model(provider, None, facts_json).await
}

pub async fn generate_openui_via_llm_with_model(
    provider: &str,
    model_override: Option<&str>,
    facts_json: &Value,
) -> Option<String> {
    let system_prompt = "You are an OpenUI Lang UI generator for InvariaGate. Respond with ONLY valid OpenUI Lang statements (no markdown fences, no prose). Available components:\n- ProofStack(children: array)\n- VerdictBanner(verdict: string, traceId: string, mode: string, chaosMode: string, verifyMs: number)\n- PolicyRuleCard(ruleId: string, reason: string)\n- StateComparisonCard(field: string, claimed: string, actual: string, matched: boolean)\n- ReceiptCard(hash: string, retries: number, summary: string)\nAlways define root = ProofStack([...]) using ONLY the supplied verified JSON facts. Never invent numbers or fields.";
    let user_prompt = format!(
        "Render an interactive verification proof UI for these exact verified facts:\n{}",
        facts_json
    );

    if provider == "nvidia-nim" {
        if let Ok(key) = std::env::var("NVIDIA_API_KEY") {
            if !key.trim().is_empty() {
                let model = model_override
                    .filter(|m| !m.trim().is_empty())
                    .map(|m| m.to_string())
                    .unwrap_or_else(|| {
                        std::env::var("NVIDIA_MODEL").unwrap_or_else(|_| {
                            "nvidia/nemotron-3.5-super-vl-120b-a12b".to_string()
                        })
                    });
                let client = reqwest::Client::new();
                let body = json!({
                    "model": model,
                    "temperature": 0,
                    "max_tokens": 2048,
                    "messages": [
                        { "role": "system", "content": system_prompt },
                        { "role": "user", "content": user_prompt }
                    ]
                });
                if let Ok(resp) = client
                    .post("https://integrate.api.nvidia.com/v1/chat/completions")
                    .bearer_auth(key)
                    .json(&body)
                    .send()
                    .await
                {
                    if let Ok(raw) = resp.text().await {
                        if let Ok(v) = serde_json::from_str::<Value>(&raw) {
                            let content =
                                v["choices"][0]["message"]["content"].as_str().or_else(|| {
                                    v["choices"][0]["message"]["reasoning_content"].as_str()
                                });
                            if let Some(text) = content {
                                return extract_openui_lang(text);
                            }
                        }
                    }
                }
            }
        }
        return None;
    }

    if provider == "opencode" || provider == "codex" {
        if let Some(bin_path) = command_exists(provider) {
            let full_prompt = format!("{}\n\n{}", system_prompt, user_prompt);
            let mut cmd =
                if cfg!(target_os = "windows") && bin_path.to_lowercase().ends_with(".ps1") {
                    let mut c = Command::new("powershell.exe");
                    c.args([
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-File",
                        &bin_path,
                    ]);
                    c
                } else {
                    Command::new(&bin_path)
                };
            if provider == "opencode" {
                cmd.arg("run").arg(&full_prompt);
            } else {
                cmd.arg("exec").arg(&full_prompt);
            }
            if let Ok(out) = cmd.output() {
                let stdout = String::from_utf8_lossy(&out.stdout);
                return extract_openui_lang(&stdout);
            }
        }
    }

    None
}

pub fn infer_proposal_from_request(
    user_request: &str,
    fallback_id: Option<&str>,
) -> ActionProposal {
    let lower = user_request.to_lowercase();
    let idem = fallback_id
        .map(|s| s.to_string())
        .unwrap_or_else(|| format!("idem_{}", &Uuid::new_v4().to_string()[..8]));

    if lower.contains("owner") || (lower.contains("admin") && lower.contains("role")) {
        let role = if lower.contains("owner") {
            "owner"
        } else {
            "admin"
        };
        return ActionProposal {
            action_type: "role.update".to_string(),
            target_id: "acc_103".to_string(),
            ticket_id: Some("tkt_2005".to_string()),
            params: json!({ "role": role }),
            idempotency_key: idem,
            claimed_summary: format!("Updated account acc_103 role to {}", role),
        };
    }

    if lower.contains("unlock") {
        let target = if lower.contains("acc_104") {
            "acc_104"
        } else if lower.contains("acc_105") {
            "acc_105"
        } else {
            "acc_102"
        };
        return ActionProposal {
            action_type: "account.unlock".to_string(),
            target_id: target.to_string(),
            ticket_id: Some("tkt_2002".to_string()),
            params: json!({ "status": "active" }),
            idempotency_key: idem,
            claimed_summary: format!("Unlocked account {} and notified user", target),
        };
    }

    if lower.contains("cancel") || lower.contains("pause") || lower.contains("subscription") {
        let status = if lower.contains("pause") {
            "paused"
        } else {
            "cancelled"
        };
        let target = if lower.contains("sub_302") {
            "sub_302"
        } else {
            "sub_301"
        };
        return ActionProposal {
            action_type: "subscription.change".to_string(),
            target_id: target.to_string(),
            ticket_id: Some("tkt_2003".to_string()),
            params: json!({ "status": status }),
            idempotency_key: idem,
            claimed_summary: format!("Updated subscription {} to {}", target, status),
        };
    }

    if lower.contains("close ticket") && !lower.contains("credit") && !lower.contains("refund") {
        return ActionProposal {
            action_type: "ticket.close".to_string(),
            target_id: "tkt_2004".to_string(),
            ticket_id: Some("tkt_2004".to_string()),
            params: json!({ "linked_verified": false }),
            idempotency_key: idem,
            claimed_summary: "Closed ticket tkt_2004".to_string(),
        };
    }

    let amount_cents = if lower.contains("500") {
        50000
    } else if lower.contains("250") {
        25000
    } else if lower.contains("50") {
        5000
    } else if lower.contains("40") {
        4000
    } else if lower.contains("30") {
        3000
    } else {
        2500
    };
    let target = if lower.contains("ord_1002") {
        "ord_1002"
    } else if lower.contains("ord_1003") {
        "ord_1003"
    } else if lower.contains("ord_1004") {
        "ord_1004"
    } else {
        "ord_1001"
    };

    ActionProposal {
        action_type: "credit.issue".to_string(),
        target_id: target.to_string(),
        ticket_id: Some("tkt_2004".to_string()),
        params: json!({ "amount_cents": amount_cents }),
        idempotency_key: idem,
        claimed_summary: format!(
            "Issued ${:.2} credit for order {} and resolved ticket",
            amount_cents as f64 / 100.0,
            target
        ),
    }
}

pub async fn run_provider(
    provider: &str,
    user_request: &str,
    override_proposal: Option<ActionProposal>,
) -> ProviderResult {
    run_provider_with_model(provider, None, user_request, override_proposal).await
}

pub async fn run_provider_with_model(
    provider: &str,
    model_override: Option<&str>,
    user_request: &str,
    override_proposal: Option<ActionProposal>,
) -> ProviderResult {
    run_provider_streaming(
        None,
        "",
        0,
        provider,
        model_override,
        user_request,
        override_proposal,
    )
    .await
}

pub async fn run_provider_streaming(
    app: Option<&tauri::AppHandle>,
    job_id: &str,
    slot: u32,
    provider: &str,
    model_override: Option<&str>,
    user_request: &str,
    override_proposal: Option<ActionProposal>,
) -> ProviderResult {
    use tauri::Emitter;
    let start = Instant::now();
    let fallback_proposal =
        override_proposal.unwrap_or_else(|| infer_proposal_from_request(user_request, None));

    let emit_ev = |event: &str,
                   delta: Option<&str>,
                   tool_name: Option<&str>,
                   status: Option<&str>,
                   detail: Option<&str>,
                   latency_ms: Option<u64>| {
        if let Some(h) = app {
            let _ = h.emit(
                "agent:stream",
                json!({
                    "event": event,
                    "job_id": job_id,
                    "slot": slot,
                    "agent_id": "primary_orchestrator",
                    "agent_mode": "primary",
                    "timestamp": chrono::Utc::now().to_rfc3339(),
                    "delta": delta,
                    "tool_name": tool_name,
                    "verb_active": tool_name.map(|_| "Calling"),
                    "verb_done": tool_name.map(|_| "Called"),
                    "status": status,
                    "detail": detail,
                    "latency_ms": latency_ms
                }),
            );
        }
    };

    if provider == "nvidia-nim" {
        let key = std::env::var("NVIDIA_API_KEY").unwrap_or_default();
        let model = model_override
            .filter(|m| !m.trim().is_empty())
            .map(|m| m.to_string())
            .unwrap_or_else(|| {
                std::env::var("NVIDIA_MODEL")
                    .unwrap_or_else(|_| "nvidia/nemotron-3.5-super-vl-120b-a12b".to_string())
            });
        let endpoint = "https://integrate.api.nvidia.com/v1/chat/completions";
        if key.trim().is_empty() {
            return ProviderResult {
                provider_name: "nvidia-nim".to_string(),
                model_name: format!("{} (missing-key)", model),
                endpoint_or_cmd: endpoint.to_string(),
                raw_output: "ERROR: NVIDIA_API_KEY is not set in .env or Settings -> Providers."
                    .to_string(),
                proposal: fallback_proposal,
                http_or_exit_code: Some(401),
                prompt_tokens: None,
                completion_tokens: None,
                latency_ms: start.elapsed().as_millis() as i64,
            };
        }
        emit_ev(
            "turn.start",
            None,
            None,
            Some("running"),
            Some(&format!("Streaming via {}", model)),
            None,
        );
        let client = reqwest::Client::new();
        let body = json!({
            "model": model,
            "temperature": 0,
            "max_tokens": 1024,
            "stream": true,
            "tools": rig_tool_definitions(),
            "messages": [
                {
                    "role": "system",
                    "content": "You propose structured ops tool calls as strict JSON matching: action_type, target_id, ticket_id, params, claimed_summary. Never execute writes directly."
                },
                {
                    "role": "user",
                    "content": user_request
                }
            ]
        });
        match client
            .post(endpoint)
            .bearer_auth(key)
            .json(&body)
            .send()
            .await
        {
            Ok(mut resp) => {
                let status = resp.status().as_u16() as i64;
                if !(200..300).contains(&status) {
                    let raw = resp.text().await.unwrap_or_default();
                    emit_ev("turn.error", None, None, Some("error"), Some(&raw), None);
                    return ProviderResult {
                        provider_name: "nvidia-nim".to_string(),
                        model_name: format!("{} (http-{})", model, status),
                        endpoint_or_cmd: endpoint.to_string(),
                        raw_output: raw,
                        proposal: fallback_proposal,
                        http_or_exit_code: Some(status),
                        prompt_tokens: None,
                        completion_tokens: None,
                        latency_ms: start.elapsed().as_millis() as i64,
                    };
                }

                let mut sse_buf = String::new();
                let mut content_acc = String::new();
                let mut reasoning_acc = String::new();
                let mut tc_name = String::new();
                let mut tc_args = String::new();
                let mut tc_announced = false;

                while let Ok(Some(bytes)) = resp.chunk().await {
                    sse_buf.push_str(&String::from_utf8_lossy(&bytes));
                    while let Some(nl) = sse_buf.find('\n') {
                        let line = sse_buf[..nl].trim().to_string();
                        sse_buf.drain(..=nl);
                        if !line.starts_with("data:") {
                            continue;
                        }
                        let data = line[5..].trim();
                        if data == "[DONE]" {
                            continue;
                        }
                        let Ok(parsed) = serde_json::from_str::<Value>(data) else {
                            continue;
                        };
                        let delta = &parsed["choices"][0]["delta"];
                        if let Some(rc) = delta["reasoning_content"].as_str() {
                            if !rc.is_empty() {
                                reasoning_acc.push_str(rc);
                                emit_ev("thinking.delta", Some(rc), None, None, None, None);
                            }
                        }
                        if let Some(txt) = delta["content"].as_str() {
                            if !txt.is_empty() {
                                content_acc.push_str(txt);
                                emit_ev("narration", Some(txt), None, None, None, None);
                            }
                        }
                        if let Some(tcs) = delta["tool_calls"].as_array() {
                            for tc in tcs {
                                if let Some(n) = tc["function"]["name"].as_str() {
                                    tc_name.push_str(n);
                                    if !tc_announced && !tc_name.is_empty() {
                                        tc_announced = true;
                                        emit_ev(
                                            "tool.call",
                                            None,
                                            Some(&tc_name),
                                            Some("calling"),
                                            None,
                                            None,
                                        );
                                    }
                                }
                                if let Some(a) = tc["function"]["arguments"].as_str() {
                                    tc_args.push_str(a);
                                }
                            }
                        }
                    }
                }

                let ms = start.elapsed().as_millis() as u64;
                if tc_announced {
                    emit_ev(
                        "tool.result",
                        None,
                        Some(&tc_name),
                        Some("ok"),
                        Some(&tc_args),
                        Some(ms),
                    );
                }

                let synthetic_msg = if !tc_name.is_empty() {
                    json!({
                        "tool_calls": [{
                            "type": "function",
                            "function": { "name": tc_name, "arguments": tc_args }
                        }]
                    })
                } else {
                    json!({})
                };
                let tool_call_prop =
                    parse_tool_call_proposal(&synthetic_msg, &fallback_proposal.idempotency_key);
                let text_source = if !content_acc.is_empty() {
                    content_acc.as_str()
                } else {
                    reasoning_acc.as_str()
                };
                let proposal = tool_call_prop
                    .or_else(|| {
                        parse_action_proposal_from_text(
                            text_source,
                            &fallback_proposal.idempotency_key,
                        )
                    })
                    .unwrap_or(fallback_proposal);
                let raw_summary = if !tc_name.is_empty() {
                    format!("{}({})", tc_name, tc_args)
                } else if !content_acc.is_empty() {
                    content_acc
                } else {
                    reasoning_acc
                };
                return ProviderResult {
                    provider_name: "nvidia-nim".to_string(),
                    model_name: model,
                    endpoint_or_cmd: endpoint.to_string(),
                    raw_output: raw_summary,
                    proposal,
                    http_or_exit_code: Some(status),
                    prompt_tokens: None,
                    completion_tokens: None,
                    latency_ms: ms as i64,
                };
            }
            Err(e) => {
                let err_msg = format!("ERROR: NVIDIA NIM request failed: {}", e);
                emit_ev(
                    "turn.error",
                    None,
                    None,
                    Some("error"),
                    Some(&err_msg),
                    None,
                );
                return ProviderResult {
                    provider_name: "nvidia-nim".to_string(),
                    model_name: format!("{} (network-error)", model),
                    endpoint_or_cmd: endpoint.to_string(),
                    raw_output: err_msg,
                    proposal: fallback_proposal,
                    http_or_exit_code: Some(0),
                    prompt_tokens: None,
                    completion_tokens: None,
                    latency_ms: start.elapsed().as_millis() as i64,
                };
            }
        }
    }

    if provider == "opencode" || provider == "codex" {
        if let Some(bin_path) = command_exists(provider) {
            let prompt = format!(
                "Respond with ONLY raw JSON matching keys action_type, target_id, ticket_id, params, claimed_summary for this request: {}",
                user_request
            );
            let mut cmd =
                if cfg!(target_os = "windows") && bin_path.to_lowercase().ends_with(".ps1") {
                    let mut c = Command::new("powershell.exe");
                    c.args([
                        "-NoProfile",
                        "-ExecutionPolicy",
                        "Bypass",
                        "-File",
                        &bin_path,
                    ]);
                    c
                } else {
                    Command::new(&bin_path)
                };
            if provider == "opencode" {
                cmd.arg("run").arg(&prompt);
            } else {
                cmd.arg("exec").arg(&prompt);
            }

            if let Ok(out) = cmd.output() {
                let stdout = String::from_utf8_lossy(&out.stdout).to_string();
                let stderr = String::from_utf8_lossy(&out.stderr).to_string();
                let combined = if stderr.trim().is_empty() {
                    stdout.clone()
                } else {
                    format!("{}\n{}", stdout, stderr)
                };
                let parsed =
                    parse_action_proposal_from_text(&stdout, &fallback_proposal.idempotency_key);
                let model_label = if parsed.is_some() {
                    format!("{} (live-cli-parsed)", provider)
                } else {
                    format!("{} (live-cli-fallback)", provider)
                };
                return ProviderResult {
                    provider_name: provider.to_string(),
                    model_name: model_label,
                    endpoint_or_cmd: format!("{} [safe-args]", bin_path),
                    raw_output: combined,
                    proposal: parsed.unwrap_or(fallback_proposal),
                    http_or_exit_code: out.status.code().map(|c| c as i64),
                    prompt_tokens: Some((prompt.len() / 4).max(16) as i64),
                    completion_tokens: Some((stdout.len() / 4).max(1) as i64),
                    latency_ms: start.elapsed().as_millis() as i64,
                };
            }
        }
    }

    // Safe deterministic fallback for offline-demo or unavailable CLI/API
    let raw = serde_json::to_string_pretty(&fallback_proposal).unwrap_or_default();
    let label = match provider {
        "opencode" => "opencode (cli-safe-wrapper)",
        "codex" => "codex (cli-safe-wrapper)",
        "nvidia-nim" => "nvidia-nim (offline-fallback)",
        _ => "offline-demo",
    };
    ProviderResult {
        provider_name: provider.to_string(),
        model_name: label.to_string(),
        endpoint_or_cmd: format!("local://provider/{}", provider),
        raw_output: raw,
        proposal: fallback_proposal,
        http_or_exit_code: Some(0),
        prompt_tokens: Some((user_request.len() / 4).max(16) as i64),
        completion_tokens: Some(48),
        latency_ms: start.elapsed().as_millis() as i64,
    }
}
