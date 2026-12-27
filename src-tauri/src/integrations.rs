use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntegrationProfile {
    pub id: String,
    /// One of: "stripe", "zendesk", "shopify"
    pub kind: String,
    pub label: String,
    /// Subdomain (Zendesk), shop domain (Shopify), or "api.stripe.com" (Stripe)
    pub endpoint: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub has_secret: bool,
    #[serde(default)]
    pub last_status: Option<String>,
    #[serde(default)]
    pub last_latency_ms: Option<u64>,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntegrationInput {
    pub id: Option<String>,
    pub kind: String,
    pub label: String,
    pub endpoint: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub secret: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredIntegration {
    pub profile: IntegrationProfile,
    pub secret: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntegrationTestResult {
    pub ok: bool,
    pub kind: String,
    pub status_code: Option<u16>,
    pub latency_ms: u64,
    pub message: String,
    pub detail: Option<Value>,
}

fn store_path(app_dir: &Path) -> PathBuf {
    app_dir.join("integrations.json")
}

fn load_all(app_dir: &Path) -> Vec<StoredIntegration> {
    let raw = fs::read_to_string(store_path(app_dir)).unwrap_or_default();
    serde_json::from_str(&raw).unwrap_or_default()
}

fn save_all(app_dir: &Path, items: &[StoredIntegration]) -> Result<(), String> {
    fs::create_dir_all(app_dir).map_err(|e| e.to_string())?;
    let data = serde_json::to_string_pretty(items).map_err(|e| e.to_string())?;
    fs::write(store_path(app_dir), data).map_err(|e| e.to_string())
}

pub fn list_integrations(app_dir: &Path) -> Vec<IntegrationProfile> {
    load_all(app_dir).into_iter().map(|s| s.profile).collect()
}

pub fn save_integration(
    app_dir: &Path,
    input: IntegrationInput,
) -> Result<IntegrationProfile, String> {
    let kind = input.kind.trim().to_lowercase();
    if !matches!(kind.as_str(), "stripe" | "zendesk" | "shopify") {
        return Err(format!("Unsupported integration kind: {}", kind));
    }
    if input.label.trim().is_empty() {
        return Err("Integration label is required".into());
    }
    let mut items = load_all(app_dir);
    let id = input
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("int_{}", uuid::Uuid::new_v4().simple()));
    let idx = items.iter().position(|x| x.profile.id == id);
    let prev_secret = idx.and_then(|i| items[i].secret.clone());
    let final_secret = match input.secret {
        Some(s) if !s.trim().is_empty() => Some(s.trim().to_string()),
        _ => prev_secret,
    };
    let endpoint = if kind == "stripe" && input.endpoint.trim().is_empty() {
        "api.stripe.com".to_string()
    } else {
        input.endpoint.trim().to_string()
    };

    let profile = IntegrationProfile {
        id,
        kind,
        label: input.label.trim().to_string(),
        endpoint,
        email: input
            .email
            .map(|e| e.trim().to_string())
            .filter(|e| !e.is_empty()),
        has_secret: final_secret.is_some(),
        last_status: idx.and_then(|i| items[i].profile.last_status.clone()),
        last_latency_ms: idx.and_then(|i| items[i].profile.last_latency_ms),
        updated_at: chrono::Utc::now().to_rfc3339(),
    };
    let stored = StoredIntegration {
        profile: profile.clone(),
        secret: final_secret,
    };
    if let Some(i) = idx {
        items[i] = stored;
    } else {
        items.push(stored);
    }
    save_all(app_dir, &items)?;
    Ok(profile)
}

pub fn delete_integration(app_dir: &Path, id: &str) -> Result<(), String> {
    let mut items = load_all(app_dir);
    items.retain(|x| x.profile.id != id);
    save_all(app_dir, &items)
}

pub async fn test_integration_by_id(app_dir: &Path, id: &str) -> IntegrationTestResult {
    let started = Instant::now();
    let mut items = load_all(app_dir);
    let Some(idx) = items.iter().position(|x| x.profile.id == id) else {
        return IntegrationTestResult {
            ok: false,
            kind: "unknown".into(),
            status_code: None,
            latency_ms: 0,
            message: format!("Integration not found: {}", id),
            detail: None,
        };
    };

    let kind = items[idx].profile.kind.clone();
    let endpoint = items[idx].profile.endpoint.clone();
    let secret = items[idx].secret.clone().unwrap_or_default();
    let email = items[idx].profile.email.clone().unwrap_or_default();

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return IntegrationTestResult {
                ok: false,
                kind,
                status_code: None,
                latency_ms: started.elapsed().as_millis() as u64,
                message: e.to_string(),
                detail: None,
            };
        }
    };

    let req = match kind.as_str() {
        "stripe" => client
            .get("https://api.stripe.com/v1/balance")
            .bearer_auth(&secret),
        "zendesk" => {
            let sub = endpoint
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches(".zendesk.com")
                .trim_end_matches('/');
            let url = format!("https://{}.zendesk.com/api/v2/users/me.json", sub);
            if !email.is_empty() {
                client
                    .get(url)
                    .basic_auth(format!("{}/token", email), Some(&secret))
            } else {
                client.get(url).bearer_auth(&secret)
            }
        }
        "shopify" => {
            let shop = endpoint
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .trim_end_matches('/');
            let host = if shop.contains(".myshopify.com") {
                shop.to_string()
            } else {
                format!("{}.myshopify.com", shop)
            };
            let url = format!("https://{}/admin/api/2024-10/shop.json", host);
            client.get(url).header("X-Shopify-Access-Token", &secret)
        }
        _ => {
            return IntegrationTestResult {
                ok: false,
                kind,
                status_code: None,
                latency_ms: 0,
                message: "Unsupported integration kind".into(),
                detail: None,
            };
        }
    };

    let result = match req.send().await {
        Ok(resp) => {
            let status = resp.status().as_u16();
            let raw = resp.text().await.unwrap_or_default();
            let latency_ms = started.elapsed().as_millis() as u64;
            let ok = (200..300).contains(&status);
            let parsed: Option<Value> = serde_json::from_str(&raw).ok();
            let summary = match (kind.as_str(), parsed.as_ref(), ok) {
                ("stripe", Some(v), true) => json!({
                    "livemode": v["livemode"],
                    "available_currencies": v["available"].as_array().map(|a| a.len()).unwrap_or(0)
                }),
                ("zendesk", Some(v), true) => json!({
                    "email": v["user"]["email"],
                    "role": v["user"]["role"]
                }),
                ("shopify", Some(v), true) => json!({
                    "shop": v["shop"]["name"],
                    "currency": v["shop"]["currency"]
                }),
                _ => json!({ "status": status }),
            };
            IntegrationTestResult {
                ok,
                kind: kind.clone(),
                status_code: Some(status),
                latency_ms,
                message: format!(
                    "{} HTTP {} in {}ms",
                    kind.to_uppercase(),
                    status,
                    latency_ms
                ),
                detail: Some(summary),
            }
        }
        Err(e) => IntegrationTestResult {
            ok: false,
            kind: kind.clone(),
            status_code: None,
            latency_ms: started.elapsed().as_millis() as u64,
            message: format!("{} request failed: {}", kind.to_uppercase(), e),
            detail: None,
        },
    };

    items[idx].profile.last_status = Some(if result.ok {
        "connected".into()
    } else {
        "error".into()
    });
    items[idx].profile.last_latency_ms = Some(result.latency_ms);
    items[idx].profile.updated_at = chrono::Utc::now().to_rfc3339();
    let _ = save_all(app_dir, &items);
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_masks_and_lists_integrations() {
        let dir = tempfile::tempdir().unwrap();
        let saved = save_integration(
            dir.path(),
            IntegrationInput {
                id: None,
                kind: "stripe".into(),
                label: "Stripe Test".into(),
                endpoint: "".into(),
                email: None,
                secret: Some("sk_test_secretvalue".into()),
            },
        )
        .unwrap();
        assert_eq!(saved.endpoint, "api.stripe.com");
        assert!(saved.has_secret);
        let raw = serde_json::to_string(&list_integrations(dir.path())).unwrap();
        assert!(!raw.contains("sk_test_secretvalue"));
    }

    #[test]
    fn rejects_unknown_integration_kind() {
        let dir = tempfile::tempdir().unwrap();
        let err = save_integration(
            dir.path(),
            IntegrationInput {
                id: None,
                kind: "unknown-saas".into(),
                label: "Bad".into(),
                endpoint: "example.com".into(),
                email: None,
                secret: None,
            },
        )
        .unwrap_err();
        assert!(err.contains("Unsupported"));
    }
}
