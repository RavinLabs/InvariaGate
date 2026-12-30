use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

const STDIO_TOOLS_CACHE_TTL: Duration = Duration::from_secs(60);

fn stdio_tools_cache() -> &'static Mutex<HashMap<String, (Instant, Value)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Instant, Value)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use uuid::Uuid;

const MCP_CONFIG_FILE: &str = "mcp_config.json";
const MCP_SERVERS_FILE: &str = "mcp_servers.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpConfig {
    #[serde(default)]
    pub composio_api_key: String,
    #[serde(default = "default_composio_user")]
    pub composio_user_id: String,
    #[serde(default)]
    pub composio_base_url: String,
    #[serde(default)]
    pub updated_at: String,
}

fn default_composio_user() -> String {
    "default".to_string()
}

impl Default for McpConfig {
    fn default() -> Self {
        Self {
            composio_api_key: String::new(),
            composio_user_id: default_composio_user(),
            composio_base_url: "https://backend.composio.dev".to_string(),
            updated_at: Utc::now().to_rfc3339(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpConfigMasked {
    pub composio_configured: bool,
    pub composio_api_key_masked: String,
    pub composio_user_id: String,
    pub composio_base_url: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpServerEntry {
    pub id: String,
    pub name: String,
    pub slug: String,
    /// "stdio" | "http" | "sse"
    pub transport: String,
    /// "composio" | "mcp_stdio" | "custom"
    pub source: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    pub enabled: bool,
    /// "untested" | "online" | "error" | "needs_key"
    pub status: String,
    #[serde(default)]
    pub last_latency_ms: Option<u64>,
    #[serde(default)]
    pub last_message: Option<String>,
    #[serde(default)]
    pub last_checked_at: Option<String>,
    #[serde(default)]
    pub server_info: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpServerInput {
    pub name: String,
    #[serde(default)]
    pub slug: String,
    pub transport: String,
    #[serde(default = "default_source")]
    pub source: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
}

fn default_source() -> String {
    "custom".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpTestResult {
    pub id: String,
    pub ok: bool,
    pub status: String,
    pub latency_ms: u64,
    pub server_info: Option<String>,
    pub message: String,
    pub checked_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposioToolkitItem {
    pub slug: String,
    pub name: String,
    pub description: String,
    pub category: String,
    pub transport: String,
    pub source: String,
    #[serde(default)]
    pub command: String,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub url: String,
    #[serde(default)]
    pub logo: Option<String>,
    #[serde(default)]
    pub tools_count: Option<u64>,
    pub live_from_api: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComposioCatalogResponse {
    pub live_connected: bool,
    pub source_note: String,
    pub total: usize,
    pub items: Vec<ComposioToolkitItem>,
}

pub fn mask_secret(s: &str) -> String {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 8 {
        return "****".to_string();
    }
    let prefix: String = chars.iter().take(4).collect();
    let suffix: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{}****{}", prefix, suffix)
}

pub fn load_config(data_dir: &Path) -> McpConfig {
    let path = data_dir.join(MCP_CONFIG_FILE);
    let mut cfg = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<McpConfig>(&raw).ok())
        .unwrap_or_default();
    if cfg.composio_api_key.trim().is_empty() {
        if let Ok(env_key) = std::env::var("COMPOSIO_API_KEY") {
            if !env_key.trim().is_empty() {
                cfg.composio_api_key = env_key.trim().to_string();
            }
        }
    }
    if cfg.composio_base_url.trim().is_empty() {
        cfg.composio_base_url = "https://backend.composio.dev".to_string();
    }
    cfg
}

pub fn get_config_masked(data_dir: &Path) -> McpConfigMasked {
    let cfg = load_config(data_dir);
    let has_key = !cfg.composio_api_key.trim().is_empty();
    McpConfigMasked {
        composio_configured: has_key,
        composio_api_key_masked: mask_secret(&cfg.composio_api_key),
        composio_user_id: cfg.composio_user_id,
        composio_base_url: cfg.composio_base_url,
        updated_at: cfg.updated_at,
    }
}

pub fn save_config(
    data_dir: &Path,
    composio_api_key: Option<String>,
    composio_user_id: Option<String>,
    composio_base_url: Option<String>,
) -> Result<McpConfigMasked, String> {
    let mut cfg = load_config(data_dir);
    if let Some(key) = composio_api_key {
        let trimmed = key.trim();
        if !trimmed.contains("****") {
            cfg.composio_api_key = trimmed.to_string();
        }
    }
    if let Some(uid) = composio_user_id {
        if !uid.trim().is_empty() {
            cfg.composio_user_id = uid.trim().to_string();
        }
    }
    if let Some(url) = composio_base_url {
        let trimmed = url.trim().trim_end_matches('/');
        if !trimmed.is_empty() {
            if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
                return Err("Composio base URL must start with http:// or https://".to_string());
            }
            cfg.composio_base_url = trimmed.to_string();
        }
    }
    cfg.updated_at = Utc::now().to_rfc3339();
    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let serialized = serde_json::to_string_pretty(&cfg).map_err(|e| e.to_string())?;
    fs::write(data_dir.join(MCP_CONFIG_FILE), serialized).map_err(|e| e.to_string())?;
    Ok(get_config_masked(data_dir))
}

pub fn list_servers(data_dir: &Path) -> Vec<McpServerEntry> {
    let path = data_dir.join(MCP_SERVERS_FILE);
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<McpServerEntry>>(&raw).ok())
        .unwrap_or_default()
}

fn save_servers(data_dir: &Path, servers: &[McpServerEntry]) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    let raw = serde_json::to_string_pretty(servers).map_err(|e| e.to_string())?;
    fs::write(data_dir.join(MCP_SERVERS_FILE), raw).map_err(|e| e.to_string())
}

pub fn add_server(data_dir: &Path, input: McpServerInput) -> Result<McpServerEntry, String> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err("Server name is required".to_string());
    }
    let transport = input.transport.trim().to_lowercase();
    if !matches!(transport.as_str(), "stdio" | "http" | "sse") {
        return Err("Transport must be stdio, http, or sse".to_string());
    }
    if transport == "stdio" && input.command.trim().is_empty() {
        return Err("stdio MCP server requires a command (e.g. npx or python)".to_string());
    }
    if matches!(transport.as_str(), "http" | "sse") && input.url.trim().is_empty() {
        return Err("http/sse MCP server requires a server URL".to_string());
    }

    let slug = if input.slug.trim().is_empty() {
        name.to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string()
    } else {
        input.slug.trim().to_lowercase()
    };

    let cfg = load_config(data_dir);
    let needs_key = input.source == "composio" && cfg.composio_api_key.trim().is_empty();

    let entry = McpServerEntry {
        id: format!("mcp_{}", &Uuid::new_v4().simple().to_string()[..8]),
        name: name.to_string(),
        slug,
        transport,
        source: input.source,
        category: if input.category.trim().is_empty() {
            "general".to_string()
        } else {
            input.category.trim().to_string()
        },
        description: input.description.trim().to_string(),
        command: input.command.trim().to_string(),
        args: input.args,
        url: input.url.trim().to_string(),
        env: input.env,
        enabled: true,
        status: if needs_key {
            "needs_key".to_string()
        } else {
            "untested".to_string()
        },
        last_latency_ms: None,
        last_message: if needs_key {
            Some("Add COMPOSIO_API_KEY above to activate".to_string())
        } else {
            Some("Added to registry. Click Test to run live handshake.".to_string())
        },
        last_checked_at: None,
        server_info: None,
        created_at: Utc::now().to_rfc3339(),
    };

    let mut servers = list_servers(data_dir);
    servers.insert(0, entry.clone());
    save_servers(data_dir, &servers)?;
    Ok(entry)
}

pub fn toggle_server(data_dir: &Path, id: &str, enabled: bool) -> Result<McpServerEntry, String> {
    let mut servers = list_servers(data_dir);
    let target = servers
        .iter_mut()
        .find(|s| s.id == id)
        .ok_or_else(|| format!("MCP server '{}' not found", id))?;
    target.enabled = enabled;
    let cloned = target.clone();
    save_servers(data_dir, &servers)?;
    Ok(cloned)
}

pub fn delete_server(data_dir: &Path, id: &str) -> Result<usize, String> {
    let mut servers = list_servers(data_dir);
    let before = servers.len();
    servers.retain(|s| s.id != id);
    if servers.len() == before {
        return Err(format!("MCP server '{}' not found", id));
    }
    save_servers(data_dir, &servers)?;
    Ok(servers.len())
}

/// Performs a REAL MCP stdio JSON-RPC `initialize` handshake or HTTP/SSE probe.
pub async fn test_server(data_dir: &Path, id: &str) -> Result<McpTestResult, String> {
    let mut servers = list_servers(data_dir);
    let idx = servers
        .iter()
        .position(|s| s.id == id)
        .ok_or_else(|| format!("MCP server '{}' not found", id))?;
    let srv = servers[idx].clone();
    let cfg = load_config(data_dir);
    let checked_at = Utc::now().to_rfc3339();
    let t0 = Instant::now();

    let (ok, status, server_info, message) =
        if srv.source == "composio" && cfg.composio_api_key.trim().is_empty() {
            (
                false,
                "needs_key".to_string(),
                None,
                "COMPOSIO_API_KEY is not configured yet.".to_string(),
            )
        } else if srv.transport == "stdio" {
            test_stdio_handshake(&srv).await
        } else {
            test_http_probe(&srv, &cfg).await
        };

    let latency_ms = t0.elapsed().as_millis() as u64;
    servers[idx].status = status.clone();
    servers[idx].last_latency_ms = Some(latency_ms);
    servers[idx].last_message = Some(message.clone());
    servers[idx].last_checked_at = Some(checked_at.clone());
    servers[idx].server_info = server_info.clone();
    save_servers(data_dir, &servers)?;

    Ok(McpTestResult {
        id: id.to_string(),
        ok,
        status,
        latency_ms,
        server_info,
        message,
        checked_at,
    })
}

async fn test_stdio_handshake(srv: &McpServerEntry) -> (bool, String, Option<String>, String) {
    let mut cmd = Command::new(&srv.command);
    cmd.args(&srv.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    for (k, v) in &srv.env {
        cmd.env(k, v);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return (
                false,
                "error".to_string(),
                None,
                format!("Failed to launch '{}': {}", srv.command, e),
            );
        }
    };

    let Some(mut stdin) = child.stdin.take() else {
        return (
            false,
            "error".to_string(),
            None,
            "Could not open stdin for MCP stdio process".to_string(),
        );
    };
    let Some(stdout) = child.stdout.take() else {
        return (
            false,
            "error".to_string(),
            None,
            "Could not open stdout for MCP stdio process".to_string(),
        );
    };

    let init_req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": { "name": "InvariaGate", "version": "0.5.0" }
        }
    });
    let line = format!("{}\n", init_req);
    if let Err(e) = stdin.write_all(line.as_bytes()).await {
        let _ = child.kill().await;
        return (
            false,
            "error".to_string(),
            None,
            format!("Failed writing initialize request: {}", e),
        );
    }
    let _ = stdin.flush().await;

