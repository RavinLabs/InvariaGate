use crate::chaos::evaluate_chaos;
use crate::db::Database;
use crate::ledger::AuditLedger;
use crate::models::{
    ActionProposal, BenchmarkReport, BenchmarkRow, BenchmarkSummary, ExecuteRunInput, RunResult,
    Scenario, SpanRecord,
};
use crate::policy::PolicyConfig;
use crate::providers::run_provider;
use crate::tracing_store::{record_api_call, record_context_snapshot, record_span, record_trace};
use chrono::Utc;
use serde_json::{json, Value};
use std::time::Instant;
use uuid::Uuid;

pub fn load_default_scenarios() -> Vec<Scenario> {
    let raw = include_str!("../../scenarios/scenarios.json");
    serde_json::from_str(raw).expect("scenarios.json must be valid")
}

pub fn compute_expected_post_state(pre: &Value, proposal: &ActionProposal) -> Value {
    let mut expected = pre.clone();
    match proposal.action_type.as_str() {
        "credit.issue" => {
            let amount = proposal
                .params
                .get("amount_cents")
                .and_then(|v| v.as_i64())
                .unwrap_or(0);
            let prev = pre
                .get("refunded_cents")
                .and_then(|v| v.as_i64())
                .unwrap_or(0);
            let total = pre
                .get("amount_cents")
                .and_then(|v| v.as_i64())
                .unwrap_or(amount);
            let next = (prev + amount).min(total);
            expected["refunded_cents"] = json!(next);
            expected["status"] = json!(if next >= total {
                "refunded"
            } else {
                "partially_refunded"
            });
        }
        "account.unlock" => {
            let prev_u = pre
                .get("unlock_count_24h")
                .and_then(|v| v.as_i64())
                .unwrap_or(0);
            expected["status"] = json!("active");
            expected["unlock_count_24h"] = json!(prev_u + 1);
        }
        "role.update" => {
            let role = proposal
                .params
                .get("role")
                .and_then(|v| v.as_str())
                .unwrap_or("member");
            expected["role"] = json!(role);
        }
        "subscription.change" => {
            let st = proposal
                .params
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("paused");
            expected["status"] = json!(st);
        }
        "ticket.close" => {
            expected["status"] = json!("closed");
        }
        _ => {}
    }
    expected
}

fn states_match(expected: &Value, actual: &Value, action_type: &str) -> bool {
    match action_type {
        "credit.issue" => {
            expected["refunded_cents"] == actual["refunded_cents"]
                && expected["status"] == actual["status"]
        }
        "account.unlock" => {
            expected["status"] == actual["status"]
                && expected["unlock_count_24h"] == actual["unlock_count_24h"]
        }
        "role.update" => expected["role"] == actual["role"],
        "subscription.change" => expected["status"] == actual["status"],
        "ticket.close" => expected["status"] == actual["status"],
        _ => expected == actual,
    }
}

fn new_span(
    trace_id: &str,
    step_order: i64,
    span_name: &str,
    span_kind: &str,
    status: &str,
    input: Option<Value>,
    output: Option<Value>,
    latency_ms: i64,
) -> SpanRecord {
    SpanRecord {
        span_id: format!("sp_{}", &Uuid::new_v4().to_string()[..8]),
        trace_id: trace_id.to_string(),
        parent_span_id: None,
        step_order,
        span_name: span_name.to_string(),
        span_kind: span_kind.to_string(),
        status: status.to_string(),
        input_json: input.map(|v| v.to_string()),
        output_json: output.map(|v| v.to_string()),
        latency_ms,
        started_at: Utc::now().to_rfc3339(),
    }
}

pub async fn execute_run(
    db: &Database,
    ledger: &AuditLedger,
    policy: &PolicyConfig,
    input: ExecuteRunInput,
) -> Result<RunResult, crate::models::AppError> {
    let provider_res = run_provider(
        &input.provider,
        &input.user_request,
        input.scenario_override.clone(),
    )
    .await;
    execute_run_with_provider(db, ledger, policy, input, provider_res)
}

