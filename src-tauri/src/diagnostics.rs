use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use uuid::Uuid;

const CONFIG_FILE: &str = "diagnostics_config.json";

/// Consent-first diagnostics configuration (OFF by default).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticsConfig {
    pub opt_in: bool,
    pub endpoint_url: String,
    pub install_id: String,
}

impl Default for DiagnosticsConfig {
    fn default() -> Self {
        Self {
            opt_in: false,
            endpoint_url: String::new(),
            install_id: format!("inst_{}", Uuid::new_v4().simple()),
        }
    }
}

/// Strict allow-list failure report payload.
/// Structurally excludes prompts, emails, customer names, API keys, and company DB rows.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct RedactedFailureReport {
    pub install_id: String,
    pub app_version: String,
    pub os: String,
    pub runtime: String,
    pub failed_step_tool: String,
    pub status: String,
    pub error_code: String,
    pub policy_rule_id: Option<String>,
    pub latency_ms: u64,
    pub timestamp_utc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SendReportResult {
    pub sent: bool,
    pub http_status: Option<u16>,
    pub message: String,
}

fn config_path(data_dir: &Path) -> PathBuf {
    data_dir.join(CONFIG_FILE)
}

pub fn load_config(data_dir: &Path) -> DiagnosticsConfig {
    let path = config_path(data_dir);
    if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(cfg) = serde_json::from_str::<DiagnosticsConfig>(&raw) {
            return cfg;
        }
    }
    DiagnosticsConfig::default()
}

pub fn save_config(
    data_dir: &Path,
    opt_in: bool,
    endpoint_url: &str,
) -> Result<DiagnosticsConfig, String> {
    let trimmed = endpoint_url.trim();
    if !trimmed.is_empty() && !is_allowed_endpoint(trimmed) {
        return Err(
            "Diagnostics endpoint must use HTTPS (or http://127.0.0.1 / localhost for local testing)."
                .to_string(),
        );
    }

    let mut cfg = load_config(data_dir);
    cfg.opt_in = opt_in;
    cfg.endpoint_url = trimmed.to_string();

    fs::create_dir_all(data_dir).map_err(|e| format!("Failed to create data dir: {}", e))?;
    let bytes = serde_json::to_vec_pretty(&cfg)
        .map_err(|e| format!("Failed to serialize diagnostics config: {}", e))?;
    fs::write(config_path(data_dir), bytes)
        .map_err(|e| format!("Failed to save diagnostics config: {}", e))?;
    Ok(cfg)
}

fn is_allowed_endpoint(url: &str) -> bool {
    let lower = url.to_lowercase();
    lower.starts_with("https://")
        || lower.starts_with("http://127.0.0.1")
        || lower.starts_with("http://localhost")
}

/// Sanitize an error code token to alphanumeric + `_` / `-` only (no free-text leakage).
fn sanitize_code(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-' || *c == '.')
        .take(48)
        .collect();
    if cleaned.is_empty() {
        "UNKNOWN".to_string()
    } else {
        cleaned
    }
}

/// Build a strictly redacted failure report from the latest failing/waiting TrajectDB record,
/// or a clean diagnostic snapshot if no failing record exists yet.
pub fn preview_failure_report(data_dir: &Path) -> RedactedFailureReport {
    let cfg = load_config(data_dir);
    let summaries = crate::traject_db::list_trajectories(data_dir, 20);
    let target = summaries
        .iter()
        .find(|s| s.status == "failed" || s.status == "error" || s.status == "waiting")
        .or_else(|| summaries.first());

    let (runtime, failed_step_tool, status, error_code, policy_rule_id, latency_ms) =
        if let Some(summary) = target {
            let mut tool = "none".to_string();
            let mut err_code = sanitize_code(&summary.status.to_uppercase());
            let mut lat = 0u64;
            if let Some(rec) = crate::traject_db::get_trajectory(data_dir, &summary.trajectory_id) {
                if let Some(step) = rec
                    .steps
                    .iter()
                    .rev()
                    .find(|s| s.status != "ok" && s.status != "succeeded")
                    .or_else(|| rec.steps.last())
                {
                    tool = sanitize_code(step.tool_name.as_deref().unwrap_or("none"));
                    err_code = sanitize_code(&step.status.to_uppercase());
                    lat = step.latency_ms;
                }
            }
            (
                sanitize_code(&summary.runtime),
                tool,
                sanitize_code(&summary.status),
                err_code,
                None,
                lat,
            )
        } else {
            (
                "invariagate_native".to_string(),
                "none".to_string(),
                "no_failures".to_string(),
                "NONE".to_string(),
                None,
                0,
            )
        };

    RedactedFailureReport {
        install_id: cfg.install_id,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        os: std::env::consts::OS.to_string(),
        runtime,
        failed_step_tool,
        status,
        error_code,
        policy_rule_id,
        latency_ms,
        timestamp_utc: Utc::now().to_rfc3339(),
    }
}

pub async fn send_failure_report(data_dir: &Path) -> Result<SendReportResult, String> {
    let cfg = load_config(data_dir);
    if !cfg.opt_in {
        return Ok(SendReportResult {
            sent: false,
            http_status: None,
            message: "Diagnostics opt-in is OFF. Nothing was sent.".to_string(),
        });
    }
    let endpoint = cfg.endpoint_url.trim();
    if endpoint.is_empty() {
        return Err("Configure an HTTPS diagnostics endpoint URL before sending.".to_string());
    }
    if !is_allowed_endpoint(endpoint) {
        return Err("Diagnostics endpoint must use HTTPS (or loopback for testing).".to_string());
    }

    let report = preview_failure_report(data_dir);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let resp = client
        .post(endpoint)
        .json(&report)
        .send()
        .await
        .map_err(|e| format!("Failed to send redacted failure report: {}", e))?;
    let code = resp.status().as_u16();
    let ok = resp.status().is_success();
    Ok(SendReportResult {
        sent: ok,
        http_status: Some(code),
        message: if ok {
            format!("Redacted failure report accepted (HTTP {}).", code)
        } else {
            format!("Endpoint returned HTTP {}.", code)
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn defaults_to_opt_in_false() {
        let dir = tempdir().unwrap();
        let cfg = load_config(dir.path());
        assert!(!cfg.opt_in);
        assert!(cfg.install_id.starts_with("inst_"));
    }

    #[test]
    fn rejects_insecure_remote_endpoint() {
        let dir = tempdir().unwrap();
        let err = save_config(dir.path(), true, "http://example.com/ingest").unwrap_err();
        assert!(err.contains("HTTPS"));
        assert!(save_config(dir.path(), true, "http://127.0.0.1:9999/v1/failure-reports").is_ok());
    }

    #[test]
    fn allow_list_excludes_sensitive_fields_and_sanitizes_codes() {
        let dir = tempdir().unwrap();
        let report = preview_failure_report(dir.path());
        let json = serde_json::to_value(&report).unwrap();
        let obj = json.as_object().unwrap();
        for forbidden in ["email", "prompt", "api_key", "token", "message", "password"] {
            assert!(
                !obj.contains_key(forbidden),
                "unexpected key: {}",
                forbidden
            );
        }
        assert_eq!(
            sanitize_code("secret@acme.com / key=123!"),
            "secretacme.comkey123"
        );
    }

    #[tokio::test]
    async fn refuses_to_send_when_opt_in_is_off() {
        let dir = tempdir().unwrap();
        let res = send_failure_report(dir.path()).await.unwrap();
        assert!(!res.sent);
        assert!(res.message.contains("OFF"));
    }
}