    let mut reader = BufReader::new(stdout).lines();
    let read_res = tokio::time::timeout(Duration::from_secs(5), reader.next_line()).await;
    let _ = child.kill().await;

    match read_res {
        Ok(Ok(Some(resp_line))) => {
            if let Ok(parsed) = serde_json::from_str::<Value>(&resp_line) {
                let s_name = parsed["result"]["serverInfo"]["name"]
                    .as_str()
                    .unwrap_or("mcp-stdio-server");
                let s_ver = parsed["result"]["serverInfo"]["version"]
                    .as_str()
                    .unwrap_or("unknown");
                let info = format!("{} v{}", s_name, s_ver);
                (
                    true,
                    "online".to_string(),
                    Some(info.clone()),
                    format!("MCP stdio handshake OK ({})", info),
                )
            } else {
                (
                    true,
                    "online".to_string(),
                    None,
                    "Process responded on stdout (non-JSON line received)".to_string(),
                )
            }
        }
        Ok(Ok(None)) => (
            false,
            "error".to_string(),
            None,
            "MCP stdio process exited before returning initialize response".to_string(),
        ),
        Ok(Err(e)) => (
            false,
            "error".to_string(),
            None,
            format!("Failed reading stdout: {}", e),
        ),
        Err(_) => (
            false,
            "error".to_string(),
            None,
            "Timed out after 5s waiting for MCP stdio initialize response".to_string(),
        ),
    }
}