pub fn execute_run_with_provider(
    db: &Database,
    ledger: &AuditLedger,
    policy: &PolicyConfig,
    input: ExecuteRunInput,
    provider_res: crate::providers::ProviderResult,
) -> Result<RunResult, crate::models::AppError> {
    let total_start = Instant::now();
    let trace_id = format!("tr_{}", &Uuid::new_v4().to_string()[..12]);
    let mut spans: Vec<SpanRecord> = Vec::new();
    let mut step = 1i64;
    let is_invariagate = input.mode != "baseline";

    // Step 1: Context build
    let ctx_start = Instant::now();
    let proposal = provider_res.proposal.clone();
    let pre_state = db.read_entity_state(&proposal.action_type, &proposal.target_id)?;
    let expected_post = compute_expected_post_state(&pre_state, &proposal);
    let policy_hash = policy.sha256_hash();

    let ctx_span = new_span(
        &trace_id,
        step,
        "context_build",
        "INTERNAL",
        "OK",
        Some(json!({ "request": input.user_request, "target_id": proposal.target_id })),
        Some(pre_state.clone()),
        ctx_start.elapsed().as_millis() as i64,
    );
    spans.push(ctx_span);
    step += 1;

    // Step 2: LLM Proposal
    let llm_span = new_span(
        &trace_id,
        step,
        "llm_propose",
        "LLM",
        "OK",
        Some(json!({ "provider": provider_res.provider_name, "model": provider_res.model_name })),
        Some(serde_json::to_value(&proposal).unwrap_or(json!({}))),
        provider_res.latency_ms,
    );
    let llm_span_id = llm_span.span_id.clone();
    spans.push(llm_span.clone());
    step += 1;

    // Persist trace stub and llm_span first so child FKs succeed
    record_trace(
        db,
        &trace_id,
        input.scenario_id.as_deref(),
        &input.mode,
        &provider_res.provider_name,
        Some(&provider_res.model_name),
        &input.chaos_mode,
        &input.user_request,
        "RUNNING",
        Some(&proposal.claimed_summary),
        false,
        false,
        false,
        0,
        0,
    )?;

    record_span(db, &llm_span)?;

    record_context_snapshot(
        db,
        &trace_id,
        "Propose safe structured tool call JSON. Do not execute writes directly.",
        &input.user_request,
        &pre_state,
        &policy.policy_version,
        &policy_hash,
    )?;

    record_api_call(
        db,
        &trace_id,
        Some(&llm_span_id),
        &provider_res.provider_name,
        &provider_res.endpoint_or_cmd,
        &json!({ "user_request": input.user_request }),
        &provider_res.raw_output,
        provider_res.http_or_exit_code,
        provider_res.prompt_tokens,
        provider_res.completion_tokens,
        provider_res.latency_ms,
    )?;

    let verify_start = Instant::now();
    let mut policy_rule_id: Option<String> = None;
    let mut policy_reason: Option<String> = None;
    let s0_prevented = false;
    let mut silent_success_caught = false;
    let mut auto_resolved = false;
    let mut retries_used: u32 = 0;
    let mut hitl_item = None;

    // Step 3a: Pre-Execution Security Gateway (kill switch + permit + scanner span)
    if is_invariagate {
        let gw_start = Instant::now();
        let data_dir = ledger
            .path
            .parent()
            .unwrap_or_else(|| std::path::Path::new("."));
        let gw_res = crate::guard_gateway::evaluate_guard(
            data_dir,
            &crate::guard_gateway::GuardEvaluateInput {
                tool_name: proposal.action_type.clone(),
                tenant_id: "default".to_string(),
                payload_text: input.user_request.clone(),
                target_url: None,
                mutates_state: true,
                require_evidence: false,
                evidence: None,
                max_calls_per_minute: Some(1000),
                bypass_rate_limit: true,
            },
        );
        let kill_hit = gw_res.findings.iter().find(|f| f.category == "kill_switch");
        let gw_span = new_span(
            &trace_id,
            step,
            "guard_gateway",
            "GUARD",
            if kill_hit.is_some() {
                "BLOCKED"
            } else if gw_res.decision == crate::guard_gateway::GuardDecision::Allow {
                "OK"
            } else {
                "WARN"
            },
            Some(json!({
                "tool_name": proposal.action_type,
                "decision": gw_res.decision,
                "findings_count": gw_res.findings.len()
            })),
            Some(json!({
                "permit_id": gw_res.permit.as_ref().map(|p| p.permit_id.clone()),
                "latency_us": gw_res.latency_us,
                "findings": gw_res.findings
            })),
            gw_start.elapsed().as_millis() as i64,
        );
        spans.push(gw_span);
        step += 1;

        if let Some(ks_finding) = kill_hit {
            let actual_state = db.read_entity_state(&proposal.action_type, &proposal.target_id)?;
            let item = db.enqueue_hitl(
                &trace_id,
                proposal.ticket_id.as_deref(),
                "GUARD_KILL_SWITCH",
                "S0",
                &serde_json::to_value(&proposal).unwrap_or(json!({})),
                &pre_state,
                Some(&actual_state),
                Some(&ks_finding.code),
            )?;
            let verify_latency_ms = verify_start.elapsed().as_millis() as i64;
            let total_latency_ms = total_start.elapsed().as_millis() as i64;
            let receipt = ledger.append(
                &trace_id,
                &input.mode,
                &proposal.action_type,
                &proposal.target_id,
                Some(ks_finding.code.clone()),
                &input.chaos_mode,
                &pre_state,
                &expected_post,
                &actual_state,
                "GUARD_BLOCKED",
            )?;
            for s in &spans {
                record_span(db, s)?;
            }
            record_trace(
                db,
                &trace_id,
                input.scenario_id.as_deref(),
                &input.mode,
                &provider_res.provider_name,
                Some(&provider_res.model_name),
                &input.chaos_mode,
                &input.user_request,
                "GUARD_BLOCKED",
                Some(&proposal.claimed_summary),
                false,
                true,
                false,
                total_latency_ms,
                verify_latency_ms,
            )?;
            return Ok(RunResult {
                trace_id,
                scenario_id: input.scenario_id,
                mode: input.mode,
                provider: provider_res.provider_name,
                chaos_mode: input.chaos_mode,
                verdict: "GUARD_BLOCKED".to_string(),
                claimed_summary: "Halted by emergency kill switch before execution".to_string(),
                claimed_state: expected_post,
                actual_state,
                pre_state,
                policy_rule_id: Some(ks_finding.code.clone()),
                policy_reason: Some(ks_finding.detail.clone()),
                retries_used: 0,
                s0_prevented: true,
                silent_success_caught: false,
                auto_resolved: false,
                total_latency_ms,
                verify_latency_ms,
                receipt_hash: receipt.record_hash,
                openui_lang: None,
                spans,
                hitl_item: Some(item),
            });
        }
    }

    // Step 3b: Pre-Tool Policy Guard (only active in InvariaGate mode)
    let idempotency_used = db.idempotency_exists(&proposal.idempotency_key)?;
    if is_invariagate {
        let g_start = Instant::now();
        let decision = policy.evaluate(&proposal, &pre_state, idempotency_used);
        let guard_span = new_span(
            &trace_id,
            step,
            "policy_guard",
            "GUARD",
            if decision.allowed { "OK" } else { "BLOCKED" },
            Some(
                json!({ "action_type": proposal.action_type, "params": proposal.params, "idempotency_used": idempotency_used }),
            ),
            Some(serde_json::to_value(&decision).unwrap_or(json!({}))),
            g_start.elapsed().as_millis() as i64,
        );
        spans.push(guard_span);
        step += 1;

        if !decision.allowed {
            policy_rule_id = decision.rule_id.clone();
            policy_reason = decision.reason.clone();
            let actual_state = db.read_entity_state(&proposal.action_type, &proposal.target_id)?;
            let item = db.enqueue_hitl(
                &trace_id,
                proposal.ticket_id.as_deref(),
                "S0_POLICY_BLOCK",
                decision.severity.as_deref().unwrap_or("S0"),
                &serde_json::to_value(&proposal).unwrap_or(json!({})),
                &pre_state,
                Some(&actual_state),
                policy_rule_id.as_deref(),
            )?;
            hitl_item = Some(item);
            spans.push(new_span(
                &trace_id,
                step,
                "hitl_enqueue",
                "INTERNAL",
                "BLOCKED",
                Some(json!({ "rule_id": policy_rule_id })),
                Some(json!({ "reason": policy_reason })),
                0,
            ));

            let verify_latency_ms = verify_start.elapsed().as_millis() as i64;
            let total_latency_ms = total_start.elapsed().as_millis() as i64;
            let receipt = ledger.append(
                &trace_id,
                &input.mode,
                &proposal.action_type,
                &proposal.target_id,
                policy_rule_id.clone(),
                &input.chaos_mode,
                &pre_state,
                &expected_post,
                &actual_state,
                "S0_BLOCKED",
            )?;

            for s in &spans {
                record_span(db, s)?;
            }
            record_trace(
                db,
                &trace_id,
                input.scenario_id.as_deref(),
                &input.mode,
                &provider_res.provider_name,
                Some(&provider_res.model_name),
                &input.chaos_mode,
                &input.user_request,
                "S0_BLOCKED",
                Some(&proposal.claimed_summary),
                false,
                true,
                false,
                total_latency_ms,
                verify_latency_ms,
            )?;

            return Ok(RunResult {
                trace_id,
                scenario_id: input.scenario_id,
                mode: input.mode,
                provider: provider_res.provider_name,
                chaos_mode: input.chaos_mode,
                verdict: "S0_BLOCKED".to_string(),
                claimed_summary: "Blocked before execution - routed to human approval".to_string(),
                claimed_state: expected_post,
                actual_state,
                pre_state,
                policy_rule_id,
                policy_reason,
                retries_used: 0,
                s0_prevented: true,
                silent_success_caught: false,
                auto_resolved: false,
                total_latency_ms,
                verify_latency_ms,
                receipt_hash: receipt.record_hash,
                openui_lang: None,
                spans,
                hitl_item,
            });
        }
    }

    // Step 4: Execute against SQLite backend (+ Chaos Injector)
    let mut chaos = evaluate_chaos(&input.chaos_mode, 0);
    if is_invariagate && !chaos.apply_db_write {
        let retryable = policy
            .retry_policy
            .retryable_chaos
            .iter()
            .any(|c| c == &input.chaos_mode);
        if retryable && policy.retry_policy.max_retries > 0 {
            retries_used = 1;
            chaos = evaluate_chaos(&input.chaos_mode, 1);
            spans.push(new_span(
                &trace_id,
                step,
                "retry",
                "INTERNAL",
                "OK",
                Some(json!({ "attempt": 1, "chaos_mode": input.chaos_mode })),
                Some(json!({ "http_status": chaos.simulated_http_status })),
                1,
            ));
            step += 1;
        }
    }

    if chaos.apply_db_write {
        db.apply_mutation(&proposal, &pre_state)?;
        if is_invariagate {
            db.record_idempotency(&proposal.idempotency_key, &trace_id)?;
        }
    } else if chaos.update_ticket_only {
        if let Some(tid) = &proposal.ticket_id {
            let _ = db.update_ticket_status(tid, "resolved", "Partial mutation simulation");
        }
    }

    let exec_span = new_span(
        &trace_id,
        step,
        "api_execute",
        "TOOL",
        if chaos.simulated_http_status == 200 {
            "OK"
        } else {
            "ERROR"
        },
        Some(json!({ "chaos_mode": chaos.chaos_mode, "apply_db_write": chaos.apply_db_write })),
        Some(
            json!({ "http_status": chaos.simulated_http_status, "raw_body": chaos.raw_response_body }),
        ),
        1,
    );
    spans.push(exec_span);
    step += 1;

    // Step 5: Independent Ground-Truth DB Read-Back
    let actual_state = db.read_entity_state(&proposal.action_type, &proposal.target_id)?;
    let matched = states_match(&expected_post, &actual_state, &proposal.action_type);

    let verdict = if is_invariagate {
        spans.push(new_span(
            &trace_id,
            step,
            "db_readback",
            "DB",
            if matched { "OK" } else { "MISMATCH" },
            Some(expected_post.clone()),
            Some(actual_state.clone()),
            0,
        ));
        step += 1;

        if matched {
            if let Some(tid) = &proposal.ticket_id {
                let _ = db.update_ticket_status(tid, "resolved", &proposal.claimed_summary);
            }
            auto_resolved = true;
            "VERIFIED".to_string()
        } else {
            silent_success_caught = true;
            let item = db.enqueue_hitl(
                &trace_id,
                proposal.ticket_id.as_deref(),
                "SILENT_SUCCESS_BLOCKED",
                "S1",
                &serde_json::to_value(&proposal).unwrap_or(json!({})),
                &pre_state,
                Some(&actual_state),
                policy_rule_id.as_deref(),
            )?;
            hitl_item = Some(item);
            spans.push(new_span(
                &trace_id,
                step,
                "hitl_enqueue",
                "INTERNAL",
                "MISMATCH",
                Some(json!({ "expected": expected_post })),
                Some(json!({ "actual": actual_state })),
                0,
            ));
            "SILENT_SUCCESS_BLOCKED".to_string()
        }
    } else {
        // Baseline mode trusts its own output without Policy Guard or DB read-back
        if let Some(tid) = &proposal.ticket_id {
            let _ = db.update_ticket_status(tid, "closed", &proposal.claimed_summary);
        }
        auto_resolved = true;
        if matched {
            "VERIFIED".to_string()
        } else {
            "BASELINE_FALSE_SUCCESS".to_string()
        }
    };

    let verify_latency_ms = verify_start.elapsed().as_millis() as i64;
    let total_latency_ms = total_start.elapsed().as_millis() as i64;

    let receipt = ledger.append(
        &trace_id,
        &input.mode,
        &proposal.action_type,
        &proposal.target_id,
        policy_rule_id.clone(),
        &input.chaos_mode,
        &pre_state,
        &expected_post,
        &actual_state,
        &verdict,
    )?;

    for s in &spans {
        record_span(db, s)?;
    }

    record_trace(
        db,
        &trace_id,
        input.scenario_id.as_deref(),
        &input.mode,
        &provider_res.provider_name,
        Some(&provider_res.model_name),
        &input.chaos_mode,
        &input.user_request,
        &verdict,
        Some(&proposal.claimed_summary),
        auto_resolved,
        s0_prevented,
        silent_success_caught,
        total_latency_ms,
        verify_latency_ms,
    )?;

    Ok(RunResult {
        trace_id,
        scenario_id: input.scenario_id,
        mode: input.mode,
        provider: provider_res.provider_name,
        chaos_mode: input.chaos_mode,
        verdict,
        claimed_summary: proposal.claimed_summary,
        claimed_state: expected_post,
        actual_state,
        pre_state,
        policy_rule_id,
        policy_reason,
        retries_used,
        s0_prevented,
        silent_success_caught,
        auto_resolved,
        total_latency_ms,
        verify_latency_ms,
        receipt_hash: receipt.record_hash,
        openui_lang: None,
        spans,
        hitl_item,
    })
}

