use crate::webhook::hmac_sha256_bytes;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::Path;
use std::time::Duration;

const CLOUD_CONFIG_FILE: &str = "cloud_storage.json";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CloudStorageConfig {
    #[serde(default)]
    pub s3_endpoint: String,
    #[serde(default)]
    pub s3_region: String,
    #[serde(default)]
    pub s3_bucket: String,
    #[serde(default)]
    pub s3_access_key_id: String,
    #[serde(default)]
    pub s3_secret_access_key: String,
    #[serde(default)]
    pub gdrive_client_id: String,
    #[serde(default)]
    pub gdrive_folder_id: String,
    #[serde(default)]
    pub gdrive_access_token: String,
    #[serde(default)]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudStorageConfigMasked {
    pub s3_endpoint: String,
    pub s3_region: String,
    pub s3_bucket: String,
    pub s3_has_access_key: bool,
    pub s3_access_key_hint: String,
    pub s3_has_secret_key: bool,
    pub gdrive_client_id: String,
    pub gdrive_folder_id: String,
    pub gdrive_has_token: bool,
    pub gdrive_token_hint: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudStorageConfigInput {
    #[serde(default)]
    pub s3_endpoint: Option<String>,
    #[serde(default)]
    pub s3_region: Option<String>,
    #[serde(default)]
    pub s3_bucket: Option<String>,
    #[serde(default)]
    pub s3_access_key_id: Option<String>,
    #[serde(default)]
    pub s3_secret_access_key: Option<String>,
    #[serde(default)]
    pub gdrive_client_id: Option<String>,
    #[serde(default)]
    pub gdrive_folder_id: Option<String>,
    #[serde(default)]
    pub gdrive_access_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudUploadRequest {
    /// "s3" or "gdrive"
    pub provider: String,
    pub filename: String,
    pub content: String,
    #[serde(default = "default_mime")]
    pub content_type: String,
}

fn default_mime() -> String {
    "application/json".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloudUploadResult {
    pub ok: bool,
    pub provider: String,
    pub target: String,
    pub status_code: Option<u16>,
    pub sha256: String,
    pub message: String,
}

fn mask(s: &str) -> String {
    let t = s.trim();
    if t.is_empty() {
        return String::new();
    }
    if t.len() <= 8 {
        return "••••••••".to_string();
    }
    format!("{}...{}", &t[..4], &t[t.len() - 4..])
}

fn sha256_hex(bytes: &[u8]) -> String {
    let mut h = Sha256::new();
    h.update(bytes);
    hex::encode(h.finalize())
}

pub fn load_config(data_dir: &Path) -> CloudStorageConfig {
    let path = data_dir.join(CLOUD_CONFIG_FILE);
    fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn get_config_masked(data_dir: &Path) -> CloudStorageConfigMasked {
    let c = load_config(data_dir);
    CloudStorageConfigMasked {
        s3_endpoint: c.s3_endpoint,
        s3_region: c.s3_region,
        s3_bucket: c.s3_bucket,
        s3_has_access_key: !c.s3_access_key_id.trim().is_empty(),
        s3_access_key_hint: mask(&c.s3_access_key_id),
        s3_has_secret_key: !c.s3_secret_access_key.trim().is_empty(),
        gdrive_client_id: c.gdrive_client_id,
        gdrive_folder_id: c.gdrive_folder_id,
        gdrive_has_token: !c.gdrive_access_token.trim().is_empty(),
        gdrive_token_hint: mask(&c.gdrive_access_token),
        updated_at: c.updated_at,
    }
}

pub fn save_config(
    data_dir: &Path,
    input: CloudStorageConfigInput,
) -> Result<CloudStorageConfigMasked, String> {
    let mut c = load_config(data_dir);
    if let Some(v) = input.s3_endpoint {
        c.s3_endpoint = v.trim().trim_end_matches('/').to_string();
    }
    if let Some(v) = input.s3_region {
        c.s3_region = v.trim().to_string();
    }
    if let Some(v) = input.s3_bucket {
        c.s3_bucket = v.trim().to_string();
    }
    if let Some(v) = input.s3_access_key_id {
        if !v.trim().is_empty() {
            c.s3_access_key_id = v.trim().to_string();
        }
    }
    if let Some(v) = input.s3_secret_access_key {
        if !v.trim().is_empty() {
            c.s3_secret_access_key = v.trim().to_string();
        }
    }
    if let Some(v) = input.gdrive_client_id {
        c.gdrive_client_id = v.trim().to_string();
    }
    if let Some(v) = input.gdrive_folder_id {
        c.gdrive_folder_id = v.trim().to_string();
    }
    if let Some(v) = input.gdrive_access_token {
        if !v.trim().is_empty() {
            c.gdrive_access_token = v.trim().to_string();
        }
    }
    c.updated_at = Utc::now().to_rfc3339();
    fs::create_dir_all(data_dir).map_err(|e| format!("create_dir_all failed: {}", e))?;
    let json_text = serde_json::to_string_pretty(&c)
        .map_err(|e| format!("serialize cloud config failed: {}", e))?;
    fs::write(data_dir.join(CLOUD_CONFIG_FILE), json_text)
        .map_err(|e| format!("write cloud config failed: {}", e))?;
    Ok(get_config_masked(data_dir))
}

/// Computes a pure-Rust AWS Signature Version 4 Authorization header for S3/R2/MinIO PUT.
pub fn build_sigv4_authorization(
    access_key: &str,
    secret_key: &str,
    region: &str,
    service: &str,
    method: &str,
    canonical_uri: &str,
    host: &str,
    amz_date: &str,
    date_stamp: &str,
    payload_sha256: &str,
) -> String {
    let canonical_headers = format!(
        "host:{}\nx-amz-content-sha256:{}\nx-amz-date:{}\n",
        host, payload_sha256, amz_date
    );
    let signed_headers = "host;x-amz-content-sha256;x-amz-date";
    let canonical_request = format!(
        "{}\n{}\n\n{}\n{}\n{}",
        method, canonical_uri, canonical_headers, signed_headers, payload_sha256
    );
    let scope = format!("{}/{}/{}/aws4_request", date_stamp, region, service);
    let string_to_sign = format!(
        "AWS4-HMAC-SHA256\n{}\n{}\n{}",
        amz_date,
        scope,
        sha256_hex(canonical_request.as_bytes())
    );

    let k_date = hmac_sha256_bytes(
        format!("AWS4{}", secret_key).as_bytes(),
        date_stamp.as_bytes(),
    );
    let k_region = hmac_sha256_bytes(&k_date, region.as_bytes());
    let k_service = hmac_sha256_bytes(&k_region, service.as_bytes());
    let k_signing = hmac_sha256_bytes(&k_service, b"aws4_request");
    let signature = hex::encode(hmac_sha256_bytes(&k_signing, string_to_sign.as_bytes()));

    format!(
        "AWS4-HMAC-SHA256 Credential={}/{}, SignedHeaders={}, Signature={}",
        access_key, scope, signed_headers, signature
    )
}

pub async fn upload_artifact(data_dir: &Path, req: &CloudUploadRequest) -> CloudUploadResult {
    let cfg = load_config(data_dir);
    let digest = sha256_hex(req.content.as_bytes());
    let safe_name = req
        .filename
        .trim()
        .replace(['\\', '/'], "_")
        .trim_matches('.')
        .to_string();
    let filename = if safe_name.is_empty() {
        format!("invariagate-{}.json", Utc::now().timestamp())
    } else {
        safe_name
    };

    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return CloudUploadResult {
                ok: false,
                provider: req.provider.clone(),
                target: filename,
                status_code: None,
                sha256: digest,
                message: format!("HTTP client error: {}", e),
            }
        }
    };

    match req.provider.trim().to_lowercase().as_str() {
        "s3" | "r2" | "minio" => {
            let region = if cfg.s3_region.is_empty() {
                "us-east-1"
            } else {
                &cfg.s3_region
            };
            if cfg.s3_bucket.is_empty()
                || cfg.s3_access_key_id.is_empty()
                || cfg.s3_secret_access_key.is_empty()
            {
                return CloudUploadResult {
                    ok: false,
                    provider: "s3".into(),
                    target: filename,
                    status_code: None,
                    sha256: digest,
                    message: "S3 bucket, access key ID, or secret key not configured".into(),
                };
            }
            let base = if cfg.s3_endpoint.is_empty() {
                format!("https://{}.s3.{}.amazonaws.com", cfg.s3_bucket, region)
            } else {
                format!(
                    "{}/{}",
                    cfg.s3_endpoint.trim_end_matches('/'),
                    cfg.s3_bucket
                )
            };
            let url = format!("{}/{}", base, filename);
            let parsed_host = base
                .trim_start_matches("https://")
                .trim_start_matches("http://")
                .split('/')
                .next()
                .unwrap_or("");
            let canonical_uri = if cfg.s3_endpoint.is_empty() {
                format!("/{}", filename)
            } else {
                format!("/{}/{}", cfg.s3_bucket, filename)
            };

            let now = Utc::now();
            let amz_date = now.format("%Y%m%dT%H%M%SZ").to_string();
            let date_stamp = now.format("%Y%m%d").to_string();
            let auth = build_sigv4_authorization(
                &cfg.s3_access_key_id,
                &cfg.s3_secret_access_key,
                region,
                "s3",
                "PUT",
                &canonical_uri,
                parsed_host,
                &amz_date,
                &date_stamp,
                &digest,
            );

            match client
                .put(&url)
                .header("Host", parsed_host)
                .header("x-amz-date", amz_date)
                .header("x-amz-content-sha256", &digest)
                .header("Authorization", auth)
                .header("Content-Type", &req.content_type)
                .body(req.content.clone())
                .send()
                .await
            {
                Ok(r) => CloudUploadResult {
                    ok: r.status().is_success(),
                    provider: "s3".into(),
                    target: url,
                    status_code: Some(r.status().as_u16()),
                    sha256: digest,
                    message: format!("S3 PUT HTTP {}", r.status().as_u16()),
                },
                Err(e) => CloudUploadResult {
                    ok: false,
                    provider: "s3".into(),
                    target: url,
                    status_code: None,
                    sha256: digest,
                    message: format!("S3 upload error: {}", e),
                },
            }
        }
        "gdrive" | "google_drive" => {
            if cfg.gdrive_access_token.is_empty() {
                return CloudUploadResult {
                    ok: false,
                    provider: "gdrive".into(),
                    target: filename,
                    status_code: None,
                    sha256: digest,
                    message: "Google Drive OAuth access token not configured".into(),
                };
            }
            let boundary = "invariagate_drive_boundary_7f3a";
            let meta = if cfg.gdrive_folder_id.is_empty() {
                serde_json::json!({ "name": filename }).to_string()
            } else {
                serde_json::json!({
                    "name": filename,
                    "parents": [cfg.gdrive_folder_id]
                })
                .to_string()
            };
            let body = format!(
                "--{b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n--{b}\r\nContent-Type: {ct}\r\n\r\n{content}\r\n--{b}--\r\n",
                b = boundary,
                meta = meta,
                ct = req.content_type,
                content = req.content
            );
            let url = "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";
            match client
                .post(url)
                .bearer_auth(&cfg.gdrive_access_token)
                .header(
                    "Content-Type",
                    format!("multipart/related; boundary={}", boundary),
                )
                .body(body)
                .send()
                .await
            {
                Ok(r) => CloudUploadResult {
                    ok: r.status().is_success(),
                    provider: "gdrive".into(),
                    target: filename,
                    status_code: Some(r.status().as_u16()),
                    sha256: digest,
                    message: format!("Google Drive API HTTP {}", r.status().as_u16()),
                },
                Err(e) => CloudUploadResult {
                    ok: false,
                    provider: "gdrive".into(),
                    target: filename,
                    status_code: None,
                    sha256: digest,
                    message: format!("Google Drive upload error: {}", e),
                },
            }
        }
        other => CloudUploadResult {
            ok: false,
            provider: other.to_string(),
            target: filename,
            status_code: None,
            sha256: digest,
            message: format!("Unsupported cloud provider: {}", other),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_and_masks_cloud_credentials() {
        let dir = tempfile::tempdir().unwrap();
        let saved = save_config(
            dir.path(),
            CloudStorageConfigInput {
                s3_endpoint: Some("https://r2.example.com/".into()),
                s3_region: Some("auto".into()),
                s3_bucket: Some("invaria-audit".into()),
                s3_access_key_id: Some("AKIA1234567890ABCD".into()),
                s3_secret_access_key: Some("supersecretkey123".into()),
                gdrive_client_id: Some("123.apps.googleusercontent.com".into()),
                gdrive_folder_id: Some("folder_abc".into()),
                gdrive_access_token: Some("ya29.a0AfH6SMBx9999".into()),
            },
        )
        .unwrap();
        assert!(saved.s3_has_access_key);
        assert!(saved.s3_has_secret_key);
        assert!(saved.gdrive_has_token);
        assert!(!saved.s3_access_key_hint.contains("1234567890"));
        assert!(!saved.gdrive_token_hint.contains("AfH6SMBx"));
    }

    #[test]
    fn sigv4_header_format_is_valid() {
        let auth = build_sigv4_authorization(
            "AKIAEXAMPLE",
            "SECRETEXAMPLE",
            "us-east-1",
            "s3",
            "PUT",
            "/report.json",
            "my-bucket.s3.us-east-1.amazonaws.com",
            "20261227T120000Z",
            "20261227",
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        );
        assert!(auth.starts_with(
            "AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20261227/us-east-1/s3/aws4_request,"
        ));
        assert!(auth.contains("SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature="));
    }
}
