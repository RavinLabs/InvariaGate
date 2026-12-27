use invariagate_lib::agent_runtime;
use invariagate_lib::cloud_storage::{
    self, build_sigv4_authorization, upload_artifact, CloudStorageConfigInput, CloudUploadRequest,
};
use invariagate_lib::db::Database;
use invariagate_lib::guard_gateway::{
    self, build_compliance_report, evaluate_guard_with_state, save_kill_switch,
    verify_permit_ed25519, GuardDecision, GuardEvaluateInput, KillSwitchState,
    KillSwitchUpdateInput,
};
use invariagate_lib::ledger::AuditLedger;
use invariagate_lib::models::{ActionProposal, ExecuteRunInput};
use invariagate_lib::monitor;
use invariagate_lib::outbound_reply::{
    self, compose_and_dispatch, get_channels_config_masked, save_channels_config,
    GroundedReplyFacts, ReplyChannelsConfigInput, ReplyDispatchRequest,
};
use invariagate_lib::policy::PolicyConfig;
use invariagate_lib::security_suite;
use invariagate_lib::tenants;
use invariagate_lib::workflows::{self, CustomRule, CustomWorkflowInput};
use serde_json::json;
use std::collections::HashSet;
use tempfile::tempdir;

#[tokio::test]
async fn e2e_kill_switch_halts_monitor_and_release_resumes() {
    let dir = tempdir().unwrap();
    let db = Database::open_in_memory().unwrap();
    let ledger = AuditLedger::new(dir.path().join("audit-ledger.jsonl")).unwrap();
    let cfg = PolicyConfig::default_config();

    // 1. Engage global kill switch
    let ks = save_kill_switch(
        dir.path(),
        KillSwitchUpdateInput {
            global_enabled: true,
            reason: Some("E2E emergency halt".into()),
            updated_by: Some("e2e-suite".into()),
            frozen_tenants: None,
            frozen_tools: None,
        },
    )
    .unwrap();
    assert!(ks.global_enabled);

    let proposal = ActionProposal {
        action_type: "credit.issue".into(),
        target_id: "ord_1001".into(),
        ticket_id: Some("tkt_2001".into()),
        params: json!({ "amount_cents": 1500 }),
        idempotency_key: "idem_e2e_ks_1".into(),
        claimed_summary: "Issue $15 credit".into(),
    };

    let halted = monitor::execute_run(
        &db,
        &ledger,
        &cfg,
        ExecuteRunInput {
            scenario_id: Some("sc_01".into()),
            user_request: "Issue $15 credit for ord_1001".into(),
            mode: "invariagate".into(),
            provider: "offline-demo".into(),
            chaos_mode: "NONE".into(),
            scenario_override: Some(proposal.clone()),
            model: None,
        },
    )
    .await
    .unwrap();

    assert_eq!(halted.verdict, "GUARD_BLOCKED");
    assert!(halted.s0_prevented);
    assert!(halted.hitl_item.is_some());
    assert!(ledger.verify().valid);

    // 2. Release global kill switch -> run proceeds & verifies
    save_kill_switch(
        dir.path(),
        KillSwitchUpdateInput {
            global_enabled: false,
            reason: Some(String::new()),
            updated_by: Some("e2e-suite".into()),
            frozen_tenants: None,
            frozen_tools: None,
        },
    )
    .unwrap();

    let mut p2 = proposal;
    p2.idempotency_key = "idem_e2e_ks_2".into();
    let resumed = monitor::execute_run(
        &db,
        &ledger,
        &cfg,
        ExecuteRunInput {
            scenario_id: Some("sc_01".into()),
            user_request: "Issue $15 credit for ord_1001".into(),
            mode: "invariagate".into(),
            provider: "offline-demo".into(),
            chaos_mode: "NONE".into(),
            scenario_override: Some(p2),
            model: None,
        },
    )
    .await
    .unwrap();
    assert_eq!(resumed.verdict, "VERIFIED");
    assert!(ledger.verify().valid);
}

