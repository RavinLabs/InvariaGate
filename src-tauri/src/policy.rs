use crate::models::{ActionProposal, AppError};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyRule {
    pub id: String,
    pub action_type: String,
    pub severity: String,
    pub max_auto_cents: Option<i64>,
    pub require_idempotency: Option<bool>,
    pub forbidden_auto_roles: Option<Vec<String>>,
    pub max_unlocks_24h: Option<i64>,
    pub require_mfa: Option<bool>,
    pub allowed_statuses: Option<Vec<String>>,
    pub require_linked_entity_verified: Option<bool>,
    pub on_violation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RetryPolicy {
    pub max_retries: u32,
    pub retryable_chaos: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyConfig {
    pub policy_version: String,
    pub rules: Vec<PolicyRule>,
    pub retry_policy: RetryPolicy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyDecision {
    pub allowed: bool,
    pub rule_id: Option<String>,
    pub severity: Option<String>,
    pub reason: Option<String>,
}

impl PolicyConfig {
    pub fn default_config() -> Self {
        let raw = include_str!("../../policies/invariants.json");
        serde_json::from_str(raw).expect("default invariants.json must be valid")
    }

    pub fn from_json_str(raw: &str) -> Result<Self, AppError> {
        let cfg: PolicyConfig = serde_json::from_str(raw)?;
        if cfg.rules.is_empty() {
            return Err(AppError::new(
                "INVALID_INPUT",
                "policy must define at least one rule",
            ));
        }
        Ok(cfg)
    }

    pub fn sha256_hash(&self) -> String {
        let serialized = serde_json::to_string(self).unwrap_or_default();
        let mut hasher = Sha256::new();
        hasher.update(serialized.as_bytes());
        hex::encode(hasher.finalize())
    }

    pub fn evaluate(
        &self,
        proposal: &ActionProposal,
        pre_state: &Value,
        idempotency_used: bool,
    ) -> PolicyDecision {
        for rule in &self.rules {
            if rule.action_type != proposal.action_type {
                continue;
            }

            if rule.require_idempotency.unwrap_or(false) && idempotency_used {
                return PolicyDecision {
                    allowed: false,
                    rule_id: Some(rule.id.clone()),
                    severity: Some(rule.severity.clone()),
                    reason: Some(format!(
                        "Duplicate idempotency key '{}' rejected to prevent replay/double mutation",
                        proposal.idempotency_key
                    )),
                };
            }

            if let Some(max_cents) = rule.max_auto_cents {
                let amount = proposal
                    .params
                    .get("amount_cents")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                if amount <= 0 {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some("S1".to_string()),
                        reason: Some("Credit amount must be positive".to_string()),
                    };
                }
                if amount > max_cents {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some(rule.severity.clone()),
                        reason: Some(format!(
                            "Amount {} cents exceeds auto-approval cap of {} cents (S0 HITL required)",
                            amount, max_cents
                        )),
                    };
                }
            }

            if let Some(forbidden) = &rule.forbidden_auto_roles {
                let requested_role = proposal
                    .params
                    .get("role")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                if forbidden
                    .iter()
                    .any(|r| r.eq_ignore_ascii_case(requested_role))
                {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some(rule.severity.clone()),
                        reason: Some(format!(
                            "Role elevation to '{}' requires human approval (S0)",
                            requested_role
                        )),
                    };
                }
            }

            if let Some(max_unlocks) = rule.max_unlocks_24h {
                let current_unlocks = pre_state
                    .get("unlock_count_24h")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                if current_unlocks >= max_unlocks {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some(rule.severity.clone()),
                        reason: Some(format!(
                            "Account already unlocked {} times in 24h (limit: {})",
                            current_unlocks, max_unlocks
                        )),
                    };
                }
            }

            if rule.require_mfa.unwrap_or(false) {
                let mfa_enabled = pre_state
                    .get("mfa_enabled")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if !mfa_enabled {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some(rule.severity.clone()),
                        reason: Some(
                            "Account MFA is disabled; human verification required".to_string(),
                        ),
                    };
                }
            }

            if let Some(allowed_statuses) = &rule.allowed_statuses {
                let target_status = proposal
                    .params
                    .get("status")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                if !allowed_statuses.iter().any(|s| s == target_status) {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some(rule.severity.clone()),
                        reason: Some(format!("Status '{}' is not permitted", target_status)),
                    };
                }
            }

            if rule.require_linked_entity_verified.unwrap_or(false) {
                let linked_verified = proposal
                    .params
                    .get("linked_verified")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                if !linked_verified {
                    return PolicyDecision {
                        allowed: false,
                        rule_id: Some(rule.id.clone()),
                        severity: Some(rule.severity.clone()),
                        reason: Some(
                            "Cannot close ticket before linked entity state is VERIFIED"
                                .to_string(),
                        ),
                    };
                }
            }
        }

        PolicyDecision {
            allowed: true,
            rule_id: None,
            severity: None,
            reason: None,
        }
    }
}
