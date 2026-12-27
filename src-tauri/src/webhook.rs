use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

/// Pure RFC 2104 HMAC-SHA256 returning raw 32-byte digest (zero extra dependencies).
pub fn hmac_sha256_bytes(secret: &[u8], message: &[u8]) -> [u8; 32] {
    const BLOCK_SIZE: usize = 64;
    let mut key_block = [0u8; BLOCK_SIZE];
    if secret.len() > BLOCK_SIZE {
        let hashed = Sha256::digest(secret);
        key_block[..hashed.len()].copy_from_slice(&hashed);
    } else {
        key_block[..secret.len()].copy_from_slice(secret);
    }

    let mut o_key_pad = [0x5cu8; BLOCK_SIZE];
    let mut i_key_pad = [0x36u8; BLOCK_SIZE];
    for i in 0..BLOCK_SIZE {
        o_key_pad[i] ^= key_block[i];
        i_key_pad[i] ^= key_block[i];
    }

    let mut inner = Sha256::new();
    inner.update(i_key_pad);
    inner.update(message);
    let inner_hash = inner.finalize();

    let mut outer = Sha256::new();
    outer.update(o_key_pad);
    outer.update(inner_hash);
    let mut out = [0u8; 32];
    out.copy_from_slice(&outer.finalize());
    out
}

/// Pure RFC 2104 HMAC-SHA256 implementation using existing `sha2` crate (zero extra dependencies).
pub fn hmac_sha256_hex(secret: &[u8], message: &[u8]) -> String {
    hex::encode(hmac_sha256_bytes(secret, message))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookConfig {
    pub enabled: bool,
    pub url: String,
    #[serde(default)]
    pub has_secret: bool,
    #[serde(default)]
    pub events: Vec<String>,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredWebhookConfig {
    pub enabled: bool,
    pub url: String,
    pub secret: Option<String>,
    pub events: Vec<String>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookConfigInput {
    pub enabled: bool,
    pub url: String,
    #[serde(default)]
    pub secret: Option<String>,
    #[serde(default)]
    pub events: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookDeliveryResult {
    pub ok: bool,
    pub status_code: Option<u16>,
    pub latency_ms: u64,
    pub signature: String,
    pub message: String,
}

fn config_path(app_dir: &Path) -> PathBuf {
    app_dir.join("webhook.json")
}

fn load_stored(app_dir: &Path) -> StoredWebhookConfig {
    let raw = fs::read_to_string(config_path(app_dir)).unwrap_or_default();
    serde_json::from_str(&raw).unwrap_or(StoredWebhookConfig {
        enabled: false,
        url: String::new(),
        secret: None,
        events: vec![
            "VERIFIED".into(),
            "HITL_APPROVED".into(),
            "HITL_REJECTED".into(),
            "S0_BLOCKED".into(),
        ],
        updated_at: chrono::Utc::now().to_rfc3339(),
    })
}

pub fn get_config(app_dir: &Path) -> WebhookConfig {
    let s = load_stored(app_dir);
    WebhookConfig {
        enabled: s.enabled,
        url: s.url,
        has_secret: s
            .secret
            .as_deref()
            .map(|x| !x.trim().is_empty())
            .unwrap_or(false),
        events: s.events,
        updated_at: s.updated_at,
    }
}

pub fn save_config(app_dir: &Path, input: WebhookConfigInput) -> Result<WebhookConfig, String> {
    let url = input.url.trim().to_string();
    if input.enabled && !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("Webhook URL must start with http:// or https://".into());
    }
    let existing = load_stored(app_dir);
    let final_secret = match input.secret {
        Some(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
        _ => existing.secret,
    };
    let events = if input.events.is_empty() {
        vec![
            "VERIFIED".into(),
            "HITL_APPROVED".into(),
            "HITL_REJECTED".into(),
            "S0_BLOCKED".into(),
        ]
    } else {
        input.events
    };
    let stored = StoredWebhookConfig {
        enabled: input.enabled,
        url,
        secret: final_secret,
        events,
        updated_at: chrono::Utc::now().to_rfc3339(),
    };
    fs::create_dir_all(app_dir).map_err(|e| e.to_string())?;
    let data = serde_json::to_string_pretty(&stored).map_err(|e| e.to_string())?;
    fs::write(config_path(app_dir), data).map_err(|e| e.to_string())?;
    Ok(get_config(app_dir))
}

pub async fn dispatch_event(
    app_dir: &Path,
    event_type: &str,
    payload: &Value,
    force: bool,
) -> WebhookDeliveryResult {
    let started = Instant::now();
    let cfg = load_stored(app_dir);
    if !force && (!cfg.enabled || cfg.url.trim().is_empty()) {
        return WebhookDeliveryResult {
            ok: false,
            status_code: None,
            latency_ms: 0,
            signature: String::new(),
            message: "Webhook disabled or URL not configured".into(),
        };
    }
    if !(cfg.url.starts_with("http://") || cfg.url.starts_with("https://")) {
        return WebhookDeliveryResult {
            ok: false,
            status_code: None,
            latency_ms: 0,
            signature: String::new(),
            message: "Webhook URL must start with http:// or https://".into(),
        };
    }

    let body_value = json!({
        "event": event_type,
        "timestamp_utc": chrono::Utc::now().to_rfc3339(),
        "source": "invariagate",
        "data": payload
    });
    let body_bytes = body_value.to_string();
    let secret = cfg.secret.unwrap_or_default();
    let sig = format!(
        "sha256={}",
        hmac_sha256_hex(secret.as_bytes(), body_bytes.as_bytes())
    );

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return WebhookDeliveryResult {
                ok: false,
                status_code: None,
                latency_ms: started.elapsed().as_millis() as u64,
                signature: sig,
                message: e.to_string(),
            };
        }
    };

    match client
        .post(&cfg.url)
        .header("Content-Type", "application/json")
        .header("X-InvariaGate-Event", event_type)
        .header("X-InvariaGate-Signature", &sig)
        .body(body_bytes)
        .send()
        .await
    {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let latency_ms = started.elapsed().as_millis() as u64;
            let ok = (200..300).contains(&status);
            WebhookDeliveryResult {
                ok,
                status_code: Some(status),
                latency_ms,
                signature: sig,
                message: format!("Webhook HTTP {} in {}ms", status, latency_ms),
            }
        }
        Err(e) => {
            let latency_ms = started.elapsed().as_millis() as u64;
            WebhookDeliveryResult {
                ok: false,
                status_code: None,
                latency_ms,
                signature: sig,
                message: format!("Webhook delivery failed: {}", e),
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hmac_sha256_matches_rfc_4231_vector() {
        // RFC 4231 Test Case 2: key = "Jefe", data = "what do ya want for nothing?"
        let mac = hmac_sha256_hex(b"Jefe", b"what do ya want for nothing?");
        assert_eq!(
            mac,
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
    }

    #[test]
    fn masks_secret_and_persists_config() {
        let dir = tempfile::tempdir().unwrap();
        let saved = save_config(
            dir.path(),
            WebhookConfigInput {
                enabled: true,
                url: "https://hooks.example.com/invariagate".into(),
                secret: Some("whsec_topsecret".into()),
                events: vec!["VERIFIED".into()],
            },
        )
        .unwrap();
        assert!(saved.enabled);
        assert!(saved.has_secret);
        let serialized = serde_json::to_string(&saved).unwrap();
        assert!(!serialized.contains("whsec_topsecret"));
    }
}
