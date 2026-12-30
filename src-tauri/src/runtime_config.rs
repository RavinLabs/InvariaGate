use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const BUILTIN_OMEGA_PORT: u16 = 4100;

struct ManagedOmega {
    child: Option<Child>,
    binary_path: String,
}

fn managed_omega() -> &'static Mutex<Option<ManagedOmega>> {
    static STATE: OnceLock<Mutex<Option<ManagedOmega>>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(None))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BuiltinOmegaStatus {
    pub binary_found: bool,
    pub binary_path: Option<String>,
    pub source: String,
    pub running: bool,
    pub pid: Option<u32>,
    pub port: u16,
    pub base_url: String,
    pub project_dir: String,
    pub message: String,
}

/// Prefer project-local node_modules/.bin/omega (from package.json) before global PATH.
pub fn resolve_omega_binary() -> Option<(PathBuf, &'static str)> {
    let bin_name = if cfg!(windows) { "omega.cmd" } else { "omega" };
    let candidates = [
        PathBuf::from("node_modules").join(".bin").join(bin_name),
        PathBuf::from("..")
            .join("node_modules")
            .join(".bin")
            .join(bin_name),
    ];
    for c in candidates {
        if c.is_file() {
            return Some((c, "bundled_npm"));
        }
    }
    let global_name = if cfg!(windows) { "omega.cmd" } else { "omega" };
    if Command::new(global_name)
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map(|s| s.success())
        .unwrap_or(false)
    {
        return Some((PathBuf::from(global_name), "global_path"));
    }
    None
}

fn builtin_project_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("omega-agent")
}

pub fn builtin_omega_status(data_dir: &Path) -> BuiltinOmegaStatus {
    let proj = builtin_project_dir(data_dir);
    let base_url = format!("http://127.0.0.1:{}", BUILTIN_OMEGA_PORT);
    let found = resolve_omega_binary();

    let mut running = false;
    let mut pid = None;
    let mut active_bin = found.as_ref().map(|(p, _)| p.to_string_lossy().to_string());

    if let Ok(mut guard) = managed_omega().lock() {
        if let Some(m) = guard.as_mut() {
            if let Some(child) = m.child.as_mut() {
                match child.try_wait() {
                    Ok(None) => {
                        running = true;
                        pid = Some(child.id());
                        active_bin = Some(m.binary_path.clone());
                    }
                    _ => {
                        *guard = None;
                    }
                }
            }
        }
    }

    let source = found
        .as_ref()
        .map(|(_, s)| *s)
        .unwrap_or("missing")
        .to_string();
    let message = if running {
        format!(
            "Built-in Omega server running (PID {}) at {}.",
            pid.unwrap_or(0),
            base_url
        )
    } else if found.is_some() {
        format!(
            "Omega CLI ready ({}) — click Start Built-In Omega to launch locally.",
            source
        )
    } else {
        "Omega CLI not found. Run `npm install` in the repo to install @future-agi/omega."
            .to_string()
    };

    BuiltinOmegaStatus {
        binary_found: found.is_some(),
        binary_path: active_bin,
        source,
        running,
        pid,
        port: BUILTIN_OMEGA_PORT,
        base_url,
        project_dir: proj.to_string_lossy().to_string(),
        message,
    }
}