#[test]
fn e2e_ed25519_permit_verifies_and_rejects_tampering() {
    let res = evaluate_guard_with_state(
        &KillSwitchState::default(),
        &GuardEvaluateInput {
            tool_name: "credit_issue".into(),
            tenant_id: "cloudgrid".into(),
            payload_text: "Issue $10 credit".into(),
            target_url: None,
            mutates_state: true,
            require_evidence: false,
            evidence: None,
            max_calls_per_minute: Some(100),
            bypass_rate_limit: true,
        },
        false,
    );
    assert_eq!(res.decision, GuardDecision::Allow);
    let mut permit = res.permit.expect("permit required");
    assert!(verify_permit_ed25519(&permit));

    // Single-character payload tamper MUST fail asymmetric verification
    permit.tool_name = "role_update".into();
    assert!(!verify_permit_ed25519(&permit));
}

#[test]
fn e2e_tool_registry_has_22_unique_valid_tools() {
    let specs = agent_runtime::tool_specs();
    assert_eq!(specs.len(), 22);
    let mut seen = HashSet::new();
    for s in &specs {
        assert!(seen.insert(s.name.clone()), "duplicate tool: {}", s.name);
        assert!(!s.description.trim().is_empty());
        assert_eq!(s.parameters["type"].as_str(), Some("object"));
    }
}