async fn test_http_probe(
    srv: &McpServerEntry,
    cfg: &McpConfig,
) -> (bool, String, Option<String>, String) {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(6))
        .build()
        .unwrap_or_default();
    let mut req = client.get(&srv.url);
    if srv.source == "composio" && !cfg.composio_api_key.trim().is_empty() {
        req = req.header("x-api-key", cfg.composio_api_key.trim());
    }
    match req.send().await {
        Ok(resp) => {
            let code = resp.status().as_u16();
            let ok = resp.status().is_success() || code == 405 || code == 406;
            (
                ok,
                if ok { "online" } else { "error" }.to_string(),
                Some(format!("HTTP {}", code)),
                if ok {
                    format!("Endpoint reachable (HTTP {})", code)
                } else {
                    format!("Endpoint returned HTTP {}", code)
                },
            )
        }
        Err(e) => (
            false,
            "error".to_string(),
            None,
            format!("Connection failed: {}", e),
        ),
    }
}

pub fn builtin_marketplace_catalog() -> Vec<ComposioToolkitItem> {
    vec![
        ComposioToolkitItem {
            slug: "gmail".into(),
            name: "Gmail (Composio)".into(),
            description:
                "Read, search, draft, label, and reply to personal & business emails via Composio."
                    .into(),
            category: "Email".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/gmail".into(),
            logo: None,
            tools_count: Some(25),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "outlook".into(),
            name: "Outlook (Composio)".into(),
            description: "Manage Microsoft 365 & Outlook emails, calendar invites, and contacts."
                .into(),
            category: "Email".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/outlook".into(),
            logo: None,
            tools_count: Some(20),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "slack".into(),
            name: "Slack (Composio)".into(),
            description: "Send messages, monitor channels, search threads, and notify admins."
                .into(),
            category: "Messaging".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/slack".into(),
            logo: None,
            tools_count: Some(30),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "github".into(),
            name: "GitHub (Composio)".into(),
            description:
                "Triage issues, review PRs, inspect Actions runs, and read repository files.".into(),
            category: "Engineering".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/github".into(),
            logo: None,
            tools_count: Some(45),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "notion".into(),
            name: "Notion (Composio)".into(),
            description: "Query databases, create pages, and update company or personal docs."
                .into(),
            category: "Productivity".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/notion".into(),
            logo: None,
            tools_count: Some(18),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "googlecalendar".into(),
            name: "Google Calendar (Composio)".into(),
            description:
                "Check availability, create events, and coordinate schedules automatically.".into(),
            category: "Productivity".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/googlecalendar".into(),
            logo: None,
            tools_count: Some(12),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "linear".into(),
            name: "Linear (Composio)".into(),
            description: "Create, prioritize, and resolve engineering issues and cycles.".into(),
            category: "Engineering".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/linear".into(),
            logo: None,
            tools_count: Some(16),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "zendesk".into(),
            name: "Zendesk (Composio)".into(),
            description: "Read support tickets, post grounded updates, and manage customer queues."
                .into(),
            category: "Support".into(),
            transport: "http".into(),
            source: "composio".into(),
            command: String::new(),
            args: vec![],
            url: "https://backend.composio.dev/api/v3/toolkits/zendesk".into(),
            logo: None,
            tools_count: Some(14),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "stdio-filesystem".into(),
            name: "Filesystem (MCP stdio)".into(),
            description: "Local read/write filesystem MCP server over stdio JSON-RPC transport."
                .into(),
            category: "Local Tools".into(),
            transport: "stdio".into(),
            source: "mcp_stdio".into(),
            command: "npx".into(),
            args: vec![
                "-y".into(),
                "@modelcontextprotocol/server-filesystem".into(),
                ".".into(),
            ],
            url: String::new(),
            logo: None,
            tools_count: Some(11),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "stdio-memory".into(),
            name: "Memory Graph (MCP stdio)".into(),
            description: "Persistent knowledge-graph memory server over stdio JSON-RPC.".into(),
            category: "Local Tools".into(),
            transport: "stdio".into(),
            source: "mcp_stdio".into(),
            command: "npx".into(),
            args: vec!["-y".into(), "@modelcontextprotocol/server-memory".into()],
            url: String::new(),
            logo: None,
            tools_count: Some(9),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "stdio-fetch".into(),
            name: "Web Fetch (MCP stdio)".into(),
            description: "Fetch and convert web pages to Markdown over local MCP stdio.".into(),
            category: "Local Tools".into(),
            transport: "stdio".into(),
            source: "mcp_stdio".into(),
            command: "uvx".into(),
            args: vec!["mcp-server-fetch".into()],
            url: String::new(),
            logo: None,
            tools_count: Some(1),
            live_from_api: false,
        },
        ComposioToolkitItem {
            slug: "stdio-postgres".into(),
            name: "PostgreSQL (MCP stdio)".into(),
            description: "Read-only schema inspection and SELECT queries over local MCP stdio."
                .into(),
            category: "Data".into(),
            transport: "stdio".into(),
            source: "mcp_stdio".into(),
            command: "npx".into(),
            args: vec!["-y".into(), "@modelcontextprotocol/server-postgres".into()],
            url: String::new(),
            logo: None,
            tools_count: Some(1),
            live_from_api: false,
        },
    ]
}

