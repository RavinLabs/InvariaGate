use crate::webhook;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use std::time::Duration;

const REPLY_CHANNELS_FILE: &str = "reply_channels.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReplyChannelKind {
    Webhook,
    Zendesk,
    Intercom,
    Slack,
    EmailApi,
    InApp,
}

impl ReplyChannelKind {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Webhook => "webhook",
            Self::Zendesk => "zendesk",
            Self::Intercom => "intercom",
            Self::Slack => "slack",
            Self::EmailApi => "email_api",
            Self::InApp => "in_app",
        }
    }

    pub fn from_hint(raw: &str) -> Option<Self> {
        match raw.trim().to_lowercase().as_str() {
            "webhook" | "api" | "http" | "rest" => Some(Self::Webhook),
            "zendesk" => Some(Self::Zendesk),
            "intercom" => Some(Self::Intercom),
            "slack" => Some(Self::Slack),
            "email" | "email_api" | "smtp" | "resend" | "sendgrid" => Some(Self::EmailApi),
            "in_app" | "inapp" | "internal" | "local" => Some(Self::InApp),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyChannelsConfig {
    #[serde(default)]
    pub zendesk_subdomain: String,
    #[serde(default)]
    pub zendesk_email: String,
    #[serde(default)]
    pub zendesk_api_token: String,
    #[serde(default)]
    pub intercom_access_token: String,
    #[serde(default)]
    pub slack_webhook_url: String,
    #[serde(default)]
    pub email_api_url: String,
    #[serde(default)]
    pub email_api_key: String,
    #[serde(default)]
    pub email_from: String,
    #[serde(default)]
    pub updated_at: String,
}

impl Default for ReplyChannelsConfig {
    fn default() -> Self {
        Self {
            zendesk_subdomain: String::new(),
            zendesk_email: String::new(),
            zendesk_api_token: String::new(),
            intercom_access_token: String::new(),
            slack_webhook_url: String::new(),
            email_api_url: String::new(),
            email_api_key: String::new(),
            email_from: String::new(),
            updated_at: Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyChannelStatus {
    pub channel: String,
    pub configured: bool,
    pub mode: String,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GroundedReplyFacts {
    pub trace_id: String,
    #[serde(default)]
    pub domain: Option<String>,
    #[serde(default)]
    pub action_type: Option<String>,
    #[serde(default)]
    pub target_id: Option<String>,
    pub verdict: String,
    pub summary: String,
    pub receipt_hash: String,
    #[serde(default)]
    pub reviewer_note: Option<String>,
    #[serde(default)]
    pub source_channel: Option<String>,
    #[serde(default)]
    pub recipient: Option<String>,
    #[serde(default)]
    pub thread_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyDispatchRequest {
    pub facts: GroundedReplyFacts,
    #[serde(default)]
    pub preferred_channel: Option<String>,
    #[serde(default)]
    pub custom_message: Option<String>,
    #[serde(default)]
    pub use_llm_draft: bool,
    #[serde(default)]
    pub event_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyDispatchResult {
    pub channel_used: String,
    pub draft_source: String,
    pub message: String,
    pub message_sha256: String,
    pub delivery_ok: bool,
    pub status_code: Option<u16>,
    pub detail: String,
    pub dispatched_at_utc: String,
}

pub fn sha256_hex(input: &str) -> String {
    let mut h = Sha256::new();
    h.update(input.as_bytes());
    hex::encode(h.finalize())
}

pub fn load_channels_config(data_dir: &Path) -> ReplyChannelsConfig {
    let path = data_dir.join(REPLY_CHANNELS_FILE);
    let mut cfg: ReplyChannelsConfig = fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    // Also pick up optional environment variables for headless server/VPC deployments
    if cfg.zendesk_subdomain.is_empty() {
        cfg.zendesk_subdomain = std::env::var("ZENDESK_SUBDOMAIN").unwrap_or_default();
    }
    if cfg.zendesk_email.is_empty() {
        cfg.zendesk_email = std::env::var("ZENDESK_EMAIL").unwrap_or_default();
    }
    if cfg.zendesk_api_token.is_empty() {
        cfg.zendesk_api_token = std::env::var("ZENDESK_API_TOKEN").unwrap_or_default();
    }
    if cfg.intercom_access_token.is_empty() {
        cfg.intercom_access_token = std::env::var("INTERCOM_ACCESS_TOKEN").unwrap_or_default();
    }
    if cfg.slack_webhook_url.is_empty() {
        cfg.slack_webhook_url = std::env::var("SLACK_WEBHOOK_URL").unwrap_or_default();
    }
    if cfg.email_api_url.is_empty() {
        cfg.email_api_url = std::env::var("EMAIL_API_URL").unwrap_or_default();
    }
    if cfg.email_api_key.is_empty() {
        cfg.email_api_key = std::env::var("EMAIL_API_KEY").unwrap_or_default();
    }
    if cfg.email_from.is_empty() {
        cfg.email_from = std::env::var("EMAIL_FROM").unwrap_or_default();
    }
    cfg
}

pub fn mask_secret(s: &str) -> String {
    let t = s.trim();
    if t.is_empty() {
        return String::new();
    }
    if t.len() <= 8 {
        return "••••••••".to_string();
    }
    format!("{}...{}", &t[..4], &t[t.len() - 4..])
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyChannelsConfigMasked {
    pub zendesk_subdomain: String,
    pub zendesk_email: String,
    pub zendesk_has_token: bool,
    pub zendesk_token_hint: String,
    pub intercom_has_token: bool,
    pub intercom_token_hint: String,
    pub slack_has_webhook: bool,
    pub slack_webhook_hint: String,
    pub email_api_url: String,
    pub email_from: String,
    pub email_has_key: bool,
    pub email_key_hint: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReplyChannelsConfigInput {
    #[serde(default)]
    pub zendesk_subdomain: Option<String>,
    #[serde(default)]
    pub zendesk_email: Option<String>,
    #[serde(default)]
    pub zendesk_api_token: Option<String>,
    #[serde(default)]
    pub intercom_access_token: Option<String>,
    #[serde(default)]
    pub slack_webhook_url: Option<String>,
    #[serde(default)]
    pub email_api_url: Option<String>,
    #[serde(default)]
    pub email_api_key: Option<String>,
    #[serde(default)]
    pub email_from: Option<String>,
}

pub fn get_channels_config_masked(data_dir: &Path) -> ReplyChannelsConfigMasked {
    let cfg = load_channels_config(data_dir);
    ReplyChannelsConfigMasked {
        zendesk_subdomain: cfg.zendesk_subdomain,
        zendesk_email: cfg.zendesk_email,
        zendesk_has_token: !cfg.zendesk_api_token.trim().is_empty(),
        zendesk_token_hint: mask_secret(&cfg.zendesk_api_token),
        intercom_has_token: !cfg.intercom_access_token.trim().is_empty(),
        intercom_token_hint: mask_secret(&cfg.intercom_access_token),
        slack_has_webhook: !cfg.slack_webhook_url.trim().is_empty(),
        slack_webhook_hint: mask_secret(&cfg.slack_webhook_url),
        email_api_url: cfg.email_api_url,
        email_from: cfg.email_from,
        email_has_key: !cfg.email_api_key.trim().is_empty(),
        email_key_hint: mask_secret(&cfg.email_api_key),
        updated_at: cfg.updated_at,
    }
}

pub fn save_channels_config(
    data_dir: &Path,
    input: ReplyChannelsConfigInput,
) -> Result<ReplyChannelsConfigMasked, String> {
    let path = data_dir.join(REPLY_CHANNELS_FILE);
    let mut cfg: ReplyChannelsConfig = fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default();

    if let Some(v) = input.zendesk_subdomain {
        cfg.zendesk_subdomain = v.trim().to_string();
    }
    if let Some(v) = input.zendesk_email {
        cfg.zendesk_email = v.trim().to_string();
    }
    if let Some(v) = input.zendesk_api_token {
        if !v.trim().is_empty() {
            cfg.zendesk_api_token = v.trim().to_string();
        }
    }
    if let Some(v) = input.intercom_access_token {
        if !v.trim().is_empty() {
            cfg.intercom_access_token = v.trim().to_string();
        }
    }
    if let Some(v) = input.slack_webhook_url {
        if !v.trim().is_empty() {
            cfg.slack_webhook_url = v.trim().to_string();
        }
    }
    if let Some(v) = input.email_api_url {
        cfg.email_api_url = v.trim().to_string();
    }
    if let Some(v) = input.email_from {
        cfg.email_from = v.trim().to_string();
    }
    if let Some(v) = input.email_api_key {
        if !v.trim().is_empty() {
            cfg.email_api_key = v.trim().to_string();
        }
    }
    cfg.updated_at = Utc::now().to_rfc3339();

    fs::create_dir_all(data_dir).map_err(|e| format!("failed to create data dir: {}", e))?;
    let serialized = serde_json::to_string_pretty(&cfg)
        .map_err(|e| format!("failed to serialize channels config: {}", e))?;
    fs::write(&path, serialized).map_err(|e| format!("failed to write channels config: {}", e))?;
    Ok(get_channels_config_masked(data_dir))
}

pub fn list_channel_statuses(data_dir: &Path) -> Vec<ReplyChannelStatus> {
    let cfg = load_channels_config(data_dir);
    let wh = webhook::get_config(data_dir);
    vec![
        ReplyChannelStatus {
            channel: "webhook".into(),
            configured: wh.enabled && !wh.url.trim().is_empty(),
            mode: "HMAC-SHA256 POST".into(),
            note: if wh.enabled && !wh.url.trim().is_empty() {
                "Configured in Settings -> Webhooks".into()
            } else {
                "Set URL & enable in Settings -> Webhooks".into()
            },
        },
        ReplyChannelStatus {
            channel: "zendesk".into(),
            configured: !cfg.zendesk_subdomain.is_empty()
                && !cfg.zendesk_email.is_empty()
                && !cfg.zendesk_api_token.is_empty(),
            mode: "Direct REST PUT".into(),
            note: "Uses ZENDESK_SUBDOMAIN, ZENDESK_EMAIL, ZENDESK_API_TOKEN".into(),
        },
        ReplyChannelStatus {
            channel: "intercom".into(),
            configured: !cfg.intercom_access_token.is_empty(),
            mode: "Direct REST POST".into(),
            note: "Uses INTERCOM_ACCESS_TOKEN".into(),
        },
        ReplyChannelStatus {
            channel: "slack".into(),
            configured: !cfg.slack_webhook_url.is_empty(),
            mode: "Incoming Webhook".into(),
            note: "Uses SLACK_WEBHOOK_URL".into(),
        },
        ReplyChannelStatus {
            channel: "email_api".into(),
            configured: !cfg.email_api_url.is_empty() && !cfg.email_api_key.is_empty(),
            mode: "HTTPS Email Relay".into(),
            note: "Uses EMAIL_API_URL, EMAIL_API_KEY, EMAIL_FROM (Resend/SendGrid/custom)".into(),
        },
        ReplyChannelStatus {
            channel: "in_app".into(),
            configured: true,
            mode: "Local SQLite Ledger".into(),
            note: "Always available offline in Case History closing_reports".into(),
        },
    ]
}

/// Choose the reply channel based on explicit preference, incoming origin channel,
/// or configured webhook fallback. Guarantees any B2B domain replies on the right pipe.
pub fn resolve_channel(
    preferred: Option<&str>,
    source_channel: Option<&str>,
    webhook_configured: bool,
) -> ReplyChannelKind {
    if let Some(pref) = preferred.and_then(ReplyChannelKind::from_hint) {
        return pref;
    }
    if let Some(src) = source_channel.and_then(ReplyChannelKind::from_hint) {
        return src;
    }
    if webhook_configured {
        ReplyChannelKind::Webhook
    } else {
        ReplyChannelKind::InApp
    }
}

/// Deterministic, domain-agnostic message strictly built from Rust-verified facts.
pub fn build_verified_deterministic_reply(facts: &GroundedReplyFacts) -> String {
    let short_hash = if facts.receipt_hash.len() >= 10 {
        &facts.receipt_hash[..10]
    } else {
        &facts.receipt_hash
    };
    let domain = facts.domain.as_deref().unwrap_or("operations");
    let target = facts.target_id.as_deref().unwrap_or(&facts.trace_id);
    let action = facts.action_type.as_deref().unwrap_or("action");

    let base = match facts.verdict.to_uppercase().as_str() {
        "VERIFIED" => format!(
            "Update ({}): {} on {} is completed and verified against live records. Reference receipt: #{}.",
            domain, action, target, short_hash
        ),
        "HITL_APPROVED" => format!(
            "Update ({}): {} on {} has been reviewed, approved, and applied to live records. Reference receipt: #{}.",
            domain, action, target, short_hash
        ),
        "HITL_REJECTED" => format!(
            "Update ({}): {} on {} was reviewed and declined under policy controls. No change was applied. Reference receipt: #{}.",
            domain, action, target, short_hash
        ),
        _ => format!(
            "Update ({}): {} on {} is currently held for review ({}) before final execution. Reference receipt: #{}.",
            domain, action, target, facts.verdict, short_hash
        ),
    };

    match facts
        .reviewer_note
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        Some(note) => format!("{} Note: {}", base, note),
        None => base,
    }
}

/// Ensures an LLM-polished reply preserves the verified receipt hash prefix.
pub fn llm_reply_preserves_facts(candidate: &str, receipt_hash: &str) -> bool {
    let trimmed = candidate.trim();
    if trimmed.is_empty() || trimmed.len() > 1500 {
        return false;
    }
    let short_hash = if receipt_hash.len() >= 8 {
        &receipt_hash[..8]
    } else {
        receipt_hash
    };
    if !short_hash.is_empty() && !trimmed.contains(short_hash) {
        return false;
    }
    true
}

async fn try_llm_grounded_polish(facts: &GroundedReplyFacts) -> Result<String, String> {
    let api_key = std::env::var("NVIDIA_API_KEY").unwrap_or_default();
    if api_key.trim().is_empty() {
        return Err("NO_NVIDIA_API_KEY".into());
    }
    let model =
        std::env::var("NVIDIA_MODEL").unwrap_or_else(|_| "meta/llama-3.1-8b-instruct".to_string());
    let short_hash = if facts.receipt_hash.len() >= 10 {
        &facts.receipt_hash[..10]
    } else {
        &facts.receipt_hash
    };

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("http client error: {}", e))?;

    let prompt = format!(
        "Write one concise, polite, domain-neutral status update (max 2 sentences) based ONLY on these verified facts. \
         You MUST include the exact reference '#{}' and you MUST NOT invent any refund amount, date, or unverified claim.\n\n{}",
        short_hash,
        serde_json::to_string(facts).unwrap_or_default()
    );

    let resp = client
        .post("https://integrate.api.nvidia.com/v1/chat/completions")
        .bearer_auth(api_key)
        .json(&json!({
            "model": model,
            "temperature": 0.1,
            "max_tokens": 180,
            "messages": [
                {
                    "role": "system",
                    "content": "You draft clear, factual outbound updates from verified system receipts. Never hallucinate or alter facts."
                },
                {
                    "role": "user",
                    "content": prompt
                }
            ]
        }))
        .send()
        .await
        .map_err(|e| format!("network error: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {}", resp.status().as_u16()));
    }
    let body: Value = resp
        .json()
        .await
        .map_err(|e| format!("json parse error: {}", e))?;
    let text = body["choices"][0]["message"]["content"]
        .as_str()
        .unwrap_or("")
        .trim()
        .to_string();

    if !llm_reply_preserves_facts(&text, &facts.receipt_hash) {
        return Err("FACT_GUARD_REJECTED_LLM_DRAFT".into());
    }
    Ok(text)
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

pub async fn compose_and_dispatch(
    data_dir: &Path,
    req: &ReplyDispatchRequest,
) -> ReplyDispatchResult {
    let cfg = load_channels_config(data_dir);
    let wh_cfg = webhook::get_config(data_dir);
    let channel = resolve_channel(
        req.preferred_channel.as_deref(),
        req.facts.source_channel.as_deref(),
        wh_cfg.enabled && !wh_cfg.url.trim().is_empty(),
    );

    // 1. Draft reply: custom override > optional LLM-grounded polish > verified deterministic
    let (message, draft_source) = if let Some(custom) = req
        .custom_message
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        (custom.to_string(), "operator_custom".to_string())
    } else if req.use_llm_draft {
        match try_llm_grounded_polish(&req.facts).await {
            Ok(polished) => (polished, "llm_grounded".to_string()),
            Err(_) => (
                build_verified_deterministic_reply(&req.facts),
                "rust_verified_fallback".to_string(),
            ),
        }
    } else {
        (
            build_verified_deterministic_reply(&req.facts),
            "rust_verified_template".to_string(),
        )
    };

    let message_sha256 = sha256_hex(&message);
    let event_type = req
        .event_type
        .as_deref()
        .unwrap_or(&req.facts.verdict)
        .to_string();

    // 2. Dispatch via resolved channel (never crashes offline, honest delivery status)
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .build();

    let (delivery_ok, status_code, detail) = match channel {
        ReplyChannelKind::InApp => (
            true,
            None,
            "Recorded locally in SQLite closing_reports (offline-safe)".to_string(),
        ),
        ReplyChannelKind::Webhook => {
            let payload = json!({
                "trace_id": req.facts.trace_id,
                "verdict": req.facts.verdict,
                "domain": req.facts.domain,
                "action_type": req.facts.action_type,
                "target_id": req.facts.target_id,
                "receipt_hash": req.facts.receipt_hash,
                "reply_channel": "webhook",
                "draft_source": draft_source,
                "grounded_reply": message,
                "message_sha256": message_sha256
            });
            let res = webhook::dispatch_event(data_dir, &event_type, &payload, false).await;
            (res.ok, res.status_code, res.message)
        }
        ReplyChannelKind::Slack => {
            if cfg.slack_webhook_url.trim().is_empty() {
                (false, None, "SLACK_WEBHOOK_URL not configured".to_string())
            } else if let Ok(c) = client {
                match c
                    .post(&cfg.slack_webhook_url)
                    .json(&json!({ "text": message }))
                    .send()
                    .await
                {
                    Ok(r) => (
                        r.status().is_success(),
                        Some(r.status().as_u16()),
                        format!("Slack webhook HTTP {}", r.status().as_u16()),
                    ),
                    Err(e) => (false, None, format!("Slack error: {}", e)),
                }
            } else {
                (false, None, "HTTP client init failed".to_string())
            }
        }
        ReplyChannelKind::Zendesk => {
            let ticket_id = req.facts.thread_id.as_deref().unwrap_or("");
            if cfg.zendesk_subdomain.is_empty()
                || cfg.zendesk_email.is_empty()
                || cfg.zendesk_api_token.is_empty()
                || ticket_id.is_empty()
            {
                (
                    false,
                    None,
                    "Zendesk credentials or thread_id not configured".to_string(),
                )
            } else if let Ok(c) = client {
                let url = format!(
                    "https://{}.zendesk.com/api/v2/tickets/{}.json",
                    cfg.zendesk_subdomain.trim(),
                    ticket_id.trim()
                );
                let auth = format!("{}/token:{}", cfg.zendesk_email, cfg.zendesk_api_token);
                let hdr = format!("Basic {}", base64_encode(auth.as_bytes()));
                match c
                    .put(&url)
                    .header("Authorization", hdr)
                    .json(&json!({
                        "ticket": {
                            "status": if req.facts.verdict == "VERIFIED" { "solved" } else { "open" },
                            "comment": { "body": message, "public": true }
                        }
                    }))
                    .send()
                    .await
                {
                    Ok(r) => (
                        r.status().is_success(),
                        Some(r.status().as_u16()),
                        format!("Zendesk API HTTP {}", r.status().as_u16()),
                    ),
                    Err(e) => (false, None, format!("Zendesk error: {}", e)),
                }
            } else {
                (false, None, "HTTP client init failed".to_string())
            }
        }
        ReplyChannelKind::Intercom => {
            let convo_id = req.facts.thread_id.as_deref().unwrap_or("");
            if cfg.intercom_access_token.is_empty() || convo_id.is_empty() {
                (
                    false,
                    None,
                    "INTERCOM_ACCESS_TOKEN or thread_id not configured".to_string(),
                )
            } else if let Ok(c) = client {
                let url = format!("https://api.intercom.io/conversations/{}/reply", convo_id);
                match c
                    .post(&url)
                    .bearer_auth(&cfg.intercom_access_token)
                    .json(&json!({
                        "message_type": "comment",
                        "type": "admin",
                        "body": message
                    }))
                    .send()
                    .await
                {
                    Ok(r) => (
                        r.status().is_success(),
                        Some(r.status().as_u16()),
                        format!("Intercom API HTTP {}", r.status().as_u16()),
                    ),
                    Err(e) => (false, None, format!("Intercom error: {}", e)),
                }
            } else {
                (false, None, "HTTP client init failed".to_string())
            }
        }
        ReplyChannelKind::EmailApi => {
            let to = req.facts.recipient.as_deref().unwrap_or("");
            if cfg.email_api_url.is_empty() || cfg.email_api_key.is_empty() || to.is_empty() {
                (
                    false,
                    None,
                    "EMAIL_API_URL, EMAIL_API_KEY, or recipient not configured".to_string(),
                )
            } else if let Ok(c) = client {
                match c
                    .post(&cfg.email_api_url)
                    .bearer_auth(&cfg.email_api_key)
                    .json(&json!({
                        "from": if cfg.email_from.is_empty() { "noreply@invariagate.local" } else { &cfg.email_from },
                        "to": to,
                        "subject": format!("Verified update: {}", req.facts.trace_id),
                        "text": message
                    }))
                    .send()
                    .await
                {
                    Ok(r) => (
                        r.status().is_success(),
                        Some(r.status().as_u16()),
                        format!("Email API HTTP {}", r.status().as_u16()),
                    ),
                    Err(e) => (false, None, format!("Email API error: {}", e)),
                }
            } else {
                (false, None, "HTTP client init failed".to_string())
            }
        }
    };

    ReplyDispatchResult {
        channel_used: channel.as_str().to_string(),
        draft_source,
        message,
        message_sha256,
        delivery_ok,
        status_code,
        detail,
        dispatched_at_utc: Utc::now().to_rfc3339(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_facts(verdict: &str, domain: &str) -> GroundedReplyFacts {
        GroundedReplyFacts {
            trace_id: "tr_abc123".into(),
            domain: Some(domain.into()),
            action_type: Some("credit.issue".into()),
            target_id: Some("ord_1002".into()),
            verdict: verdict.into(),
            summary: "Issued $40 duplicate-charge credit".into(),
            receipt_hash: "a1b2c3d4e5f678901234567890abcdef".into(),
            reviewer_note: None,
            source_channel: None,
            recipient: Some("ops@acme.test".into()),
            thread_id: Some("999".into()),
        }
    }

    #[test]
    fn auto_routes_reply_to_origin_or_fallback_channel() {
        assert_eq!(
            resolve_channel(None, Some("zendesk"), true),
            ReplyChannelKind::Zendesk
        );
        assert_eq!(
            resolve_channel(None, Some("slack"), true),
            ReplyChannelKind::Slack
        );
        assert_eq!(
            resolve_channel(None, Some("email"), true),
            ReplyChannelKind::EmailApi
        );
        assert_eq!(resolve_channel(None, None, true), ReplyChannelKind::Webhook);
        assert_eq!(resolve_channel(None, None, false), ReplyChannelKind::InApp);
        assert_eq!(
            resolve_channel(Some("intercom"), Some("email"), true),
            ReplyChannelKind::Intercom
        );
    }

    #[test]
    fn builds_domain_neutral_grounded_reply_with_receipt() {
        let f = sample_facts("VERIFIED", "devops");
        let msg = build_verified_deterministic_reply(&f);
        assert!(msg.contains("devops"));
        assert!(msg.contains("ord_1002"));
        assert!(msg.contains("#a1b2c3d4e5"));
    }

    #[test]
    fn fact_guard_rejects_llm_draft_missing_receipt_hash() {
        assert!(llm_reply_preserves_facts(
            "Done! Verified under ref #a1b2c3d4e5.",
            "a1b2c3d4e5f67890"
        ));
        assert!(!llm_reply_preserves_facts(
            "Done! I refunded $999 for you right away!",
            "a1b2c3d4e5f67890"
        ));
    }

    #[tokio::test]
    async fn offline_in_app_dispatch_succeeds_cleanly() {
        let dir = tempfile::tempdir().unwrap();
        let res = compose_and_dispatch(
            dir.path(),
            &ReplyDispatchRequest {
                facts: sample_facts("HITL_APPROVED", "finance"),
                preferred_channel: Some("in_app".into()),
                custom_message: None,
                use_llm_draft: false,
                event_type: Some("HITL_APPROVED".into()),
            },
        )
        .await;
        assert!(res.delivery_ok);
        assert_eq!(res.channel_used, "in_app");
        assert_eq!(res.draft_source, "rust_verified_template");
        assert_eq!(res.message_sha256.len(), 64);
    }
}