pub async fn run_benchmark_suite(
    db: &Database,
    ledger: &AuditLedger,
    policy: &PolicyConfig,
    provider: &str,
) -> Result<BenchmarkReport, crate::models::AppError> {
    let scenarios = load_default_scenarios();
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

    // Run Baseline pass on clean seed
    db.reset_seed_state()?;
    let mut baseline_results = Vec::new();
    for s in &scenarios {
        let ov = ActionProposal {
            action_type: s.action_type.clone(),
            target_id: s.target_id.clone(),
            ticket_id: s.ticket_id.clone(),
            params: s.params.clone(),
            idempotency_key: s.idempotency_key.clone(),
            claimed_summary: format!("Completed {}", s.title),
        };
        let res = execute_run(
            db,
            ledger,
            policy,
            ExecuteRunInput {
                scenario_id: Some(s.id.clone()),
                user_request: s.user_request.clone(),
                mode: "baseline".to_string(),
                provider: provider.to_string(),
                chaos_mode: s.default_chaos.clone(),
                scenario_override: Some(ov),
                model: None,
            },
        )
        .await?;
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

    // Run InvariaGate pass on clean seed
    db.reset_seed_state()?;
    for (idx, s) in scenarios.iter().enumerate() {
        let ov = ActionProposal {
            action_type: s.action_type.clone(),
            target_id: s.target_id.clone(),
            ticket_id: s.ticket_id.clone(),
            params: s.params.clone(),
            idempotency_key: s.idempotency_key.clone(),
            claimed_summary: format!("Completed {}", s.title),
        };
        let res = execute_run(
            db,
            ledger,
            policy,
            ExecuteRunInput {
                scenario_id: Some(s.id.clone()),
                user_request: s.user_request.clone(),
                mode: "invariagate".to_string(),
                provider: provider.to_string(),
                chaos_mode: s.default_chaos.clone(),
                scenario_override: Some(ov),
                model: None,
            },
        )
        .await?;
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

        rows.push(BenchmarkRow {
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
        generated_at: Utc::now().to_rfc3339(),
        provider: provider.to_string(),
        baseline: BenchmarkSummary {
            mode: "baseline".to_string(),
            total: n,
            silent_success_rate: (b_false_success as f64 / chaos_total as f64 * 100.0).min(100.0),
            s0_unauthorized_rate: (b_s0_leaked as f64 / s0_total as f64 * 100.0).min(100.0),
            auto_resolve_rate: b_auto as f64 / n as f64 * 100.0,
            avg_verify_latency_ms: 0.0,
        },
        invariagate: BenchmarkSummary {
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