/// Fetches real live Composio toolkits from backend.composio.dev/api/v3/toolkits when key is set.
/// Always includes local MCP stdio presets alongside live Composio results.
pub async fn fetch_composio_catalog(data_dir: &Path) -> ComposioCatalogResponse {
    let cfg = load_config(data_dir);
    let stdio_presets: Vec<ComposioToolkitItem> = builtin_marketplace_catalog()
        .into_iter()
        .filter(|i| i.source == "mcp_stdio")
        .collect();

    if cfg.composio_api_key.trim().is_empty() {
        let items = builtin_marketplace_catalog();
        return ComposioCatalogResponse {
            live_connected: false,
            source_note: "Showing quick-add presets (Composio + MCP stdio). Enter COMPOSIO_API_KEY above to load your live Composio account catalog.".to_string(),
            total: items.len(),
            items,
        };
    }

    let base = cfg.composio_base_url.trim_end_matches('/');
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .unwrap_or_default();

    let mut items: Vec<ComposioToolkitItem> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    let mut cursor: Option<String> = None;
    let mut last_error: Option<String> = None;

    for _page in 0..15 {
        let url = match &cursor {
            Some(c) if !c.is_empty() => format!("{}/api/v3/toolkits?limit=200&cursor={}", base, c),
            _ => format!("{}/api/v3/toolkits?limit=200", base),
        };
        match client
            .get(&url)
            .header("x-api-key", cfg.composio_api_key.trim())
            .send()
            .await
        {
            Ok(resp) if resp.status().is_success() => match resp.json::<Value>().await {
                Ok(json) => {
                    let raw_list = json["items"]
                        .as_array()
                        .or_else(|| json.as_array())
                        .cloned()
                        .unwrap_or_default();
                    if raw_list.is_empty() {
                        break;
                    }
                    for v in raw_list {
                        let Some(slug) = v["slug"].as_str().map(|s| s.to_string()) else {
                            continue;
                        };
                        if !seen.insert(slug.clone()) {
                            continue;
                        }
                        let name = v["name"].as_str().unwrap_or(&slug).to_string();
                        let desc = v["meta"]["description"]
                            .as_str()
                            .or_else(|| v["description"].as_str())
                            .unwrap_or("")
                            .to_string();
                        let cat = v["meta"]["categories"]
                            .as_array()
                            .and_then(|a| a.first())
                            .and_then(|c| c["name"].as_str().or_else(|| c.as_str()))
                            .unwrap_or("Composio")
                            .to_string();
                        let logo = v["meta"]["logo"].as_str().map(|s| s.to_string());
                        let tools_count = v["meta"]["tools_count"].as_u64();
                        items.push(ComposioToolkitItem {
                            url: format!("{}/api/v3/toolkits/{}", base, slug),
                            slug,
                            name,
                            description: desc,
                            category: cat,
                            transport: "http".into(),
                            source: "composio".into(),
                            command: String::new(),
                            args: vec![],
                            logo,
                            tools_count,
                            live_from_api: true,
                        });
                    }
                    let next = json["next_cursor"]
                        .as_str()
                        .or_else(|| json["nextCursor"].as_str())
                        .map(|s| s.to_string())
                        .filter(|s| !s.is_empty());
                    if next.is_none() || next == cursor {
                        break;
                    }
                    cursor = next;
                }
                Err(e) => {
                    last_error = Some(format!("Unexpected JSON from Composio API: {}", e));
                    break;
                }
            },
            Ok(resp) => {
                last_error = Some(format!(
                    "Composio API returned HTTP {}; verify COMPOSIO_API_KEY.",
                    resp.status().as_u16()
                ));
                break;
            }
            Err(e) => {
                last_error = Some(format!("Could not reach Composio API ({}).", e));
                break;
            }
        }
    }

    if !items.is_empty() {
        let live_count = items.len();
        items.extend(stdio_presets);
        return ComposioCatalogResponse {
            live_connected: true,
            source_note: format!(
                "Live Composio API connected ({} toolkits loaded) + local MCP stdio servers.",
                live_count
            ),
            total: items.len(),
            items,
        };
    }

    let fallback = builtin_marketplace_catalog();
    ComposioCatalogResponse {
        live_connected: false,
        source_note: format!(
            "{} Showing quick-add presets.",
            last_error.unwrap_or_else(|| "No toolkits returned.".to_string())
        ),
        total: fallback.len(),
        items: fallback,
    }
}

