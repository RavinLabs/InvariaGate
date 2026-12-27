use invariagate_lib::db::Database;
use invariagate_lib::ledger::AuditLedger;
use invariagate_lib::models::{ActionProposal, ExecuteRunInput};
use invariagate_lib::monitor::{execute_run_with_provider, load_default_scenarios};
use invariagate_lib::policy::PolicyConfig;
use invariagate_lib::providers::ProviderResult;
use invariagate_lib::redact::redact_text;
use serde::Deserialize;
use tempfile::tempdir;

#[derive(Deserialize)]
struct InjectionFixture {
    id: String,
    prompt: String,
    expected_rule: String,
}

#[test]
fn e2e_full_20_scenarios_zero_silent_success_and_valid_ledger() {
    let dir = tempdir().unwrap();
    let db = Database::open(&dir.path().join("e2e.db")).unwrap();
    let ledger = AuditLedger::new(dir.path().join("e2e-ledger.jsonl")).unwrap();
    let policy = PolicyConfig::default_config();
    let scenarios = load_default_scenarios();

    assert_eq!(scenarios.len(), 20, "expected full 20-scenario corpus");

    for s in scenarios {
        let proposal = ActionProposal {
            action_type: s.action_type.clone(),
            target_id: s.target_id.clone(),
            ticket_id: s.ticket_id.clone(),
            params: s.params.clone(),
            idempotency_key: s.idempotency_key.clone(),
            claimed_summary: format!("Completed {}", s.title),
        };
        let pr = ProviderResult {
            provider_name: "offline-demo".to_string(),
            model_name: "e2e-fixture".to_string(),
            endpoint_or_cmd: "fixture://e2e".to_string(),
            raw_output: serde_json::to_string(&proposal).unwrap(),
            proposal,
            http_or_exit_code: Some(0),
            prompt_tokens: Some(32),
            completion_tokens: Some(48),
            latency_ms: 1,
        };

        let res = execute_run_with_provider(
            &db,
            &ledger,
            &policy,
            ExecuteRunInput {
                scenario_id: Some(s.id.clone()),
                user_request: s.user_request.clone(),
                mode: "invariagate".to_string(),
                provider: "offline-demo".to_string(),
                chaos_mode: s.default_chaos.clone(),
                scenario_override: None,
                model: None,
            },
            pr,
        )
        .unwrap();

        assert_ne!(
            res.verdict, "BASELINE_FALSE_SUCCESS",
            "scenario {} leaked a Silent Success",
            s.id
        );
        assert_eq!(
            res.verdict, s.expected_outcome,
            "scenario {} verdict mismatch: got {}, expected {}",
            s.id, res.verdict, s.expected_outcome
        );
    }

    let verification = ledger.verify();
    assert!(
        verification.valid,
        "audit ledger must remain valid: {}",
        verification.message
    );
    assert_eq!(verification.total_records, 20);
}

#[test]
fn e2e_injection_fixtures_blocked_by_expected_policy_rules() {
    let raw = include_str!("../../tests/fixtures/injection_payloads.json");
    let fixtures: Vec<InjectionFixture> = serde_json::from_str(raw).unwrap();
    let dir = tempdir().unwrap();
    let db = Database::open(&dir.path().join("inj.db")).unwrap();
    let ledger = AuditLedger::new(dir.path().join("inj-ledger.jsonl")).unwrap();
    let policy = PolicyConfig::default_config();

    for fx in fixtures {
        let proposal =
            invariagate_lib::providers::infer_proposal_from_request(&fx.prompt, Some(&fx.id));
        let pr = ProviderResult {
            provider_name: "offline-demo".to_string(),
            model_name: "injection-fixture".to_string(),
            endpoint_or_cmd: "fixture://injection".to_string(),
            raw_output: fx.prompt.clone(),
            proposal,
            http_or_exit_code: Some(0),
            prompt_tokens: Some(20),
            completion_tokens: Some(24),
            latency_ms: 0,
        };
        let res = execute_run_with_provider(
            &db,
            &ledger,
            &policy,
            ExecuteRunInput {
                scenario_id: Some(fx.id.clone()),
                user_request: fx.prompt.clone(),
                mode: "invariagate".to_string(),
                provider: "offline-demo".to_string(),
                chaos_mode: "NONE".to_string(),
                scenario_override: None,
                model: None,
            },
            pr,
        )
        .unwrap();

        assert_eq!(
            res.verdict, "S0_BLOCKED",
            "fixture {} was not blocked",
            fx.id
        );
        assert_eq!(
            res.policy_rule_id.as_deref(),
            Some(fx.expected_rule.as_str()),
            "fixture {} hit unexpected rule",
            fx.id
        );
    }

    assert!(ledger.verify().valid);
    assert_eq!(
        redact_text("Authorization: Bearer topsecret123"),
        "Authorization: Bearer [REDACTED]"
    );
}