pub async fn start_builtin_omega(data_dir: &Path) -> Result<RuntimeProbeResult, String> {
    let status = builtin_omega_status(data_dir);
    if status.running {
        return Ok(probe_omega(data_dir).await);
    }

    let (bin_path, _src) = resolve_omega_binary().ok_or_else(|| {
        "@future-agi/omega is not installed. Run `npm install` in the InvariaGate repo.".to_string()
    })?;

    let proj = builtin_project_dir(data_dir);
    fs::create_dir_all(&proj).map_err(|e| format!("Failed to create omega-agent dir: {}", e))?;

    // Initialize workspace once if omega.studio.json is missing
    if !proj.join("omega.studio.json").exists() {
        let mut init_cmd = Command::new(&bin_path);
        init_cmd
            .arg("init")
            .arg(&proj)
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        let _ = init_cmd.status();
    }

    let token_file = proj.join("serve-token");
    let store_file = proj.join("studio.sqlite");
    let mut cmd = Command::new(&bin_path);
    cmd.arg("serve")
        .arg("--project")
        .arg(&proj)
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(BUILTIN_OMEGA_PORT.to_string())
        .arg("--store")
        .arg(&store_file)
        .arg("--token-file")
        .arg(&token_file)
        .arg("--create-token-file")
        .arg("--no-studio")
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    let child = cmd
        .spawn()
        .map_err(|e| format!("Failed to launch built-in Omega server: {}", e))?;

    {
        let mut guard = managed_omega()
            .lock()
            .map_err(|_| "omega process mutex poisoned".to_string())?;
        *guard = Some(ManagedOmega {
            child: Some(child),
            binary_path: bin_path.to_string_lossy().to_string(),
        });
    }

    // Wait for Omega to write serve-token (up to ~12s on Windows cold start)
    let mut token = String::new();
    for _ in 0..48 {
        if let Ok(t) = fs::read_to_string(&token_file) {
            let trimmed = t.trim().to_string();
            if !trimmed.is_empty() {
                token = trimmed;
                break;
            }
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }

    let base_url = format!("http://127.0.0.1:{}", BUILTIN_OMEGA_PORT);
    save_config(
        data_dir,
        RuntimeConfigInput {
            active_runtime: Some(RUNTIME_OMEGA.to_string()),
            omega_base_url: Some(base_url),
            omega_api_key: if token.is_empty() { None } else { Some(token) },
            clear_omega_api_key: None,
            omega_agent_id: None,
            omega_chat_path: Some(default_omega_chat_path()),
            omega_health_path: Some(default_omega_health_path()),
            omega_timeout_secs: None,
            fallback_to_native: None,
        },
    )?;

    // Poll /health for up to ~8 seconds
    let mut last_probe = probe_omega(data_dir).await;
    for _ in 0..16 {
        if last_probe.status == "online" {
            return Ok(last_probe);
        }
        tokio::time::sleep(Duration::from_millis(500)).await;
        last_probe = probe_omega(data_dir).await;
    }
    Ok(last_probe)
}

pub fn stop_builtin_omega(data_dir: &Path) -> BuiltinOmegaStatus {
    if let Ok(mut guard) = managed_omega().lock() {
        if let Some(mut m) = guard.take() {
            if let Some(mut child) = m.child.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
    builtin_omega_status(data_dir)
}

/// Automatically start the bundled @future-agi/omega sidecar in parallel with InvariaGate
/// at app startup without blocking the UI or overriding the user's active_runtime selection.
pub fn spawn_builtin_omega(data_dir: PathBuf) {
    tauri::async_runtime::spawn(async move {
        let cfg = load_config(&data_dir);
        let has_remote = !cfg.omega_base_url.trim().is_empty()
            && !cfg.omega_base_url.contains("127.0.0.1:4100")
            && !cfg.omega_base_url.contains("localhost:4100");
        if has_remote {
            return;
        }
        let prev_runtime = cfg.active_runtime.clone();
        if let Ok(_) = start_builtin_omega(&data_dir).await {
            // Preserve the user's selected runtime (e.g. Native or Omega) on auto-warmup
            let _ = save_config(
                &data_dir,
                RuntimeConfigInput {
                    active_runtime: Some(prev_runtime),
                    omega_base_url: None,
                    omega_api_key: None,
                    clear_omega_api_key: None,
                    omega_agent_id: None,
                    omega_chat_path: None,
                    omega_health_path: None,
                    omega_timeout_secs: None,
                    fallback_to_native: None,
                },
            );
        }
    });
}

const RUNTIME_CONFIG_FILE: &str = "runtime_config.json";
pub const RUNTIME_NATIVE: &str = "invariagate_native";
pub const RUNTIME_OMEGA: &str = "omega";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeConfig {
    #[serde(default = "default_active_runtime")]
    pub active_runtime: String,
    #[serde(default)]
    pub omega_base_url: String,
    #[serde(default)]
    pub omega_api_key: String,
    #[serde(default = "default_omega_agent_id")]
    pub omega_agent_id: String,
    #[serde(default = "default_omega_chat_path")]
    pub omega_chat_path: String,
    #[serde(default = "default_omega_health_path")]
    pub omega_health_path: String,
    #[serde(default = "default_omega_timeout_secs")]
    pub omega_timeout_secs: u64,
    #[serde(default)]
    pub fallback_to_native: bool,
    #[serde(default)]
    pub updated_at: String,
}

fn default_active_runtime() -> String {
    RUNTIME_NATIVE.to_string()
}

fn default_omega_agent_id() -> String {
    "invariagate-worker".to_string()
}

fn default_omega_chat_path() -> String {
    "/studio/v1/runs".to_string()
}

fn default_omega_health_path() -> String {
    "/health".to_string()
}

fn default_omega_timeout_secs() -> u64 {
    60
}

impl Default for RuntimeConfig {
    fn default() -> Self {
        Self {
            active_runtime: default_active_runtime(),
            omega_base_url: String::new(),
            omega_api_key: String::new(),
            omega_agent_id: default_omega_agent_id(),
            omega_chat_path: default_omega_chat_path(),
            omega_health_path: default_omega_health_path(),
            omega_timeout_secs: default_omega_timeout_secs(),
            fallback_to_native: false,
            updated_at: Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeConfigMasked {
    pub active_runtime: String,
    pub omega_base_url: String,
    pub omega_api_key_configured: bool,
    pub omega_api_key_masked: String,
    pub omega_agent_id: String,
    pub omega_chat_path: String,
    pub omega_health_path: String,
    pub omega_timeout_secs: u64,
    pub fallback_to_native: bool,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeConfigInput {
    pub active_runtime: Option<String>,
    pub omega_base_url: Option<String>,
    pub omega_api_key: Option<String>,
    pub clear_omega_api_key: Option<bool>,
    pub omega_agent_id: Option<String>,
    pub omega_chat_path: Option<String>,
    pub omega_health_path: Option<String>,
    pub omega_timeout_secs: Option<u64>,
    pub fallback_to_native: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeProbeResult {
    pub active_runtime: String,
    /// "native" | "online" | "offline" | "not_configured"
    pub status: String,
    pub endpoint: String,
    pub http_status: Option<u16>,
    pub latency_ms: Option<u64>,
    pub message: String,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OmegaTurnResult {
    pub text: String,
    pub openui_lang: Option<String>,
    pub model: Option<String>,
    pub trace_id: Option<String>,
    pub verdict: Option<String>,
    pub latency_ms: u64,
    pub raw_status: u16,
}

pub fn mask_secret(secret: &str) -> String {
    let trimmed = secret.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "*".repeat(chars.len());
    }
    let head: String = chars[..4].iter().collect();
    let tail: String = chars[chars.len() - 4..].iter().collect();
    format!("{}****{}", head, tail)
}

fn config_path(data_dir: &Path) -> std::path::PathBuf {
    data_dir.join(RUNTIME_CONFIG_FILE)
}

pub fn normalize_runtime(value: &str) -> Result<String, String> {
    match value.trim().to_lowercase().as_str() {
        "invariagate_native" | "native" | "invariagate" => Ok(RUNTIME_NATIVE.to_string()),
        "omega" | "future_agi_omega" | "future-agi-omega" => Ok(RUNTIME_OMEGA.to_string()),
        other => Err(format!(
            "Unsupported agent runtime '{}'. Use 'invariagate_native' or 'omega'.",
            other
        )),
    }
}

pub fn validate_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return Err("Omega server URL must start with http:// or https://".to_string());
    }
    Ok(trimmed.to_string())
}

fn normalize_path(raw: &str, fallback: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return fallback.to_string();
    }
    if trimmed.starts_with('/') {
        trimmed.to_string()
    } else {
        format!("/{}", trimmed)
    }
}

pub fn load_config(data_dir: &Path) -> RuntimeConfig {
    let path = config_path(data_dir);
    let mut cfg = fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str::<RuntimeConfig>(&s).ok())
        .unwrap_or_default();

    if cfg.omega_base_url.trim().is_empty() {
        if let Ok(v) = std::env::var("OMEGA_BASE_URL") {
            if !v.trim().is_empty() {
                cfg.omega_base_url = v.trim().trim_end_matches('/').to_string();
            }
        }
    }
    if cfg.omega_api_key.trim().is_empty() {
        if let Ok(v) = std::env::var("OMEGA_API_KEY") {
            if !v.trim().is_empty() {
                cfg.omega_api_key = v.trim().to_string();
            }
        }
    }
    if cfg.omega_agent_id.trim().is_empty() {
        cfg.omega_agent_id = default_omega_agent_id();
    }
    if cfg.omega_chat_path.trim().is_empty() {
        cfg.omega_chat_path = default_omega_chat_path();
    }
    if cfg.omega_health_path.trim().is_empty() {
        cfg.omega_health_path = default_omega_health_path();
    }
    cfg.omega_timeout_secs = cfg.omega_timeout_secs.clamp(5, 300);
    cfg
}

pub fn get_config_masked(data_dir: &Path) -> RuntimeConfigMasked {
    let cfg = load_config(data_dir);
    RuntimeConfigMasked {
        active_runtime: cfg.active_runtime,
        omega_base_url: cfg.omega_base_url,
        omega_api_key_configured: !cfg.omega_api_key.trim().is_empty(),
        omega_api_key_masked: mask_secret(&cfg.omega_api_key),
        omega_agent_id: cfg.omega_agent_id,
        omega_chat_path: cfg.omega_chat_path,
        omega_health_path: cfg.omega_health_path,
        omega_timeout_secs: cfg.omega_timeout_secs,
        fallback_to_native: cfg.fallback_to_native,
        updated_at: cfg.updated_at,
    }
}

pub fn save_config(
    data_dir: &Path,
    input: RuntimeConfigInput,
) -> Result<RuntimeConfigMasked, String> {
    let mut cfg = load_config(data_dir);

    if let Some(rt) = input.active_runtime {
        cfg.active_runtime = normalize_runtime(&rt)?;
    }
    if let Some(url) = input.omega_base_url {
        cfg.omega_base_url = validate_base_url(&url)?;
    }
    if input.clear_omega_api_key.unwrap_or(false) {
        cfg.omega_api_key.clear();
    } else if let Some(key) = input.omega_api_key {
        let trimmed = key.trim();
        if !trimmed.is_empty() {
            cfg.omega_api_key = trimmed.to_string();
        }
    }
    if let Some(agent_id) = input.omega_agent_id {
        let trimmed = agent_id.trim();
        if !trimmed.is_empty() {
            cfg.omega_agent_id = trimmed.to_string();
        }
    }
    if let Some(chat_path) = input.omega_chat_path {
        cfg.omega_chat_path = normalize_path(&chat_path, &default_omega_chat_path());
    }
    if let Some(health_path) = input.omega_health_path {
        cfg.omega_health_path = normalize_path(&health_path, &default_omega_health_path());
    }
    if let Some(timeout) = input.omega_timeout_secs {
        cfg.omega_timeout_secs = timeout.clamp(5, 300);
    }
    if let Some(fb) = input.fallback_to_native {
        cfg.fallback_to_native = fb;
    }

    cfg.updated_at = Utc::now().to_rfc3339();
    fs::create_dir_all(data_dir).map_err(|e| format!("Failed to create data dir: {}", e))?;
    let serialized = serde_json::to_string_pretty(&cfg)
        .map_err(|e| format!("Failed to serialize runtime config: {}", e))?;
    fs::write(config_path(data_dir), serialized)
        .map_err(|e| format!("Failed to write runtime config: {}", e))?;

    Ok(get_config_masked(data_dir))
}

pub fn get_status_summary(data_dir: &Path) -> RuntimeProbeResult {
    let cfg = load_config(data_dir);
    if cfg.active_runtime != RUNTIME_OMEGA {
        return RuntimeProbeResult {
            active_runtime: cfg.active_runtime,
            status: "native".to_string(),
            endpoint: "local://invariagate-rust".to_string(),
            http_status: None,
            latency_ms: None,
            message: "InvariaGate Native (Rust) runtime is active locally.".to_string(),
            checked_at: Utc::now().to_rfc3339(),
        };
    }
    if cfg.omega_base_url.trim().is_empty() {
        return RuntimeProbeResult {
            active_runtime: cfg.active_runtime,
            status: "not_configured".to_string(),
            endpoint: String::new(),
            http_status: None,
            latency_ms: None,
            message: "Omega is selected, but no Omega server URL is configured yet.".to_string(),
            checked_at: Utc::now().to_rfc3339(),
        };
    }
    let endpoint = format!(
        "{}{}",
        cfg.omega_base_url.trim_end_matches('/'),
        cfg.omega_health_path
    );
    RuntimeProbeResult {
        active_runtime: cfg.active_runtime,
        status: "configured".to_string(),
        endpoint,
        http_status: None,
        latency_ms: None,
        message: "Omega endpoint configured. Click Test Connection to probe live health."
            .to_string(),
        checked_at: Utc::now().to_rfc3339(),
    }
}

pub async fn probe_omega(data_dir: &Path) -> RuntimeProbeResult {
    let cfg = load_config(data_dir);
    let checked_at = Utc::now().to_rfc3339();
    if cfg.omega_base_url.trim().is_empty() {
        return RuntimeProbeResult {
            active_runtime: cfg.active_runtime,
            status: "not_configured".to_string(),
            endpoint: String::new(),
            http_status: None,
            latency_ms: None,
            message:
                "Enter your Omega server URL (for example http://127.0.0.1:4100) before testing."
                    .to_string(),
            checked_at,
        };
    }

    let endpoint = format!(
        "{}{}",
        cfg.omega_base_url.trim_end_matches('/'),
        cfg.omega_health_path
    );
    let timeout_secs = cfg.omega_timeout_secs.clamp(5, 30);
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return RuntimeProbeResult {
                active_runtime: cfg.active_runtime,
                status: "offline".to_string(),
                endpoint,
                http_status: None,
                latency_ms: None,
                message: format!("Failed to build HTTP client: {}", e),
                checked_at,
            };
        }
    };

    let mut req = client.get(&endpoint);
    if !cfg.omega_api_key.trim().is_empty() {
        req = req.bearer_auth(cfg.omega_api_key.trim());
    }

    let t0 = Instant::now();
    match req.send().await {
        Ok(resp) => {
            let latency_ms = t0.elapsed().as_millis() as u64;
            let code = resp.status().as_u16();
            if resp.status().is_success() {
                RuntimeProbeResult {
                    active_runtime: cfg.active_runtime,
                    status: "online".to_string(),
                    endpoint,
                    http_status: Some(code),
                    latency_ms: Some(latency_ms),
                    message: format!("Omega server responded HTTP {} in {} ms.", code, latency_ms),
                    checked_at,
                }
            } else {
                RuntimeProbeResult {
                    active_runtime: cfg.active_runtime,
                    status: "offline".to_string(),
                    endpoint,
                    http_status: Some(code),
                    latency_ms: Some(latency_ms),
                    message: format!("Omega health check returned HTTP {}.", code),
                    checked_at,
                }
            }
        }
        Err(e) => RuntimeProbeResult {
            active_runtime: cfg.active_runtime,
            status: "offline".to_string(),
            endpoint,
            http_status: None,
            latency_ms: Some(t0.elapsed().as_millis() as u64),
            message: format!("Cannot reach Omega server: {}", e),
            checked_at,
        },
    }
}

fn resolve_effective_api_key(data_dir: &Path, cfg: &RuntimeConfig) -> String {
    let is_local_builtin = cfg.omega_base_url.contains("127.0.0.1:4100")
        || cfg.omega_base_url.contains("localhost:4100");
    if is_local_builtin {
        let token_file = builtin_project_dir(data_dir).join("serve-token");
        if let Ok(t) = fs::read_to_string(&token_file) {
            let trimmed = t.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    cfg.omega_api_key.trim().to_string()
}

fn extract_text(val: &Value) -> Option<String> {
    for key in [
        "final_answer",
        "output",
        "result",
        "answer",
        "content",
        "text",
        "message",
    ] {
        if let Some(v) = val.get(key) {
            if let Some(s) = v.as_str() {
                let trimmed = s.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            } else if v.is_object() {
                if let Some(s) = extract_text(v) {
                    return Some(s);
                }
            }
        }
    }
    for nested in ["data", "outputs", "state"] {
        if let Some(data) = val.get(nested) {
            if let Some(s) = extract_text(data) {
                return Some(s);
            }
        }
    }
    None
}

pub async fn run_omega_turn(
    data_dir: &Path,
    role: &str,
    session_id: &str,
    prompt: &str,
    context: Value,
) -> Result<OmegaTurnResult, String> {
    let cfg = load_config(data_dir);
    if cfg.omega_base_url.trim().is_empty() {
        return Err(
            "Future AGI Omega runtime is selected, but no Omega server URL is configured in Settings -> Agent Runtime."
                .to_string(),
        );
    }

    let endpoint = format!(
        "{}{}",
        cfg.omega_base_url.trim_end_matches('/'),
        cfg.omega_chat_path
    );
    let timeout_secs = cfg.omega_timeout_secs.clamp(5, 300);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| format!("Failed to build Omega HTTP client: {}", e))?;

    // Match real Omega 1.17.1 StudioEntryRunRequest schema (additionalProperties: false, required: ["input"])
    let body = if cfg.omega_chat_path.starts_with("/studio/v1") {
        json!({
            "input": prompt,
            "sessionId": session_id,
            "metadata": {
                "role": role,
                "agent_id": cfg.omega_agent_id,
                "source": "invariagate",
                "context": context,
                "safety_contract": {
                    "guard_gateway": "invariagate_rust_reference_monitor",
                    "requires_hitl_for_high_risk": true,
                    "db_readback_enforced": true
                }
            }
        })
    } else {
        json!({
            "agent_id": cfg.omega_agent_id,
            "role": role,
            "session_id": session_id,
            "prompt": prompt,
            "context": context,
            "safety_contract": {
                "guard_gateway": "invariagate_rust_reference_monitor",
                "requires_hitl_for_high_risk": true,
                "db_readback_enforced": true
            }
        })
    };

    let mut req = client.post(&endpoint).json(&body);
    let effective_key = resolve_effective_api_key(data_dir, &cfg);
    if !effective_key.is_empty() {
        req = req.bearer_auth(&effective_key);
    }

    let t0 = Instant::now();
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Omega request to {} failed: {}", endpoint, e))?;
    let latency_ms = t0.elapsed().as_millis() as u64;
    let status = resp.status();
    let code = status.as_u16();
    let raw_text = resp.text().await.unwrap_or_default();

    if !status.is_success() {
        let snippet: String = raw_text.chars().take(240).collect();
        return Err(format!(
            "Omega server returned HTTP {} from {}: {}",
            code,
            endpoint,
            if snippet.is_empty() {
                "empty response"
            } else {
                &snippet
            }
        ));
    }

    let parsed: Value =
        serde_json::from_str(&raw_text).unwrap_or_else(|_| json!({ "output": raw_text }));
    let text = extract_text(&parsed).unwrap_or_else(|| raw_text.trim().to_string());
    if text.is_empty() {
        return Err("Omega server returned HTTP 200 with an empty response body.".to_string());
    }

    let openui_lang = parsed
        .get("openui_lang")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let model = parsed
        .get("model")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let trace_id = parsed
        .get("trace_id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let verdict = parsed
        .get("verdict")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    Ok(OmegaTurnResult {
        text,
        openui_lang,
        model,
        trace_id,
        verdict,
        latency_ms,
        raw_status: code,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn defaults_to_native_and_masks_secrets() {
        let dir = tempdir().unwrap();
        let cfg = get_config_masked(dir.path());
        assert_eq!(cfg.active_runtime, RUNTIME_NATIVE);
        assert_eq!(cfg.omega_chat_path, "/studio/v1/runs");
        assert!(!cfg.fallback_to_native);
        assert!(!cfg.omega_api_key_configured);
        assert_eq!(mask_secret(""), "");
        assert_eq!(mask_secret("abcd"), "****");
        assert_eq!(mask_secret("omg_live_1234567890"), "omg_****7890");
    }

    #[test]
    fn saves_and_preserves_existing_api_key() {
        let dir = tempdir().unwrap();
        let first = save_config(
            dir.path(),
            RuntimeConfigInput {
                active_runtime: Some("omega".to_string()),
                omega_base_url: Some("http://127.0.0.1:4100/".to_string()),
                omega_api_key: Some("omg_secret_98765".to_string()),
                clear_omega_api_key: None,
                omega_agent_id: Some("ops-omega-1".to_string()),
                omega_chat_path: Some("v1/execute".to_string()),
                omega_health_path: None,
                omega_timeout_secs: Some(90),
                fallback_to_native: Some(false),
            },
        )
        .unwrap();
        assert_eq!(first.active_runtime, RUNTIME_OMEGA);
        assert_eq!(first.omega_base_url, "http://127.0.0.1:4100");
        assert_eq!(first.omega_chat_path, "/v1/execute");
        assert!(first.omega_api_key_configured);
        assert_eq!(first.omega_api_key_masked, "omg_****8765");

        let second = save_config(
            dir.path(),
            RuntimeConfigInput {
                active_runtime: None,
                omega_base_url: None,
                omega_api_key: Some("".to_string()),
                clear_omega_api_key: None,
                omega_agent_id: Some("ops-omega-2".to_string()),
                omega_chat_path: None,
                omega_health_path: None,
                omega_timeout_secs: None,
                fallback_to_native: Some(true),
            },
        )
        .unwrap();
        assert!(second.omega_api_key_configured);
        assert_eq!(second.omega_agent_id, "ops-omega-2");
        assert!(second.fallback_to_native);
    }

    #[test]
    fn rejects_invalid_runtime_and_url() {
        let dir = tempdir().unwrap();
        assert!(save_config(
            dir.path(),
            RuntimeConfigInput {
                active_runtime: Some("unknown_engine".to_string()),
                omega_base_url: None,
                omega_api_key: None,
                clear_omega_api_key: None,
                omega_agent_id: None,
                omega_chat_path: None,
                omega_health_path: None,
                omega_timeout_secs: None,
                fallback_to_native: None,
            }
        )
        .is_err());

        assert!(validate_base_url("ftp://example.com").is_err());
        assert!(validate_base_url("https://omega.company.internal/").is_ok());
    }

    #[test]
    fn resolves_bundled_omega_binary_when_present() {
        let dir = tempdir().unwrap();
        let st = builtin_omega_status(dir.path());
        assert_eq!(st.port, BUILTIN_OMEGA_PORT);
        assert!(!st.running);
        assert!(st.base_url.contains("4100"));
    }

    #[tokio::test]
    async fn honest_not_configured_probe_and_turn() {
        let dir = tempdir().unwrap();
        let probe = probe_omega(dir.path()).await;
        assert_eq!(probe.status, "not_configured");
        let err = run_omega_turn(dir.path(), "worker", "job_1", "hello", json!({}))
            .await
            .unwrap_err();
        assert!(err.contains("no Omega server URL"));
    }
}