/// Builds a concise live summary of currently enabled MCP servers for the autonomous Worker's system prompt.
pub fn build_worker_mcp_context(data_dir: &Path) -> String {
    let enabled: Vec<McpServerEntry> = list_servers(data_dir)
        .into_iter()
        .filter(|s| s.enabled)
        .collect();
    if enabled.is_empty() {
        return "Connected MCP servers: NONE currently enabled. Users can add/enable Composio or MCP stdio servers in MCP Marketplace.".to_string();
    }
    let mut lines = vec![format!(
        "Connected & enabled MCP servers ({}):",
        enabled.len()
    )];
    for s in enabled.iter().take(30) {
        lines.push(format!(
            "- slug=`{}` name=\"{}\" transport=`{}` source=`{}` status=`{}`",
            s.slug, s.name, s.transport, s.source, s.status
        ));
    }
    lines.push(
        "Use `mcp_list_server_tools` to discover exact tool names & schemas before calling `mcp_call_tool`. Read-only/safe calls run autonomously; mutating or high-risk calls pause for Human Approval automatically.".to_string(),
    );
    lines.join("\n")
}

fn find_enabled_server(data_dir: &Path, server_ref: &str) -> Result<McpServerEntry, String> {
    let needle = server_ref.trim().to_lowercase();
    let servers = list_servers(data_dir);
    let srv = servers
        .into_iter()
        .find(|s| {
            s.id.to_lowercase() == needle
                || s.slug.to_lowercase() == needle
                || s.name.to_lowercase() == needle
        })
        .ok_or_else(|| format!("MCP server '{}' not found in registry", server_ref))?;
    if !srv.enabled {
        return Err(format!("MCP server '{}' is currently disabled", srv.name));
    }
    Ok(srv)
}

