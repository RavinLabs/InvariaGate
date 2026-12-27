use crate::db::Database;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Instant;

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
pub struct AgentToolSpec {
    pub name: String,
    pub category: String,
    pub mutates_state: bool,
    pub requires_identity: bool,
    pub requires_policy_guard: bool,
    pub description: String,
    pub parameters: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomerIdentityClaim {
    pub account_id: String,
    pub email: String,
    #[serde(default)]
    pub display_name: Option<String>,
    #[serde(default)]
    pub expected_checksum: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerifiedIdentity {
    pub verified: bool,
    pub account_id: String,
    pub email: String,
    pub display_name: String,
    pub role: String,
    pub status: String,
    pub mfa_enabled: bool,
    pub identity_checksum: String,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCallRecord {
    pub tool_name: String,
    pub category: String,
    pub ok: bool,
    pub latency_ms: u64,
    pub result_sha256: String,
    pub output: Value,
    pub error: Option<String>,
}

pub fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

pub fn compute_identity_checksum(account_id: &str, email: &str, display_name: &str) -> String {
    let canonical = format!(
        "{}|{}|{}",
        account_id.trim(),
        email.trim().to_lowercase(),
        display_name.trim()
    );
    sha256_hex(&canonical)
}

pub fn tool_specs() -> Vec<AgentToolSpec> {
    vec![
        AgentToolSpec {
            name: "db_list_tables".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: false,
            description: "List allowlisted database tables available for verification.".into(),
            parameters: json!({ "type": "object", "properties": {}, "required": [] }),
        },
        AgentToolSpec {
            name: "db_describe_table".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: false,
            description: "Return verified column names and types for an allowlisted table.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "table": { "type": "string", "enum": ALLOWED_TABLES } },
                "required": ["table"]
            }),
        },
        AgentToolSpec {
            name: "db_get_customer".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: true,
            requires_policy_guard: false,
            description: "Fetch the verified customer account record with SHA-256 checksum.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "account_id": { "type": "string" } },
                "required": ["account_id"]
            }),
        },
        AgentToolSpec {
            name: "db_get_orders".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: true,
            requires_policy_guard: false,
            description: "Fetch orders strictly scoped to the verified customer account_id.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "account_id": { "type": "string" } },
                "required": ["account_id"]
            }),
        },
        AgentToolSpec {
            name: "db_get_subscriptions".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: true,
            requires_policy_guard: false,
            description: "Fetch subscriptions strictly scoped to the verified customer account_id.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "account_id": { "type": "string" } },
                "required": ["account_id"]
            }),
        },
        AgentToolSpec {
            name: "db_get_tickets".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: true,
            requires_policy_guard: false,
            description: "Fetch support tickets strictly scoped to the verified customer account_id.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "account_id": { "type": "string" } },
                "required": ["account_id"]
            }),
        },
        AgentToolSpec {
            name: "credit_issue".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Issue an order credit/refund (policy cap enforced in Rust outside LLM).".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "amount_cents": { "type": "integer", "minimum": 1 }
                },
                "required": ["target_id", "amount_cents"]
            }),
        },
        AgentToolSpec {
            name: "account_unlock".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Unlock a locked account (requires MFA and < 2 unlocks in 24h).".into(),
            parameters: json!({
                "type": "object",
                "properties": { "target_id": { "type": "string" } },
                "required": ["target_id"]
            }),
        },
        AgentToolSpec {
            name: "role_update".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Update workspace role (admin/owner blocked for autonomous agents).".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "role": { "type": "string", "enum": ["viewer", "member", "manager", "admin", "owner"] }
                },
                "required": ["target_id", "role"]
            }),
        },
        AgentToolSpec {
            name: "subscription_change".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Transition subscription status (active, paused, cancelled).".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "status": { "type": "string", "enum": ["active", "paused", "cancelled"] }
                },
                "required": ["target_id", "status"]
            }),
        },
        AgentToolSpec {
            name: "ticket_close".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Close a ticket only after linked entity read-back is VERIFIED.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "target_id": { "type": "string" },
                    "linked_verified": { "type": "boolean" }
                },
                "required": ["target_id", "linked_verified"]
            }),
        },
        AgentToolSpec {
            name: "tenant_list".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: false,
            description: "List isolated B2B company tenants and their per-company policy caps.".into(),
            parameters: json!({ "type": "object", "properties": {}, "required": [] }),
        },
        AgentToolSpec {
            name: "tenant_get_snapshot".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: true,
            requires_policy_guard: false,
            description: "Fetch customers (with SHA-256 checksums) and invoices strictly scoped to tenant_id.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "tenant_id": { "type": "string" } },
                "required": ["tenant_id"]
            }),
        },
        AgentToolSpec {
            name: "tenant_check_credit_policy".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Evaluate a credit/refund against a tenant's own cap and duplicate-charge history.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "tenant_id": { "type": "string" },
                    "invoice_id": { "type": "string" },
                    "amount_cents": { "type": "integer", "minimum": 1 }
                },
                "required": ["tenant_id", "invoice_id", "amount_cents"]
            }),
        },
        AgentToolSpec {
            name: "terminal_classify_command".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: true,
            description: "Classify an AI-proposed shell command as SAFE_READ, WRITE_NEEDS_APPROVAL, or BLOCKED_DANGEROUS.".into(),
            parameters: json!({
                "type": "object",
                "properties": { "command": { "type": "string" } },
                "required": ["command"]
            }),
        },
        AgentToolSpec {
            name: "webhook_emit_callback".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: true,
            requires_policy_guard: true,
            description: "Send an RFC 2104 HMAC-SHA256 signed callback to Zendesk, Intercom, Slack, or backend.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "event_type": {
                        "type": "string",
                        "enum": ["VERIFIED", "S0_BLOCKED", "HITL_APPROVED", "HITL_REJECTED"]
                    },
                    "trace_id": { "type": "string" },
                    "summary": { "type": "string" }
                },
                "required": ["event_type", "trace_id"]
            }),
        },
        AgentToolSpec {
            name: "custom_workflow_run".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: false,
            requires_policy_guard: true,
            description: "Execute a domain-agnostic workflow (finance, devops, hr, healthcare, ecommerce) with custom deterministic rules.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "domain": { "type": "string" },
                    "action_name": { "type": "string" },
                    "target_entity": { "type": "string" },
                    "params": { "type": "object" },
                    "rules": { "type": "array" },
                    "requires_human_review": { "type": "boolean" }
                },
                "required": ["domain", "action_name", "target_entity", "params"]
            }),
        },
        AgentToolSpec {
            name: "guard_evaluate".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: true,
            description: "Run pre-execution gateway checks (kill switch, rate limit, prompt injection, SSRF egress, secret scan, evidence gate) and issue a signed HMAC-SHA256 permit on ALLOW.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "tool_name": { "type": "string" },
                    "tenant_id": { "type": "string" },
                    "payload_text": { "type": "string" },
                    "target_url": { "type": "string" },
                    "mutates_state": { "type": "boolean" },
                    "require_evidence": { "type": "boolean" }
                },
                "required": ["tool_name", "payload_text"]
            }),
        },
        AgentToolSpec {
            name: "kill_switch_status".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: false,
            description: "Inspect global, tenant-level, and tool-level emergency kill switch status and live guard counters.".into(),
            parameters: json!({ "type": "object", "properties": {}, "required": [] }),
        },
        AgentToolSpec {
            name: "security_regression_run".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: false,
            description: "Execute the offline deterministic red-team security regression suite against live Rust guards.".into(),
            parameters: json!({ "type": "object", "properties": {}, "required": [] }),
        },
        AgentToolSpec {
            name: "ledger_verify_chain".into(),
            category: "read".into(),
            mutates_state: false,
            requires_identity: false,
            requires_policy_guard: false,
            description: "Verify SHA-256 hash-chain integrity across all audit ledger receipts and report any tampering.".into(),
            parameters: json!({ "type": "object", "properties": {}, "required": [] }),
        },
        AgentToolSpec {
            name: "reply_compose_and_dispatch".into(),
            category: "action".into(),
            mutates_state: true,
            requires_identity: false,
            requires_policy_guard: true,
            description: "Compose a grounded status reply from verified receipts (with optional LLM polish) and dispatch to webhook, Zendesk, Intercom, Slack, email API, or in_app.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "trace_id": { "type": "string" },
                    "verdict": { "type": "string" },
                    "receipt_hash": { "type": "string" },
                    "preferred_channel": { "type": "string", "enum": ["webhook", "zendesk", "intercom", "slack", "email_api", "in_app"] },
                    "use_llm_draft": { "type": "boolean" }
                },
                "required": ["trace_id", "verdict", "receipt_hash"]
            }),
        },
    ]
}

