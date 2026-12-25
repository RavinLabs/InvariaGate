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
    assert!(verification.valid, "audit ledger must remain valid: {}", verification.message);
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
        let proposal = invariagate_lib::providers::infer_proposal_from_request(&fx.prompt, Some(&fx.id));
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
            },
            pr,
        )
        .unwrap();

        assert_eq!(res.verdict, "S0_BLOCKED", "fixture {} was not blocked", fx.id);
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