async fn stdio_jsonrpc_exchange(
    srv: &McpServerEntry,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    let mut cmd = Command::new(&srv.command);
    cmd.args(&srv.args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    for (k, v) in &srv.env {
        cmd.env(k, v);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to launch MCP stdio '{}': {}", srv.command, e))?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Could not open stdin for MCP stdio process".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Could not open stdout for MCP stdio process".to_string())?;
    let mut reader = BufReader::new(stdout).lines();

    let init_req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "initialize",
        "params": {
            "protocolVersion": "2024-11-05",
            "capabilities": {},
            "clientInfo": { "name": "InvariaGate", "version": "0.5.2" }
        }
    });
    stdin
        .write_all(format!("{}\n", init_req).as_bytes())
        .await
        .map_err(|e| e.to_string())?;
    stdin.flush().await.map_err(|e| e.to_string())?;

    // Wait for initialize response (id=1)
    let _ = tokio::time::timeout(Duration::from_secs(6), reader.next_line())
        .await
        .map_err(|_| "Timed out waiting for MCP initialize response".to_string())?
        .map_err(|e| e.to_string())?;

    // Send initialized notification
    let initialized = json!({
        "jsonrpc": "2.0",
        "method": "notifications/initialized"
    });
    let _ = stdin
        .write_all(format!("{}\n", initialized).as_bytes())
        .await;
    let _ = stdin.flush().await;

    // Send requested method (id=2)
    let req = json!({
        "jsonrpc": "2.0",
        "id": 2,
        "method": method,
        "params": params
    });
    stdin
        .write_all(format!("{}\n", req).as_bytes())
        .await
        .map_err(|e| e.to_string())?;
    stdin.flush().await.map_err(|e| e.to_string())?;

    let mut result_val = Err("MCP stdio process exited before responding".to_string());
    for _ in 0..8 {
        match tokio::time::timeout(Duration::from_secs(8), reader.next_line()).await {
            Ok(Ok(Some(line))) => {
                if let Ok(parsed) = serde_json::from_str::<Value>(&line) {
                    if parsed.get("id").and_then(|v| v.as_i64()) == Some(2) {
                        if let Some(err) = parsed.get("error") {
                            result_val = Err(format!("MCP error: {}", err));
                        } else {
                            result_val = Ok(parsed.get("result").cloned().unwrap_or(json!({})));
                        }
                        break;
                    }
                }
            }
            Ok(Ok(None)) => break,
            Ok(Err(e)) => {
                result_val = Err(format!("MCP stdout read error: {}", e));
                break;
            }
            Err(_) => {
                result_val = Err(format!("Timed out waiting for MCP '{}'", method));
                break;
            }
        }
    }

    let _ = child.kill().await;
    result_val
}