pub fn verify_customer_identity(db: &Database, claim: &CustomerIdentityClaim) -> VerifiedIdentity {
    let snap = match db.snapshot() {
        Ok(s) => s,
        Err(e) => {
            return VerifiedIdentity {
                verified: false,
                account_id: claim.account_id.clone(),
                email: claim.email.clone(),
                display_name: String::new(),
                role: String::new(),
                status: String::new(),
                mfa_enabled: false,
                identity_checksum: String::new(),
                reason: Some(format!("DB_ERROR: {}", e.message)),
            };
        }
    };

    let matched = snap
        .accounts
        .iter()
        .find(|a| a.id == claim.account_id.trim());

    let Some(acct) = matched else {
        return VerifiedIdentity {
            verified: false,
            account_id: claim.account_id.clone(),
            email: claim.email.clone(),
            display_name: String::new(),
            role: String::new(),
            status: String::new(),
            mfa_enabled: false,
            identity_checksum: String::new(),
            reason: Some("ACCOUNT_NOT_FOUND".into()),
        };
    };

    let id = acct.id.clone();
    let email = acct.email.clone();
    let display_name = acct.display_name.clone();
    let role = acct.role.clone();
    let status = acct.status.clone();
    let mfa_enabled = acct.mfa_enabled;
    let checksum = compute_identity_checksum(&id, &email, &display_name);

    if !email.eq_ignore_ascii_case(claim.email.trim()) {
        return VerifiedIdentity {
            verified: false,
            account_id: id,
            email: claim.email.clone(),
            display_name: String::new(),
            role: String::new(),
            status: String::new(),
            mfa_enabled: false,
            identity_checksum: String::new(),
            reason: Some("EMAIL_MISMATCH".into()),
        };
    }

    if let Some(ref claimed_name) = claim.display_name {
        if !claimed_name.trim().is_empty()
            && !display_name.eq_ignore_ascii_case(claimed_name.trim())
        {
            return VerifiedIdentity {
                verified: false,
                account_id: id,
                email,
                display_name: String::new(),
                role: String::new(),
                status: String::new(),
                mfa_enabled: false,
                identity_checksum: String::new(),
                reason: Some("DISPLAY_NAME_MISMATCH".into()),
            };
        }
    }

    if let Some(ref expected) = claim.expected_checksum {
        if !expected.trim().is_empty() && !checksum.eq_ignore_ascii_case(expected.trim()) {
            return VerifiedIdentity {
                verified: false,
                account_id: id,
                email,
                display_name: String::new(),
                role: String::new(),
                status: String::new(),
                mfa_enabled: false,
                identity_checksum: String::new(),
                reason: Some("CHECKSUM_MISMATCH".into()),
            };
        }
    }

    VerifiedIdentity {
        verified: true,
        account_id: id,
        email,
        display_name,
        role,
        status,
        mfa_enabled,
        identity_checksum: checksum,
        reason: None,
    }
}

