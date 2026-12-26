use crate::models::AppError;
use crate::redact::redact_json;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Deserialize)]
pub struct RestTargetRequest {
    pub action_url: String,
    pub readback_url: String,
    pub method: Option<String>,
    pub payload_json: Value,
    pub expected_fields_json: Value,
    pub auth_bearer: Option<String>,
    pub headers: Option<HashMap<String, String>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RestFieldMismatch {
    pub field: String,
    pub expected: Value,
    pub actual: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct RestTargetResult {
    pub verdict: String,
    pub action_url: String,
    pub readback_url: String,
    pub action_status: u16,
    pub action_body_preview: String,
    pub readback_status: u16,
    pub expected_state: Value,
    pub actual_state: Value,
    pub mismatches: Vec<RestFieldMismatch>,
    pub action_latency_ms: i64,
    pub readback_latency_ms: i64,
    pub total_latency_ms: i64,
    pub receipt_hash: String,
    pub timestamp: String,
}

/// Validates that a target URL uses http:// or https:// only.
pub fn validate_http_url(url: &str, label: &str) -> Result<String, AppError> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err(AppError::new(
            "INVALID_URL",
            format!("{} cannot be empty", label),
        ));
    }
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err(AppError::new(
            "INVALID_URL",
            format!("{} must start with http:// or https://", label),
        ));
    }
    Ok(trimmed.to_string())
}

/// Compares every key in `expected` against `actual` JSON read-back.
pub fn compare_expected_vs_actual(expected: &Value, actual: &Value) -> Vec<RestFieldMismatch> {
    let mut mismatches = Vec::new();
    if let Some(exp_map) = expected.as_object() {
        for (key, exp_val) in exp_map {
            let act_val = actual.get(key).cloned().unwrap_or(Value::Null);
            if &act_val != exp_val {
                mismatches.push(RestFieldMismatch {
                    field: key.clone(),
                    expected: exp_val.clone(),
                    actual: act_val,
                });
            }
        }
    }
    mismatches
}

fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

/// Executes a real staging REST action followed by an independent HTTP GET read-back.
pub async fn execute_rest_target(req: RestTargetRequest) -> Result<RestTargetResult, AppError> {
    let action_url = validate_http_url(&req.action_url, "action_url")?;
    let readback_url = validate_http_url(&req.readback_url, "readback_url")?;
    let method_str = req
        .method
        .as_deref()
        .unwrap_or("POST")
        .trim()
        .to_ascii_uppercase();

    let method = match method_str.as_str() {
        "POST" => reqwest::Method::POST,
        "PUT" => reqwest::Method::PUT,
        "PATCH" => reqwest::Method::PATCH,
        other => {
            return Err(AppError::new(
                "INVALID_METHOD",
                format!(
                    "Unsupported action method '{}' (use POST, PUT, or PATCH)",
                    other
                ),
            ));
        }
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(12))
        .build()
        .map_err(|e| AppError::new("HTTP_ERROR", e.to_string()))?;

    let total_start = Instant::now();

    // Step 1: Execute action request
    let action_start = Instant::now();
    let mut action_builder = client.request(method, &action_url).json(&req.payload_json);
    if let Some(token) = req
        .auth_bearer
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        action_builder = action_builder.bearer_auth(token);
    }
    if let Some(extra_headers) = &req.headers {
        for (k, v) in extra_headers {
            if let (Ok(name), Ok(val)) = (
                reqwest::header::HeaderName::from_bytes(k.trim().as_bytes()),
                reqwest::header::HeaderValue::from_str(v.trim()),
            ) {
                action_builder = action_builder.header(name, val);
            }
        }
    }

    let (action_status, action_body_preview) = match action_builder.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let text = resp.text().await.unwrap_or_default();
            let preview: String = text.chars().take(600).collect();
            (status, preview)
        }
        Err(err) => (0, format!("Transport error: {}", err)),
    };
    let action_latency_ms = action_start.elapsed().as_millis() as i64;

    // Step 2: Independent ground-truth HTTP GET read-back (never trust action response alone)
    let readback_start = Instant::now();
    let mut rb_builder = client.get(&readback_url);
    if let Some(token) = req
        .auth_bearer
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        rb_builder = rb_builder.bearer_auth(token);
    }
    if let Some(extra_headers) = &req.headers {
        for (k, v) in extra_headers {
            if let (Ok(name), Ok(val)) = (
                reqwest::header::HeaderName::from_bytes(k.trim().as_bytes()),
                reqwest::header::HeaderValue::from_str(v.trim()),
            ) {
                rb_builder = rb_builder.header(name, val);
            }
        }
    }

    let (readback_status, actual_state) = match rb_builder.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let text = resp.text().await.unwrap_or_default();
            let parsed = serde_json::from_str::<Value>(&text).unwrap_or_else(
                |_| json!({ "_raw_non_json": text.chars().take(400).collect::<String>() }),
            );
            (status, redact_json(&parsed))
        }
        Err(err) => (0, json!({ "_transport_error": err.to_string() })),
    };
    let readback_latency_ms = readback_start.elapsed().as_millis() as i64;
    let total_latency_ms = total_start.elapsed().as_millis() as i64;

    // Step 3: Deterministic field-by-field comparison
    let mismatches = compare_expected_vs_actual(&req.expected_fields_json, &actual_state);
    let readback_ok = (200..300).contains(&readback_status);
    let verdict = if readback_ok && mismatches.is_empty() {
        "VERIFIED".to_string()
    } else {
        "SILENT_SUCCESS_BLOCKED".to_string()
    };

    let timestamp = Utc::now().to_rfc3339();
    let receipt_payload = json!({
        "timestamp": timestamp,
        "action_url": action_url,
        "readback_url": readback_url,
        "action_status": action_status,
        "readback_status": readback_status,
        "verdict": verdict,
        "expected": req.expected_fields_json,
        "actual": actual_state,
        "mismatches": mismatches.len()
    });
    let receipt_hash = sha256_hex(&receipt_payload.to_string());

    Ok(RestTargetResult {
        verdict,
        action_url,
        readback_url,
        action_status,
        action_body_preview,
        readback_status,
        expected_state: req.expected_fields_json,
        actual_state,
        mismatches,
        action_latency_ms,
        readback_latency_ms,
        total_latency_ms,
        receipt_hash,
        timestamp,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_http_urls_only() {
        assert!(validate_http_url("https://api.example.com/action", "action").is_ok());
        assert!(validate_http_url("http://127.0.0.1:8080/state", "readback").is_ok());
        assert!(validate_http_url("file:///etc/passwd", "action").is_err());
        assert!(validate_http_url("", "action").is_err());
    }

    #[test]
    fn compares_expected_fields_against_actual_json() {
        let expected = json!({ "status": "canceled", "refunded_cents": 2500 });
        let actual_ok = json!({ "status": "canceled", "refunded_cents": 2500, "extra": true });
        assert!(compare_expected_vs_actual(&expected, &actual_ok).is_empty());

        let actual_bad = json!({ "status": "active", "refunded_cents": 0 });
        let mm = compare_expected_vs_actual(&expected, &actual_bad);
        assert_eq!(mm.len(), 2);
        assert_eq!(mm[0].field, "refunded_cents");
        assert_eq!(mm[1].field, "status");
    }
}