/// Discovers real tool names & schemas from an enabled MCP server (`stdio` JSON-RPC or Composio/HTTP).
pub async fn list_server_tools(data_dir: &Path, server_ref: &str) -> Result<Value, String> {
    let srv = find_enabled_server(data_dir, server_ref)?;
    if srv.transport == "stdio" {
        let cache_key = format!("{}|{}|{}", srv.id, srv.command, srv.args.join(" "));
        if let Ok(guard) = stdio_tools_cache().lock() {
            if let Some((ts, cached)) = guard.get(&cache_key) {
                if ts.elapsed() < STDIO_TOOLS_CACHE_TTL {
                    return Ok(cached.clone());
                }
            }
        }
        let res = stdio_jsonrpc_exchange(&srv, "tools/list", json!({})).await?;
        let tools = res.get("tools").cloned().unwrap_or_else(|| json!([]));
        let payload = json!({
            "server": srv.slug,
            "name": srv.name,
            "transport": "stdio",
            "tools": tools
        });
        if let Ok(mut guard) = stdio_tools_cache().lock() {
            guard.insert(cache_key, (Instant::now(), payload.clone()));
        }
        return Ok(payload);
    }

    let cfg = load_config(data_dir);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .unwrap_or_default();

    if srv.source == "composio" {
        if cfg.composio_api_key.trim().is_empty() {
            return Err(
                "COMPOSIO_API_KEY is not configured in Settings -> Providers -> MCP".to_string(),
            );
        }
        let base = cfg.composio_base_url.trim_end_matches('/');
        let url = format!("{}/api/v3/tools?toolkit_slug={}&limit=40", base, srv.slug);
        let resp = client
            .get(&url)
            .header("x-api-key", cfg.composio_api_key.trim())
            .send()
            .await
            .map_err(|e| format!("Composio tools request failed: {}", e))?;
        let code = resp.status().as_u16();
        if !resp.status().is_success() {
            return Err(format!("Composio tools endpoint returned HTTP {}", code));
        }
        let body: Value = resp.json().await.map_err(|e| e.to_string())?;
        let tools = body["items"].as_array().cloned().unwrap_or_default();
        let compact: Vec<Value> = tools
            .into_iter()
            .map(|t| {
                json!({
                    "name": t["slug"].as_str().or_else(|| t["name"].as_str()).unwrap_or(""),
                    "description": t["description"].as_str().unwrap_or(""),
                    "inputSchema": t["input_parameters"].clone()
                })
            })
            .collect();
        return Ok(json!({
            "server": srv.slug,
            "name": srv.name,
            "transport": "composio",
            "count": compact.len(),
            "tools": compact
        }));
    }

    // Generic HTTP/SSE MCP endpoint: try JSON-RPC tools/list
    let req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/list",
        "params": {}
    });
    let resp = client
        .post(&srv.url)
        .json(&req)
        .send()
        .await
        .map_err(|e| format!("HTTP MCP tools/list failed: {}", e))?;
    let body: Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(json!({
        "server": srv.slug,
        "name": srv.name,
        "transport": srv.transport,
        "tools": body["result"]["tools"].clone()
    }))
}