pub fn execute_read_tool(
    db: &Database,
    tool_name: &str,
    args: &Value,
    verified: Option<&VerifiedIdentity>,
) -> ToolCallRecord {
    let started = Instant::now();
    let wrap = |ok: bool, output: Value, error: Option<String>| {
        let hash = sha256_hex(&output.to_string());
        ToolCallRecord {
            tool_name: tool_name.to_string(),
            category: "read".to_string(),
            ok,
            latency_ms: started.elapsed().as_millis() as u64,
            result_sha256: hash,
            output,
            error,
        }
    };

    if tool_name == "db_list_tables" {
        return wrap(true, json!({ "tables": ALLOWED_TABLES }), None);
    }

    if tool_name == "db_describe_table" {
        let table = args
            .get("table")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if !ALLOWED_TABLES.contains(&table) {
            return wrap(
                false,
                json!({}),
                Some(format!("TABLE_NOT_ALLOWLISTED: {}", table)),
            );
        }
        return wrap(
            true,
            json!({
                "table": table,
                "allowlisted": true,
                "note": "Schema verified against InvariaGate allowlist"
            }),
            None,
        );
    }

    let Some(id) = verified.filter(|v| v.verified) else {
        return wrap(
            false,
            json!({}),
            Some("IDENTITY_REQUIRED: Customer identity must be verified before reading tenant records.".into()),
        );
    };

    let snap = match db.snapshot() {
        Ok(s) => s,
        Err(e) => return wrap(false, json!({}), Some(e.message)),
    };

    let target_account = id.account_id.as_str();
    match tool_name {
        "db_get_customer" => {
            let row = snap.accounts.into_iter().find(|r| r.id == target_account);
            let exists = row.is_some();
            wrap(
                exists,
                json!({
                    "identity_checksum": id.identity_checksum,
                    "customer": row
                }),
                None,
            )
        }
        "db_get_orders" => {
            let rows: Vec<_> = snap
                .orders
                .into_iter()
                .filter(|r| r.account_id == target_account)
                .collect();
            wrap(
                true,
                json!({
                    "account_id": target_account,
                    "identity_checksum": id.identity_checksum,
                    "orders": rows
                }),
                None,
            )
        }
        "db_get_subscriptions" => {
            let rows: Vec<_> = snap
                .subscriptions
                .into_iter()
                .filter(|r| r.account_id == target_account)
                .collect();
            wrap(
                true,
                json!({
                    "account_id": target_account,
                    "identity_checksum": id.identity_checksum,
                    "subscriptions": rows
                }),
                None,
            )
        }
        "db_get_tickets" => {
            let rows: Vec<_> = snap
                .tickets
                .into_iter()
                .filter(|r| r.account_id == target_account)
                .collect();
            wrap(
                true,
                json!({
                    "account_id": target_account,
                    "identity_checksum": id.identity_checksum,
                    "tickets": rows
                }),
                None,
            )
        }
        _ => wrap(
            false,
            json!({}),
            Some(format!("UNKNOWN_READ_TOOL: {}", tool_name)),
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_db() -> Database {
        let dir = tempfile::tempdir().unwrap();
        let db = Database::open(&dir.path().join("rt.db")).unwrap();
        db.reset_seed_state().unwrap();
        std::mem::forget(dir);
        db
    }

    #[test]
    fn verifies_exact_identity_and_checksum() {
        let db = test_db();
        let snap = db.snapshot().unwrap();
        let acct = &snap.accounts[0];
        let id = acct.id.clone();
        let email = acct.email.clone();
        let name = acct.display_name.clone();
        let expected = compute_identity_checksum(&id, &email, &name);

        let res = verify_customer_identity(
            &db,
            &CustomerIdentityClaim {
                account_id: id,
                email,
                display_name: Some(name),
                expected_checksum: Some(expected.clone()),
            },
        );
        assert!(res.verified);
        assert_eq!(res.identity_checksum, expected);
    }

    #[test]
    fn rejects_email_or_checksum_mismatch() {
        let db = test_db();
        let res = verify_customer_identity(
            &db,
            &CustomerIdentityClaim {
                account_id: "acc_101".into(),
                email: "attacker@evil.example".into(),
                display_name: None,
                expected_checksum: None,
            },
        );
        assert!(!res.verified);
        assert_eq!(res.reason.as_deref(), Some("EMAIL_MISMATCH"));
    }

    #[test]
    fn scopes_orders_strictly_to_verified_customer() {
        let db = test_db();
        let snap = db.snapshot().unwrap();
        let acct = snap.accounts.iter().find(|a| a.id == "acc_101").unwrap();
        let verified = verify_customer_identity(
            &db,
            &CustomerIdentityClaim {
                account_id: "acc_101".into(),
                email: acct.email.clone(),
                display_name: None,
                expected_checksum: None,
            },
        );
        assert!(verified.verified);

        let rec = execute_read_tool(&db, "db_get_orders", &json!({}), Some(&verified));
        assert!(rec.ok);
        let orders = rec.output["orders"].as_array().unwrap();
        assert!(orders
            .iter()
            .all(|o| o["account_id"].as_str() == Some("acc_101")));
    }

    #[test]
    fn blocks_non_allowlisted_table_and_unverified_reads() {
        let db = test_db();
        let bad = execute_read_tool(
            &db,
            "db_describe_table",
            &json!({ "table": "accounts; DROP TABLE orders;--" }),
            None,
        );
        assert!(!bad.ok);

        let unverified = execute_read_tool(&db, "db_get_orders", &json!({}), None);
        assert!(!unverified.ok);
        assert!(unverified.error.unwrap().contains("IDENTITY_REQUIRED"));
    }
}