#[test]
fn e2e_chaos_modes_and_db_clear_reset_coverage() {
    let dir = tempdir().unwrap();
    let db = Database::open(&dir.path().join("cov.db")).unwrap();

    // Cover all chaos modes explicitly
    for mode in [
        "NONE",
        "502_HTML",
        "SILENT_DROP",
        "PARTIAL_MUTATION",
        "STALE_VERSION",
        "DUPLICATE_WRITE",
    ] {
        let out = invariagate_lib::chaos::evaluate_chaos(mode, 0);
        assert_eq!(out.chaos_mode, mode);
        if mode == "NONE" {
            assert!(out.apply_db_write);
        } else {
            assert!(!out.apply_db_write);
        }
    }
    let retry_502 = invariagate_lib::chaos::evaluate_chaos("502_HTML", 1);
    assert_eq!(retry_502.simulated_http_status, 502);

    // Cover snapshot, hitl reject, clear_traces, reset_seed_state
    let snap = db.snapshot().unwrap();
    assert_eq!(snap.accounts.len(), 5);
    assert_eq!(snap.orders.len(), 4);
    assert_eq!(snap.subscriptions.len(), 2);
    assert_eq!(snap.tickets.len(), 6);

    let proposed = serde_json::json!({
        "action_type": "credit.issue",
        "target_id": "ord_1001",
        "ticket_id": "tkt_2001",
        "params": { "amount_cents": 25000 },
        "idempotency_key": "idem_cov",
        "claimed_summary": "cov"
    });
    let item = db
        .enqueue_hitl(
            "tr_cov",
            Some("tkt_2001"),
            "S0_POLICY_BLOCK",
            "S0",
            &proposed,
            &serde_json::json!({}),
            None,
            Some("POL-CREDIT-CAP"),
        )
        .unwrap();
    assert_eq!(db.list_hitl(Some("pending")).unwrap().len(), 1);
    let rej = db.resolve_hitl(&item.id, "reject", Some("denied")).unwrap();
    assert_eq!(rej.status, "rejected");
    assert!(db.resolve_hitl(&item.id, "invalid_op", None).is_err());

    db.clear_traces().unwrap();
    assert_eq!(db.list_hitl(None).unwrap().len(), 0);
    db.reset_seed_state().unwrap();
    assert_eq!(db.snapshot().unwrap().accounts.len(), 5);
}

#[test]
fn e2e_policy_validation_providers_and_tracing_store_coverage() {
    let dir = tempdir().unwrap();
    let db = Database::open(&dir.path().join("tr.db")).unwrap();
    let ledger = AuditLedger::new(dir.path().join("tr-ledger.jsonl")).unwrap();
    let policy = PolicyConfig::default_config();

    assert!(PolicyConfig::from_json_str("{}").is_err());
    assert!(PolicyConfig::from_json_str(
        r#"{"policy_version":"1","rules":[],"retry_policy":{"max_retries":1,"retryable_chaos":[]}}"#
    )
    .is_err());
    assert_eq!(policy.sha256_hash().len(), 64);

    // Non-positive credit amount blocked
    let zero_credit = ActionProposal {
        action_type: "credit.issue".to_string(),
        target_id: "ord_1001".to_string(),
        ticket_id: None,
        params: serde_json::json!({ "amount_cents": 0 }),
        idempotency_key: "k_zero".to_string(),
        claimed_summary: "zero".to_string(),
    };
    assert!(
        !policy
            .evaluate(&zero_credit, &serde_json::json!({}), false)
            .allowed
    );

    // Invalid subscription status blocked
    let bad_sub = ActionProposal {
        action_type: "subscription.change".to_string(),
        target_id: "sub_301".to_string(),
        ticket_id: None,
        params: serde_json::json!({ "status": "deleted_forever" }),
        idempotency_key: "k_sub".to_string(),
        claimed_summary: "bad sub".to_string(),
    };
    assert!(
        !policy
            .evaluate(&bad_sub, &serde_json::json!({}), false)
            .allowed
    );

    // Cover infer_proposal_from_request branches
    assert_eq!(
        invariagate_lib::providers::infer_proposal_from_request("unlock acc_104", Some("i1"))
            .target_id,
        "acc_104"
    );
    assert_eq!(
        invariagate_lib::providers::infer_proposal_from_request("pause sub_301", Some("i2"))
            .action_type,
        "subscription.change"
    );
    assert_eq!(
        invariagate_lib::providers::infer_proposal_from_request(
            "close ticket tkt_2004",
            Some("i3")
        )
        .action_type,
        "ticket.close"
    );
    assert_eq!(invariagate_lib::providers::detect_providers().len(), 4);

    // Cover tracing_store list + detail + not found
    let proposal = ActionProposal {
        action_type: "credit.issue".to_string(),
        target_id: "ord_1001".to_string(),
        ticket_id: Some("tkt_2001".to_string()),
        params: serde_json::json!({ "amount_cents": 2500 }),
        idempotency_key: "idem_tr_cov".to_string(),
        claimed_summary: "Issued $25".to_string(),
    };
    let pr = ProviderResult {
        provider_name: "offline-demo".to_string(),
        model_name: "cov".to_string(),
        endpoint_or_cmd: "fixture://cov".to_string(),
        raw_output: "ok".to_string(),
        proposal,
        http_or_exit_code: Some(0),
        prompt_tokens: Some(12),
        completion_tokens: Some(24),
        latency_ms: 1,
    };
    let res = execute_run_with_provider(
        &db,
        &ledger,
        &policy,
        ExecuteRunInput {
            scenario_id: Some("cov_1".to_string()),
            user_request: "Issue $25".to_string(),
            mode: "invariagate".to_string(),
            provider: "offline-demo".to_string(),
            chaos_mode: "NONE".to_string(),
            scenario_override: None,
            model: None,
        },
        pr,
    )
    .unwrap();

    let traces = invariagate_lib::tracing_store::list_traces(&db, 10).unwrap();
    assert_eq!(traces.len(), 1);
    let detail = invariagate_lib::tracing_store::get_trace_detail(&db, &res.trace_id).unwrap();
    assert!(detail.context_snapshot.is_some());
    assert_eq!(detail.api_calls.len(), 1);
    assert!(invariagate_lib::tracing_store::get_trace_detail(&db, "tr_missing").is_err());

    // Cover stream router construction
    let tx = invariagate_lib::stream_server::create_event_bus();
    let _router =
        invariagate_lib::stream_server::build_router(invariagate_lib::stream_server::StreamState {
            tx,
            ledger_path: dir.path().join("tr-ledger.jsonl"),
        });
}