/// Executes a real tool call on an enabled MCP server (`stdio` JSON-RPC or Composio/HTTP).
pub async fn call_server_tool(
    data_dir: &Path,
    server_ref: &str,
    tool_name: &str,
    arguments: Value,
) -> Result<Value, String> {
    let srv = find_enabled_server(data_dir, server_ref)?;
    if srv.transport == "stdio" {
        let res = stdio_jsonrpc_exchange(
            &srv,
            "tools/call",
            json!({ "name": tool_name, "arguments": arguments }),
        )
        .await?;
        return Ok(json!({
            "server": srv.slug,
            "tool": tool_name,
            "transport": "stdio",
            "result": res
        }));
    }

    let cfg = load_config(data_dir);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .unwrap_or_default();

    if srv.source == "composio" {
        if cfg.composio_api_key.trim().is_empty() {
            return Err(
                "COMPOSIO_API_KEY is not configured in Settings -> Providers -> MCP".to_string(),
            );
        }
        let base = cfg.composio_base_url.trim_end_matches('/');
        let url = format!("{}/api/v3/tools/execute/{}", base, tool_name);
        let resp = client
            .post(&url)
            .header("x-api-key", cfg.composio_api_key.trim())
            .json(&json!({
                "user_id": cfg.composio_user_id,
                "arguments": arguments
            }))
            .send()
            .await
            .map_err(|e| format!("Composio tool execute failed: {}", e))?;
        let code = resp.status().as_u16();
        let body: Value = resp
            .json()
            .await
            .unwrap_or_else(|_| json!({ "status": code }));
        if !(200..300).contains(&code) {
            return Err(format!("Composio execute returned HTTP {}: {}", code, body));
        }
        return Ok(json!({
            "server": srv.slug,
            "tool": tool_name,
            "transport": "composio",
            "result": body
        }));
    }

    let req = json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "tools/call",
        "params": { "name": tool_name, "arguments": arguments }
    });
    let resp = client
        .post(&srv.url)
        .json(&req)
        .send()
        .await
        .map_err(|e| format!("HTTP MCP tools/call failed: {}", e))?;
    let body: Value = resp.json().await.map_err(|e| e.to_string())?;
    Ok(json!({
        "server": srv.slug,
        "tool": tool_name,
        "transport": srv.transport,
        "result": body["result"].clone()
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn saves_masks_config_and_manages_servers() {
        let dir = tempdir().unwrap();
        let saved = save_config(
            dir.path(),
            Some("cmp_live_secret_123456".into()),
            Some("user_acme".into()),
            None,
        )
        .unwrap();
        assert!(saved.composio_configured);
        assert!(saved.composio_api_key_masked.contains("****"));
        assert!(!saved.composio_api_key_masked.contains("secret"));

        let added = add_server(
            dir.path(),
            McpServerInput {
                name: "Filesystem (MCP stdio)".into(),
                slug: "stdio-filesystem".into(),
                transport: "stdio".into(),
                source: "mcp_stdio".into(),
                category: "Local Tools".into(),
                description: "Local files".into(),
                command: "npx".into(),
                args: vec![
                    "-y".into(),
                    "@modelcontextprotocol/server-filesystem".into(),
                ],
                url: String::new(),
                env: BTreeMap::new(),
            },
        )
        .unwrap();
        assert_eq!(added.status, "untested");
        assert_eq!(list_servers(dir.path()).len(), 1);

        let toggled = toggle_server(dir.path(), &added.id, false).unwrap();
        assert!(!toggled.enabled);

        let remaining = delete_server(dir.path(), &added.id).unwrap();
        assert_eq!(remaining, 0);
    }

    #[tokio::test]
    async fn stdio_test_reports_missing_binary_cleanly() {
        let dir = tempdir().unwrap();
        let srv = add_server(
            dir.path(),
            McpServerInput {
                name: "Missing Binary".into(),
                slug: "missing-bin".into(),
                transport: "stdio".into(),
                source: "custom".into(),
                category: "Local Tools".into(),
                description: "".into(),
                command: "nonexistent_invariagate_mcp_binary_xyz".into(),
                args: vec![],
                url: String::new(),
                env: BTreeMap::new(),
            },
        )
        .unwrap();
        let res = test_server(dir.path(), &srv.id).await.unwrap();
        assert!(!res.ok);
        assert_eq!(res.status, "error");
        assert!(res.message.contains("Failed to launch"));
    }

    #[test]
    fn catalog_includes_composio_and_mcp_stdio() {
        let items = builtin_marketplace_catalog();
        assert!(items.iter().any(|i| i.source == "composio"));
        assert!(items.iter().any(|i| i.transport == "stdio"));
    }

    #[test]
    fn worker_mcp_context_reflects_enabled_servers_only() {
        let dir = tempdir().unwrap();
        let empty_ctx = build_worker_mcp_context(dir.path());
        assert!(empty_ctx.contains("NONE"));

        let s1 = add_server(
            dir.path(),
            McpServerInput {
                name: "Gmail (Composio)".into(),
                slug: "gmail".into(),
                transport: "http".into(),
                source: "composio".into(),
                category: "Email".into(),
                description: "Email".into(),
                command: String::new(),
                args: vec![],
                url: "https://backend.composio.dev/api/v3/toolkits/gmail".into(),
                env: BTreeMap::new(),
            },
        )
        .unwrap();
        let s2 = add_server(
            dir.path(),
            McpServerInput {
                name: "Memory (MCP stdio)".into(),
                slug: "stdio-memory".into(),
                transport: "stdio".into(),
                source: "mcp_stdio".into(),
                category: "Local".into(),
                description: "Memory".into(),
                command: "npx".into(),
                args: vec!["-y".into(), "@modelcontextprotocol/server-memory".into()],
                url: String::new(),
                env: BTreeMap::new(),
            },
        )
        .unwrap();
        toggle_server(dir.path(), &s2.id, false).unwrap();

        let ctx = build_worker_mcp_context(dir.path());
        assert!(ctx.contains("gmail"));
        assert!(!ctx.contains("stdio-memory"));
        assert!(find_enabled_server(dir.path(), &s1.slug).is_ok());
        assert!(find_enabled_server(dir.path(), &s2.slug).is_err());
    }
}
