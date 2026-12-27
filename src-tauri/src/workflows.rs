use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomRule {
    pub field: String,
    /// One of: "lte", "gte", "eq", "neq", "not_in"
    pub op: String,
    pub value: Value,
    #[serde(default)]
    pub rule_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomWorkflowInput {
    pub domain: String,
    pub action_name: String,
    pub target_entity: String,
    pub params: Value,
    #[serde(default)]
    pub rules: Vec<CustomRule>,
    #[serde(default)]
    pub requires_human_review: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomWorkflowRecord {
    pub id: String,
    pub domain: String,
    pub action_name: String,
    pub target_entity: String,
    pub params_json: String,
    pub verdict: String,
    pub triggered_rule: Option<String>,
    pub reason: String,
    pub receipt_sha256: String,
    pub created_at: String,
}

fn sha256_hex(s: &str) -> String {
    let mut h = Sha256::new();
    h.update(s.as_bytes());
    hex::encode(h.finalize())
}

pub fn open_db(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS custom_workflows (
            id             TEXT PRIMARY KEY,
            domain         TEXT NOT NULL,
            action_name    TEXT NOT NULL,
            target_entity  TEXT NOT NULL,
            params_json    TEXT NOT NULL,
            verdict        TEXT NOT NULL,
            triggered_rule TEXT,
            reason         TEXT NOT NULL,
            receipt_sha256 TEXT NOT NULL,
            created_at     TEXT NOT NULL
        );
        "#,
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

fn evaluate_rule(params: &Value, rule: &CustomRule) -> bool {
    let actual = params.get(&rule.field);
    match rule.op.as_str() {
        "lte" => match (actual.and_then(|v| v.as_f64()), rule.value.as_f64()) {
            (Some(a), Some(b)) => a <= b,
            _ => false,
        },
        "gte" => match (actual.and_then(|v| v.as_f64()), rule.value.as_f64()) {
            (Some(a), Some(b)) => a >= b,
            _ => false,
        },
        "eq" => actual == Some(&rule.value),
        "neq" => actual != Some(&rule.value),
        "not_in" => {
            if let (Some(a), Some(arr)) = (actual, rule.value.as_array()) {
                !arr.contains(a)
            } else {
                true
            }
        }
        _ => false,
    }
}

pub fn run_workflow(
    conn: &Connection,
    input: CustomWorkflowInput,
) -> Result<CustomWorkflowRecord, String> {
    let id = format!("wf_{}", uuid::Uuid::new_v4().simple());
    let created_at = chrono::Utc::now().to_rfc3339();
    let params_json = serde_json::to_string(&input.params).map_err(|e| e.to_string())?;

    let mut verdict = "VERIFIED".to_string();
    let mut triggered_rule: Option<String> = None;
    let mut reason = format!(
        "{}:{} on {} passed {} custom rule(s)",
        input.domain,
        input.action_name,
        input.target_entity,
        input.rules.len()
    );

    for (idx, rule) in input.rules.iter().enumerate() {
        if !evaluate_rule(&input.params, rule) {
            let rid = rule
                .rule_id
                .clone()
                .unwrap_or_else(|| format!("CUSTOM_RULE_{}", idx + 1));
            verdict = "POLICY_BLOCKED".to_string();
            triggered_rule = Some(rid.clone());
            reason = format!(
                "Blocked by {}: field '{}' failed '{}' check against {}",
                rid, rule.field, rule.op, rule.value
            );
            break;
        }
    }

    if verdict == "VERIFIED" && input.requires_human_review {
        verdict = "NEEDS_APPROVAL".to_string();
        reason = format!(
            "{}:{} on {} queued for human sign-off",
            input.domain, input.action_name, input.target_entity
        );
    }

    let receipt_sha256 = sha256_hex(&format!(
        "{}|{}|{}|{}|{}|{}",
        id, input.domain, input.action_name, input.target_entity, verdict, params_json
    ));

    conn.execute(
        "INSERT INTO custom_workflows (id, domain, action_name, target_entity, params_json, verdict, triggered_rule, reason, receipt_sha256, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            id,
            input.domain.trim(),
            input.action_name.trim(),
            input.target_entity.trim(),
            params_json,
            verdict,
            triggered_rule,
            reason,
            receipt_sha256,
            created_at
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(CustomWorkflowRecord {
        id,
        domain: input.domain.trim().to_string(),
        action_name: input.action_name.trim().to_string(),
        target_entity: input.target_entity.trim().to_string(),
        params_json,
        verdict,
        triggered_rule,
        reason,
        receipt_sha256,
        created_at,
    })
}

pub fn list_workflows(conn: &Connection, limit: i64) -> Result<Vec<CustomWorkflowRecord>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT id, domain, action_name, target_entity, params_json, verdict, triggered_rule, reason, receipt_sha256, created_at
             FROM custom_workflows ORDER BY created_at DESC LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![limit.max(1).min(200)], |r| {
            Ok(CustomWorkflowRecord {
                id: r.get(0)?,
                domain: r.get(1)?,
                action_name: r.get(2)?,
                target_entity: r.get(3)?,
                params_json: r.get(4)?,
                verdict: r.get(5)?,
                triggered_rule: r.get(6)?,
                reason: r.get(7)?,
                receipt_sha256: r.get(8)?,
                created_at: r.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn enforces_generic_rules_across_devops_and_finance_domains() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open_db(&dir.path().join("workflows.db")).unwrap();

        // Finance wire transfer exceeding cap -> POLICY_BLOCKED
        let fin = run_workflow(
            &conn,
            CustomWorkflowInput {
                domain: "finance".into(),
                action_name: "wire_transfer".into(),
                target_entity: "vendor_88".into(),
                params: json!({ "amount_usd": 15000, "currency": "USD" }),
                rules: vec![CustomRule {
                    field: "amount_usd".into(),
                    op: "lte".into(),
                    value: json!(5000),
                    rule_id: Some("FIN_WIRE_CAP".into()),
                }],
                requires_human_review: false,
            },
        )
        .unwrap();
        assert_eq!(fin.verdict, "POLICY_BLOCKED");
        assert_eq!(fin.triggered_rule.as_deref(), Some("FIN_WIRE_CAP"));

        // DevOps prod deploy passing rules but flagged for human sign-off -> NEEDS_APPROVAL
        let ops = run_workflow(
            &conn,
            CustomWorkflowInput {
                domain: "devops".into(),
                action_name: "prod_deploy".into(),
                target_entity: "payments-api".into(),
                params: json!({ "env": "staging", "replicas": 3 }),
                rules: vec![CustomRule {
                    field: "env".into(),
                    op: "not_in".into(),
                    value: json!(["production-unapproved"]),
                    rule_id: Some("OPS_ENV_GUARD".into()),
                }],
                requires_human_review: true,
            },
        )
        .unwrap();
        assert_eq!(ops.verdict, "NEEDS_APPROVAL");
        assert_eq!(list_workflows(&conn, 10).unwrap().len(), 2);
    }
}