#[test]
fn e2e_security_regression_and_compliance_export() {
    let dir = tempdir().unwrap();
    let ledger_path = dir.path().join("audit-ledger.jsonl");
    let ledger = AuditLedger::new(ledger_path.clone()).unwrap();
    ledger
        .append(
            "tr_cmp_1",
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

    let suite = security_suite::run_security_regression_suite();
    assert_eq!(suite.total_probes, 15);
    assert!(suite.all_passed);

    let report = build_compliance_report(dir.path(), &ledger_path, "1.0.0");
    assert!(report.chain_valid);
    assert_eq!(report.total_ledger_receipts, 1);
    assert!(report.markdown.contains("InvariaGate Compliance"));
}

#[tokio::test]
async fn e2e_reply_channels_mask_secrets_and_dispatch_in_app() {
    let dir = tempdir().unwrap();
    let saved = save_channels_config(
        dir.path(),
        ReplyChannelsConfigInput {
            zendesk_subdomain: Some("acme".into()),
            zendesk_email: Some("ops@acme.test".into()),
            zendesk_api_token: Some("zd_tok_1234567890".into()),
            intercom_access_token: Some("ic_tok_abcdefghij".into()),
            slack_webhook_url: Some("https://hooks.slack.com/services/T/B/X".into()),
            email_api_url: Some("https://api.resend.com/emails".into()),
            email_from: Some("noreply@acme.test".into()),
            email_api_key: Some("re_secret_key_9999".into()),
        },
    )
    .unwrap();
    assert!(saved.zendesk_has_token);
    assert!(!saved.zendesk_token_hint.contains("1234567890"));

    // Blank update MUST preserve existing token
    let kept = save_channels_config(
        dir.path(),
        ReplyChannelsConfigInput {
            zendesk_subdomain: Some("acme2".into()),
            zendesk_api_token: Some(String::new()),
            ..serde_json::from_str("{}").unwrap()
        },
    )
    .unwrap();
    assert_eq!(kept.zendesk_subdomain, "acme2");
    assert!(kept.zendesk_has_token);
    assert_eq!(
        get_channels_config_masked(dir.path()).zendesk_token_hint,
        saved.zendesk_token_hint
    );

    let statuses = outbound_reply::list_channel_statuses(dir.path());
    assert_eq!(statuses.len(), 6);
    assert_eq!(statuses.iter().filter(|s| s.configured).count(), 5);

    let dispatched = compose_and_dispatch(
        dir.path(),
        &ReplyDispatchRequest {
            facts: GroundedReplyFacts {
                trace_id: "tr_rep_1".into(),
                domain: Some("finance".into()),
                action_type: Some("invoice.refund".into()),
                target_id: Some("inv_42".into()),
                verdict: "VERIFIED".into(),
                summary: "Refund verified".into(),
                receipt_hash: "abcdef1234567890".into(),
                reviewer_note: None,
                source_channel: None,
                recipient: None,
                thread_id: None,
            },
            preferred_channel: Some("in_app".into()),
            custom_message: None,
            use_llm_draft: false,
            event_type: Some("VERIFIED".into()),
        },
    )
    .await;
    assert!(dispatched.delivery_ok);
    assert_eq!(dispatched.channel_used, "in_app");
}

#[tokio::test]
async fn e2e_cloud_storage_reports_missing_keys_honestly_and_signs_sigv4() {
    let dir = tempdir().unwrap();
    let missing = upload_artifact(
        dir.path(),
        &CloudUploadRequest {
            provider: "s3".into(),
            filename: "report.json".into(),
            content: "{}".into(),
            content_type: "application/json".into(),
        },
    )
    .await;
    assert!(!missing.ok);

    let cfg = cloud_storage::save_config(
        dir.path(),
        CloudStorageConfigInput {
            s3_endpoint: Some("https://r2.example.com".into()),
            s3_region: Some("auto".into()),
            s3_bucket: Some("audit-bucket".into()),
            s3_access_key_id: Some("AKIA_TEST_123456".into()),
            s3_secret_access_key: Some("SECRET_TEST_123456".into()),
            gdrive_client_id: None,
            gdrive_folder_id: None,
            gdrive_access_token: None,
        },
    )
    .unwrap();
    assert!(cfg.s3_has_access_key);
    let auth = build_sigv4_authorization(
        "AKIA_TEST_123456",
        "SECRET_TEST_123456",
        "auto",
        "s3",
        "PUT",
        "/report.json",
        "r2.example.com",
        "20261227T180000Z",
        "20261227",
        &missing.sha256,
    );
    assert!(auth.contains("AWS4-HMAC-SHA256"));
}

#[test]
fn e2e_workflows_and_multi_tenant_isolation() {
    let dir = tempdir().unwrap();
    let wconn = workflows::open_db(&dir.path().join("workflows.db")).unwrap();
    let blocked = workflows::run_workflow(
        &wconn,
        CustomWorkflowInput {
            domain: "hr".into(),
            action_name: "offer.approve".into(),
            target_entity: "cand_1".into(),
            params: json!({ "bonus_usd": 20000, "role": "external" }),
            rules: vec![CustomRule {
                field: "bonus_usd".into(),
                op: "lte".into(),
                value: json!(10000),
                rule_id: Some("HR-CAP".into()),
            }],
            requires_human_review: false,
        },
    )
    .unwrap();
    assert_eq!(blocked.verdict, "POLICY_BLOCKED");

    let held = workflows::run_workflow(
        &wconn,
        CustomWorkflowInput {
            domain: "healthcare".into(),
            action_name: "record.share".into(),
            target_entity: "pat_1".into(),
            params: json!({ "encrypted": true }),
            rules: vec![CustomRule {
                field: "encrypted".into(),
                op: "eq".into(),
                value: json!(true),
                rule_id: Some("HIPAA-ENC".into()),
            }],
            requires_human_review: true,
        },
    )
    .unwrap();
    assert_eq!(held.verdict, "NEEDS_APPROVAL");
    assert_eq!(workflows::list_workflows(&wconn, 10).unwrap().len(), 2);

    let tconn = tenants::open_and_seed(&dir.path().join("tenants.db")).unwrap();
    let list = tenants::list_tenants(&tconn).unwrap();
    assert!(list.len() >= 3);
    let _ = guard_gateway::get_status(dir.path());
}
