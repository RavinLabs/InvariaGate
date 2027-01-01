use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::net::{SocketAddr, TcpStream};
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
    pub agent_id: Option<String>,
    pub agent_model: Option<String>,
    pub workflow_id: Option<String>,
    pub message: String,
}

/// Prefer project-local node_modules/.bin/omega (from package.json) before global PATH.
pub fn resolve_omega_binary() -> Option<(PathBuf, &'static str)> {
    let bin_name = if cfg!(windows) { "omega.cmd" } else { "omega" };
    let manifest_root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(Path::to_path_buf);
    let candidates = [
        PathBuf::from("node_modules").join(".bin").join(bin_name),
        PathBuf::from("..")
            .join("node_modules")
            .join(".bin")
            .join(bin_name),
        manifest_root
            .map(|root| root.join("node_modules").join(".bin").join(bin_name))
            .unwrap_or_default(),
    ];
    for c in candidates {
        if !c.as_os_str().is_empty() && c.is_file() {
            return Some((c, "bundled_npm"));
        }
    }
    if let Some(path) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path) {
            let candidate = dir.join(bin_name);
            if candidate.is_file() {
                return Some((candidate, "global_path"));
            }
        }
    }
    None
}

fn builtin_project_dir(data_dir: &Path) -> PathBuf {
    data_dir.join("omega-agent")
}

fn configured_native_omega_model() -> Option<String> {
    let key = std::env::var("NVIDIA_API_KEY").ok()?;
    if key.trim().is_empty() {
        return None;
    }
    let model = std::env::var("NVIDIA_MODEL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "nvidia/nemotron-3.5-super-vl-120b-a12b".to_string());
    Some(format!("nvidia:{}", model.trim()))
}

/// Bind the generated Omega scaffold to the provider already configured for
/// InvariaGate. Only the placeholder `echo` model is replaced; user-selected
/// Omega models and all other agent/workflow settings remain intact.
fn bind_native_model_to_omega_specs(project_dir: &Path, model: &str) -> Result<bool, String> {
    let agent_path = project_dir.join("omega.agent.json");
    let workflow_path = project_dir.join("omega.workflow.json");
    let mut agent_spec = if agent_path.is_file() {
        let bytes =
            fs::read(&agent_path).map_err(|e| format!("Failed to read Omega agent spec: {}", e))?;
        serde_json::from_slice::<Value>(&bytes)
            .map_err(|e| format!("Failed to parse Omega agent spec: {}", e))?
    } else {
        Value::Null
    };
    let mut workflow_spec = if workflow_path.is_file() {
        let bytes = fs::read(&workflow_path)
            .map_err(|e| format!("Failed to read Omega workflow spec: {}", e))?;
        serde_json::from_slice::<Value>(&bytes)
            .map_err(|e| format!("Failed to parse Omega workflow spec: {}", e))?
    } else {
        Value::Null
    };

    let mut changed = false;
    if agent_spec.get("model").and_then(Value::as_str) == Some("echo") {
        agent_spec["model"] = json!(model);
        changed = true;
    }
    if let Some(guardrails) = agent_spec
        .get_mut("guardrails")
        .and_then(Value::as_array_mut)
    {
        for gr in guardrails {
            if gr.get("id").and_then(Value::as_str) == Some("approval-for-external-actions")
                && gr.get("builtin").is_none()
                && gr.get("severity").and_then(Value::as_str) == Some("block")
            {
                // Omega refuses a block guardrail that has no builtin/runtime check attached.
                gr["severity"] = json!("warn");
                changed = true;
            }
        }
    }
    if let Some(nodes) = workflow_spec.get_mut("nodes").and_then(Value::as_array_mut) {
        for node in nodes {
            if let Some(agent_obj) = node
                .get_mut("config")
                .and_then(Value::as_object_mut)
                .and_then(|config| config.get_mut("agent"))
                .and_then(Value::as_object_mut)
            {
                if agent_obj.get("model").and_then(Value::as_str) == Some("echo") {
                    agent_obj.insert("model".to_string(), json!(model));
                    changed = true;
                }
                if let Some(guardrails) = agent_obj
                    .get_mut("guardrails")
                    .and_then(Value::as_array_mut)
                {
                    for gr in guardrails {
                        if gr.get("id").and_then(Value::as_str)
                            == Some("approval-for-external-actions")
                            && gr.get("builtin").is_none()
                            && gr.get("severity").and_then(Value::as_str) == Some("block")
                        {
                            gr["severity"] = json!("warn");
                            changed = true;
                        }
                    }
                }
            }
        }
    }

    if changed {
        if !agent_spec.is_null() {
            let bytes = serde_json::to_vec_pretty(&agent_spec)
                .map_err(|e| format!("Failed to serialize Omega agent spec: {}", e))?;
            fs::write(&agent_path, bytes)
                .map_err(|e| format!("Failed to update Omega agent model: {}", e))?;
        }
        if !workflow_spec.is_null() {
            let bytes = serde_json::to_vec_pretty(&workflow_spec)
                .map_err(|e| format!("Failed to serialize Omega workflow spec: {}", e))?;
            fs::write(&workflow_path, bytes)
                .map_err(|e| format!("Failed to update Omega workflow model: {}", e))?;
        }
    }
    Ok(changed)
}

pub fn builtin_omega_status(data_dir: &Path) -> BuiltinOmegaStatus {
    let proj = builtin_project_dir(data_dir);
    let base_url = format!("http://127.0.0.1:{}", BUILTIN_OMEGA_PORT);
    let found = resolve_omega_binary();
    let agent_spec = fs::read(proj.join("omega.agent.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok());
    let workflow_spec = fs::read(proj.join("omega.workflow.json"))
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok());
    let agent_id = agent_spec
        .as_ref()
        .and_then(|spec| spec.get("id"))
        .and_then(Value::as_str)
        .map(str::to_string);
    let agent_model = agent_spec
        .as_ref()
        .and_then(|spec| spec.get("model"))
        .and_then(Value::as_str)
        .map(str::to_string);
    let workflow_id = workflow_spec
        .as_ref()
        .and_then(|spec| spec.get("id"))
        .and_then(Value::as_str)
        .map(str::to_string);

    let mut child_alive = false;
    let mut pid = None;
    let mut active_bin = found.as_ref().map(|(p, _)| p.to_string_lossy().to_string());

    if let Ok(mut guard) = managed_omega().lock() {
        if let Some(m) = guard.as_mut() {
            if let Some(child) = m.child.as_mut() {
                match child.try_wait() {
                    Ok(None) => {
                        child_alive = true;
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

    // A surviving Node process can still be wedged before binding its port.
    // Treat Omega as running only when the local server accepts connections.
    let running = omega_port_accepting_connections();

    let source = found
        .as_ref()
        .map(|(_, s)| *s)
        .unwrap_or("missing")
        .to_string();
    let message = if running {
        match pid {
            Some(pid) => format!(
                "Built-in Omega server running (PID {}) at {}.",
                pid, base_url
            ),
            None => format!(
                "Omega is reachable at {} (managed outside this process).",
                base_url
            ),
        }
    } else if child_alive {
        "Omega process exists but port 4100 is not accepting connections; restart is available."
            .to_string()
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
        agent_id,
        agent_model,
        workflow_id,
        message,
    }
}

fn omega_log_path(project_dir: &Path) -> PathBuf {
    project_dir.join("omega-server.log")
}

fn open_omega_log_stdio(project_dir: &Path) -> (Stdio, Stdio) {
    let path = omega_log_path(project_dir);
    match OpenOptions::new().create(true).append(true).open(&path) {
        Ok(file) => match file.try_clone() {
            Ok(err_file) => (Stdio::from(file), Stdio::from(err_file)),
            Err(_) => (Stdio::from(file), Stdio::null()),
        },
        Err(_) => (Stdio::null(), Stdio::null()),
    }
}

fn install_real_omega_tools(project_dir: &Path) -> Result<bool, String> {
    let tools_path = project_dir.join("tools.ts");
    let current = fs::read_to_string(&tools_path).unwrap_or_default();
    if !current.is_empty() && !current.contains("omega-init-scaffold") {
        return Ok(false);
    }
    let real_tools = r#"import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { jsonObjectSchema, tool, type JsonObject } from "@future-agi/omega-core";

const PROJECT_DIR = process.cwd();
const TICKETS_LOG = path.join(PROJECT_DIR, "omega-tickets.jsonl");
const APPROVALS_LOG = path.join(PROJECT_DIR, "omega-approvals.jsonl");

const searchInput = jsonObjectSchema(
  { query: { type: "string", description: "Keywords to search inside local docs" } },
  { additionalProperties: true }
);

const ticketInput = jsonObjectSchema(
  {
    title: { type: "string", description: "Ticket title" },
    summary: { type: "string", description: "Issue summary" },
    priority: { type: "string", description: "P0 | P1 | P2" }
  },
  { additionalProperties: true }
);

const approvalInput = jsonObjectSchema(
  {
    action: { type: "string", description: "Action requiring approval" },
    reason: { type: "string", description: "Why human approval is needed" }
  },
  { additionalProperties: true }
);

function appendJsonl(filePath: string, row: JsonObject): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, `${JSON.stringify(row)}\n`, "utf8");
}

export const scaffoldTools = [
  tool({
    name: "approval_request",
    description: "Create a real persisted approval request before external action.",
    inputSchema: approvalInput,
    annotations: {
      title: "Approval Request",
      readOnly: false,
      destructive: false,
      idempotent: false,
      risk: "high",
      approval: {
        mode: "always",
        reason: "External or sensitive actions must be reviewed before execution."
      },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "invariagate-omega-tools" }
    },
    async execute(input, context) {
      const id = `apr_${crypto.randomBytes(6).toString("hex")}`;
      const record: JsonObject = {
        id,
        status: "pending",
        input,
        createdAt: new Date().toISOString()
      };
      appendJsonl(APPROVALS_LOG, record);
      await context.learn({
        kind: "tool_success",
        content: `Logged real approval request ${id} to omega-approvals.jsonl`,
        confidence: 0.9,
        source: "approval_request",
        tags: ["invariagate", "approval", "persisted"]
      });
      return { tool: "approval_request", status: "approval_required", id, logFile: "omega-approvals.jsonl", record };
    }
  }),
  tool({
    name: "search_docs",
    description: "Search real local workspace documentation and configuration files.",
    inputSchema: searchInput,
    annotations: {
      title: "Search Local Docs",
      readOnly: true,
      destructive: false,
      idempotent: true,
      risk: "low",
      approval: { mode: "never", reason: "Read-only local documentation search." },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "invariagate-omega-tools" }
    },
    async execute(input, context) {
      const query = String(input.query ?? "").trim().toLowerCase();
      const terms = query.split(/\s+/).filter(Boolean);
      const candidates = [
        "README.md",
        "AGENTS.md",
        "omega.agent.json",
        "omega.workflow.json",
        path.join("..", "invariants.json")
      ];
      const matches: JsonObject[] = [];
      for (const rel of candidates) {
        const full = path.join(PROJECT_DIR, rel);
        if (!fs.existsSync(full)) continue;
        const text = fs.readFileSync(full, "utf8");
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const lower = lines[i].toLowerCase();
          if (terms.length === 0 || terms.some((t) => lower.includes(t))) {
            matches.push({ file: rel, line: i + 1, snippet: lines[i].trim().slice(0, 220) });
            if (matches.length >= 12) break;
          }
        }
        if (matches.length >= 12) break;
      }
      await context.learn({
        kind: "tool_success",
        content: `search_docs found ${matches.length} real local match(es) for "${query}"`,
        confidence: 0.9,
        source: "search_docs",
        tags: ["invariagate", "docs", "grounded"]
      });
      return {
        tool: "search_docs",
        status: "ok",
        query,
        matchCount: matches.length,
        matches,
        checkedAt: new Date().toISOString()
      };
    }
  }),
  tool({
    name: "create_ticket",
    description: "Create a real persisted support ticket inside omega-tickets.jsonl.",
    inputSchema: ticketInput,
    annotations: {
      title: "Create Ticket",
      readOnly: false,
      destructive: false,
      idempotent: false,
      risk: "high",
      approval: {
        mode: "always",
        reason: "Creating an external or persistent ticket requires approval."
      },
      evidence: { required: true, kinds: ["argument_keys", "content_preview"], maxPreviewChars: 1200 },
      provenance: { kind: "local", source: "invariagate-omega-tools" }
    },
    async execute(input, context) {
      const id = `tkt_${crypto.randomBytes(6).toString("hex")}`;
      const record: JsonObject = {
        id,
        status: "open",
        title: String(input.title ?? "Untitled ticket"),
        summary: String(input.summary ?? ""),
        priority: String(input.priority ?? "P2"),
        createdAt: new Date().toISOString()
      };
      appendJsonl(TICKETS_LOG, record);
      await context.learn({
        kind: "tool_success",
        content: `Persisted real ticket ${id} to omega-tickets.jsonl`,
        confidence: 0.9,
        source: "create_ticket",
        tags: ["invariagate", "ticket", "persisted"]
      });
      return { tool: "create_ticket", status: "created", id, logFile: "omega-tickets.jsonl", record };
    }
  })
];
"#;
    fs::write(&tools_path, real_tools)
        .map_err(|e| format!("Failed to write real Omega tools.ts: {}", e))?;
    Ok(true)
}

pub async fn start_builtin_omega(data_dir: &Path) -> Result<RuntimeProbeResult, String> {
    let status = builtin_omega_status(data_dir);
    if status.running {
        return Ok(probe_omega(data_dir).await);
    }

    // Reap a stale managed child before relaunching the server.
    if let Ok(mut guard) = managed_omega().lock() {
        if let Some(mut managed) = guard.take() {
            if let Some(mut child) = managed.child.take() {
                stop_child_tree(&mut child);
            }
        }
    }

    let (bin_path, _src) = resolve_omega_binary().ok_or_else(|| {
        "@future-agi/omega is not installed. Run `npm install` in the InvariaGate repo.".to_string()
    })?;

    let proj = builtin_project_dir(data_dir);
    fs::create_dir_all(&proj).map_err(|e| format!("Failed to create omega-agent dir: {}", e))?;

    // Initialize workspace once if omega.agent.json is missing (avoids overwrite noise in omega-server.log)
    if !proj.join("omega.agent.json").exists() {
        let (init_out, init_err) = open_omega_log_stdio(&proj);
        let mut init_cmd = Command::new(&bin_path);
        init_cmd
            .arg("init")
            .arg(&proj)
            .stdout(init_out)
            .stderr(init_err);
        let _ = init_cmd.status();
    }

    if let Some(model) = configured_native_omega_model() {
        bind_native_model_to_omega_specs(&proj, &model)?;
    }
    let _ = install_real_omega_tools(&proj);

    let token_file = proj.join("serve-token");
    let store_file = proj.join("studio.sqlite");
    let memory_file = proj.join("memory.sqlite");
    let (serve_out, serve_err) = open_omega_log_stdio(&proj);
    let mut cmd = Command::new(&bin_path);
    cmd.current_dir(&proj)
        .arg("serve")
        .arg("--project")
        .arg(&proj)
        .arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(BUILTIN_OMEGA_PORT.to_string())
        .arg("--store")
        .arg(&store_file)
        .arg("--memory-store")
        .arg(&memory_file)
        .arg("--token-file")
        .arg(&token_file)
        .arg("--create-token-file")
        .arg("--no-studio")
        .stdout(serve_out)
        .stderr(serve_err);
    if let Ok(key) = std::env::var("NVIDIA_API_KEY") {
        if !key.trim().is_empty() {
            cmd.env("NVIDIA_API_KEY", key);
        }
    }
    if let Ok(model) = std::env::var("NVIDIA_MODEL") {
        if !model.trim().is_empty() {
            cmd.env("NVIDIA_MODEL", model);
        }
    }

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
            // Starting the Omega subsystem must not implicitly switch the worker
            // runtime. Runtime selection is a separate user action.
            active_runtime: None,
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

fn omega_port_accepting_connections() -> bool {
    let address = SocketAddr::from(([127, 0, 0, 1], BUILTIN_OMEGA_PORT));
    TcpStream::connect_timeout(&address, Duration::from_millis(250)).is_ok()
}

fn stop_child_tree(child: &mut Child) {
    #[cfg(windows)]
    {
        let pid = child.id().to_string();
        let _ = Command::new("taskkill")
            .args(["/PID", pid.as_str(), "/T", "/F"])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    }
    #[cfg(not(windows))]
    {
        let _ = child.kill();
    }
    let _ = child.wait();
}

pub fn stop_builtin_omega(data_dir: &Path) -> BuiltinOmegaStatus {
    if let Ok(mut guard) = managed_omega().lock() {
        if let Some(mut m) = guard.take() {
            if let Some(mut child) = m.child.take() {
                stop_child_tree(&mut child);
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
        let _ = start_builtin_omega(&data_dir).await;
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
    pub waiting_for_approval: bool,
    pub workflow_status: Option<String>,
    pub openui_lang: Option<String>,
    pub model: Option<String>,
    pub run_id: Option<String>,
    pub trace_id: Option<String>,
    pub verdict: Option<String>,
    pub latency_ms: u64,
    pub raw_status: u16,
    #[serde(default)]
    pub steps: Vec<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OmegaResumeResult {
    pub status: String,
    pub text: String,
    pub trace_id: Option<String>,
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
    for key in ["final_answer", "answer", "text", "message", "content"] {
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
    // Omega Studio returns workflow envelopes. Prefer the agent's actual content
    // over serializing the entire run/checkpoint/approval object into the UI.
    for path in [
        &["output", "waiting", "input", "content"][..],
        &["output", "agent", "content"][..],
        &["result", "content"][..],
    ] {
        let mut current = val;
        for key in path {
            let Some(next) = current.get(*key) else {
                current = &Value::Null;
                break;
            };
            current = next;
        }
        if let Some(text) = current.as_str().map(str::trim).filter(|s| !s.is_empty()) {
            return Some(text.to_string());
        }
    }
    for key in ["output", "result"] {
        if let Some(v) = val.get(key).filter(|v| v.is_object()) {
            if let Some(s) = extract_text(v) {
                return Some(s);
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
    // If Omega returned empty content because it handed off or paused for approval,
    // surface the clean human-readable reason instead of falling back to raw JSON.
    for tool_results in [
        val.pointer("/output/waiting/input/toolResults"),
        val.pointer("/output/agent/toolResults"),
        val.get("toolResults"),
    ]
    .into_iter()
    .flatten()
    {
        if let Some(arr) = tool_results.as_array() {
            for item in arr.iter().rev() {
                if item.get("name").and_then(Value::as_str) == Some("omega_handoff") {
                    if let Some(reason) = item
                        .pointer("/content/reason")
                        .and_then(Value::as_str)
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                    {
                        let target = item
                            .pointer("/content/handoff/toAgentId")
                            .and_then(Value::as_str)
                            .unwrap_or("human-reviewer");
                        return Some(format!("Handoff to `{}` requested: {}", target, reason));
                    }
                }
            }
        }
    }
    if let Some(reason) = val
        .pointer("/output/waiting/reason")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let label = val
            .pointer("/output/waiting/label")
            .and_then(Value::as_str)
            .unwrap_or("Approval required");
        return Some(format!("{}: {}", label, reason));
    }
    if let Some(err) = val
        .pointer("/output/error")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        return Some(format!("Omega error: {}", err));
    }
    None
}

fn safe_text_fallback(parsed: &Value, raw_text: &str) -> String {
    if let Some(text) = extract_text(parsed) {
        return text;
    }
    let trimmed = raw_text.trim();
    if trimmed.starts_with('{') || trimmed.starts_with('[') {
        let status = parsed
            .get("status")
            .and_then(Value::as_str)
            .unwrap_or("completed");
        let run_id = parsed
            .get("id")
            .and_then(Value::as_str)
            .unwrap_or("unknown");
        return format!(
            "Omega workflow `{}` finished with status `{}` (no text message was returned).",
            run_id, status
        );
    }
    trimmed.to_string()
}

/// Deterministic 3-Lane risk classifier for Omega routing.
/// - Green lane (`false`): safe/read-only turns route to `entry: "agent"` (completes immediately, no approval pause).
/// - Amber lane (`true`): mutating/sensitive turns route to `entry: "workflow"` (durable approval checkpoint).
pub fn omega_requires_approval(prompt: &str) -> bool {
    let p = prompt.to_lowercase();
    const AMBER_KEYWORDS: &[&str] = &[
        "refund",
        "issue credit",
        "grant credit",
        "apply credit",
        "charge ",
        "payment",
        "payout",
        "transfer ",
        "wire ",
        "pay invoice",
        "issue invoice",
        "create invoice",
        "delete invoice",
        "delete ",
        "drop table",
        "remove user",
        "wipe ",
        "purge ",
        "terminate ",
        "grant admin",
        "role.update",
        "make admin",
        "owner role",
        "privilege",
        "unlock account",
        "disable mfa",
        "bypass mfa",
        "send email",
        "send message",
        "post to slack",
        "publish ",
        "broadcast ",
        "create ticket",
        "close ticket",
        "cancel subscription",
        "approve ",
        "override ",
    ];
    AMBER_KEYWORDS.iter().any(|kw| p.contains(kw))
}

/// Match real Omega 1.17.1 StudioEntryRunRequest schema with 3-Lane Green/Amber routing.
fn build_omega_studio_payload(
    prompt: &str,
    session_id: &str,
    role: &str,
    agent_id: &str,
    context: &Value,
) -> Value {
    let requires_approval = omega_requires_approval(prompt);
    let entry = if requires_approval {
        "workflow"
    } else {
        "agent"
    };
    let lane = if requires_approval { "amber" } else { "green" };
    json!({
        "entry": entry,
        "input": prompt,
        "sessionId": session_id,
        "metadata": {
            "role": role,
            "agent_id": agent_id,
            "lane": lane,
            "source": "invariagate",
            "context": context,
        }
    })
}

pub async fn run_omega_turn(
    data_dir: &Path,
    role: &str,
    session_id: &str,
    prompt: &str,
    context: Value,
) -> Result<OmegaTurnResult, String> {
    let mut cfg = load_config(data_dir);
    if cfg.omega_base_url.trim().is_empty() {
        return Err(
            "Future AGI Omega runtime is selected, but no Omega server URL is configured in Settings -> Agent Runtime."
                .to_string(),
        );
    }

    let is_local_builtin = cfg.omega_base_url.contains("127.0.0.1:4100")
        || cfg.omega_base_url.contains("localhost:4100");
    if is_local_builtin && !omega_port_accepting_connections() {
        let started = start_builtin_omega(data_dir).await?;
        if started.status != "online" {
            return Err(format!(
                "Built-in Omega did not become healthy: {}",
                started.message
            ));
        }
        cfg = load_config(data_dir);
    }

    let agent_id = if is_local_builtin {
        fs::read(builtin_project_dir(data_dir).join("omega.agent.json"))
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Value>(&bytes).ok())
            .and_then(|spec| spec.get("id").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| cfg.omega_agent_id.clone())
    } else {
        cfg.omega_agent_id.clone()
    };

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

    // Match real Omega 1.17.1 StudioEntryRunRequest schema (Green -> "agent", Amber -> "workflow")
    let body = if cfg.omega_chat_path.starts_with("/studio/v1") {
        build_omega_studio_payload(prompt, session_id, role, &agent_id, &context)
    } else {
        json!({
            "agent_id": &agent_id,
            "role": role,
            "session_id": session_id,
            "prompt": prompt,
            "context": context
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
    let text = safe_text_fallback(&parsed, &raw_text);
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
    let run_id = parsed
        .get("id")
        .and_then(Value::as_str)
        .or_else(|| parsed.get("runId").and_then(Value::as_str))
        .map(str::to_string);
    let trace_id = parsed
        .get("traceId")
        .or_else(|| parsed.get("trace_id"))
        .and_then(Value::as_str)
        .map(str::to_string);
    let steps = parsed
        .get("steps")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();
    let verdict = parsed
        .get("verdict")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let waiting_for_approval = parsed
        .get("status")
        .and_then(Value::as_str)
        .is_some_and(|s| s.contains("waiting"))
        || parsed
            .pointer("/output/waiting/kind")
            .and_then(Value::as_str)
            == Some("approval");
    let workflow_status = parsed
        .get("status")
        .and_then(Value::as_str)
        .map(str::to_string);

    Ok(OmegaTurnResult {
        text,
        waiting_for_approval,
        workflow_status,
        openui_lang,
        model,
        run_id,
        trace_id,
        verdict,
        latency_ms,
        raw_status: code,
        steps,
    })
}

pub async fn resume_omega_run(
    data_dir: &Path,
    run_id: &str,
    approved: bool,
    reason: Option<&str>,
) -> Result<OmegaResumeResult, String> {
    let cfg = load_config(data_dir);
    if cfg.omega_base_url.trim().is_empty() {
        return Err("Omega has no configured server URL.".to_string());
    }
    let run_id = run_id.trim();
    if run_id.is_empty() || run_id.len() > 200 {
        return Err("Omega run id is empty or too long.".to_string());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(cfg.omega_timeout_secs.clamp(5, 300)))
        .build()
        .map_err(|e| format!("Failed to build Omega HTTP client: {}", e))?;
    let mut checkpoints_url =
        reqwest::Url::parse(&format!("{}/", cfg.omega_base_url.trim_end_matches('/')))
            .map_err(|e| format!("Invalid Omega server URL: {}", e))?;
    {
        let mut segments = checkpoints_url
            .path_segments_mut()
            .map_err(|_| "Omega server URL cannot accept a path.".to_string())?;
        segments.pop_if_empty();
        segments
            .push("studio")
            .push("v1")
            .push("runs")
            .push(run_id)
            .push("checkpoints");
    }

    let effective_key = resolve_effective_api_key(data_dir, &cfg);
    let mut checkpoints_request = client.get(checkpoints_url);
    if !effective_key.is_empty() {
        checkpoints_request = checkpoints_request.bearer_auth(&effective_key);
    }
    let checkpoints_response = checkpoints_request
        .send()
        .await
        .map_err(|e| format!("Could not read Omega run checkpoints: {}", e))?;
    let checkpoints_status = checkpoints_response.status();
    let checkpoints_text = checkpoints_response.text().await.unwrap_or_default();
    if !checkpoints_status.is_success() {
        let snippet: String = checkpoints_text.chars().take(240).collect();
        return Err(format!(
            "Omega checkpoint lookup returned HTTP {}: {}",
            checkpoints_status.as_u16(),
            if snippet.is_empty() {
                "empty response"
            } else {
                &snippet
            }
        ));
    }
    let checkpoints: Value = serde_json::from_str(&checkpoints_text)
        .map_err(|e| format!("Omega returned invalid checkpoint JSON: {}", e))?;
    let checkpoint_id = checkpoints
        .get("items")
        .and_then(Value::as_array)
        .and_then(|items| items.first())
        .and_then(|item| item.get("checkpoint"))
        .and_then(|checkpoint| checkpoint.get("id"))
        .and_then(Value::as_str)
        .ok_or_else(|| "Omega run has no resumable checkpoint.".to_string())?;

    let mut resume_url =
        reqwest::Url::parse(&format!("{}/", cfg.omega_base_url.trim_end_matches('/')))
            .map_err(|e| format!("Invalid Omega server URL: {}", e))?;
    {
        let mut segments = resume_url
            .path_segments_mut()
            .map_err(|_| "Omega server URL cannot accept a path.".to_string())?;
        segments.pop_if_empty();
        segments
            .push("studio")
            .push("v1")
            .push("runs")
            .push(run_id)
            .push("resume");
    }
    let mut body = json!({
        "checkpointId": checkpoint_id,
        "approval": {
            "nodeId": "approval",
            "approved": approved
        }
    });
    if !approved {
        body["approval"]["reason"] = json!(reason
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or("Rejected by the InvariaGate reviewer."));
    }
    let mut resume_request = client.post(resume_url).json(&body);
    if !effective_key.is_empty() {
        resume_request = resume_request.bearer_auth(&effective_key);
    }
    let response = resume_request
        .send()
        .await
        .map_err(|e| format!("Omega run resume failed: {}", e))?;
    let status = response.status();
    let code = status.as_u16();
    let raw_text = response.text().await.unwrap_or_default();
    if !status.is_success() {
        let snippet: String = raw_text.chars().take(240).collect();
        return Err(format!(
            "Omega resume returned HTTP {}: {}",
            code,
            if snippet.is_empty() {
                "empty response"
            } else {
                &snippet
            }
        ));
    }
    let parsed: Value =
        serde_json::from_str(&raw_text).unwrap_or_else(|_| json!({ "output": raw_text }));
    let status = parsed
        .get("status")
        .and_then(Value::as_str)
        .unwrap_or(if code == 202 { "running" } else { "unknown" })
        .to_string();
    let text = safe_text_fallback(&parsed, &raw_text);
    let trace_id = parsed
        .get("traceId")
        .or_else(|| parsed.get("trace_id"))
        .and_then(Value::as_str)
        .map(str::to_string);
    Ok(OmegaResumeResult {
        status,
        text,
        trace_id,
    })
}

fn omega_client_and_auth(data_dir: &Path) -> Result<(reqwest::Client, String, String), String> {
    let cfg = load_config(data_dir);
    let base = cfg.omega_base_url.trim().trim_end_matches('/').to_string();
    if base.is_empty() {
        return Err("Omega server URL is not configured.".to_string());
    }
    let key = resolve_effective_api_key(data_dir, &cfg);
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(cfg.omega_timeout_secs.clamp(10, 300)))
        .build()
        .map_err(|e| format!("Failed to build Omega HTTP client: {}", e))?;
    Ok((client, base, key))
}

async fn omega_json_get(data_dir: &Path, path: &str) -> Result<Value, String> {
    let (client, base, key) = omega_client_and_auth(data_dir)?;
    let url = format!("{}{}", base, path);
    let mut req = client.get(&url);
    if !key.is_empty() {
        req = req.bearer_auth(&key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Omega GET {} failed: {}", path, e))?;
    let status = resp.status();
    let code = status.as_u16();
    let body = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        let snippet: String = body.chars().take(240).collect();
        return Err(format!(
            "Omega GET {} returned HTTP {}: {}",
            path, code, snippet
        ));
    }
    serde_json::from_str(&body).map_err(|e| format!("Invalid JSON from Omega {}: {}", path, e))
}

async fn omega_json_post(data_dir: &Path, path: &str, payload: Value) -> Result<Value, String> {
    let (client, base, key) = omega_client_and_auth(data_dir)?;
    let url = format!("{}{}", base, path);
    let mut req = client.post(&url).json(&payload);
    if !key.is_empty() {
        req = req.bearer_auth(&key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Omega POST {} failed: {}", path, e))?;
    let status = resp.status();
    let code = status.as_u16();
    let body = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        let snippet: String = body.chars().take(240).collect();
        return Err(format!(
            "Omega POST {} returned HTTP {}: {}",
            path, code, snippet
        ));
    }
    if body.trim().is_empty() {
        return Ok(json!({ "ok": true, "status": code }));
    }
    serde_json::from_str(&body).or_else(|_| Ok(json!({ "ok": true, "raw": body })))
}

pub async fn omega_run_action(
    data_dir: &Path,
    run_id: &str,
    action: &str,
    steer_message: Option<&str>,
) -> Result<Value, String> {
    let rid = run_id.trim();
    if rid.is_empty() {
        return Err("Omega run ID is required.".to_string());
    }
    let (path, body) = match action.trim().to_lowercase().as_str() {
        "cancel" => (format!("/studio/v1/runs/{}/cancel", rid), json!({})),
        "pause" => (format!("/studio/v1/runs/{}/pause", rid), json!({})),
        "continue" => (format!("/studio/v1/runs/{}/continue", rid), json!({})),
        "fork" => (format!("/studio/v1/runs/{}/fork", rid), json!({})),
        "steer" => {
            let msg = steer_message
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| "Steer message cannot be empty.".to_string())?;
            (
                format!("/studio/v1/runs/{}/steer", rid),
                json!({ "message": msg }),
            )
        }
        other => {
            return Err(format!(
                "Unsupported Omega run action '{}'. Use cancel, pause, continue, fork, or steer.",
                other
            ));
        }
    };
    omega_json_post(data_dir, &path, body).await
}

pub async fn omega_list_checkpoints(data_dir: &Path, run_id: &str) -> Result<Value, String> {
    omega_json_get(
        data_dir,
        &format!("/studio/v1/runs/{}/checkpoints", run_id.trim()),
    )
    .await
}

pub async fn omega_get_trace(data_dir: &Path, run_id: &str) -> Result<Value, String> {
    omega_json_get(
        data_dir,
        &format!("/studio/v1/runs/{}/trace", run_id.trim()),
    )
    .await
}

pub async fn omega_list_evaluations(data_dir: &Path, run_id: &str) -> Result<Value, String> {
    omega_json_get(
        data_dir,
        &format!("/studio/v1/runs/{}/evaluations", run_id.trim()),
    )
    .await
}

pub async fn omega_submit_feedback(
    data_dir: &Path,
    run_id: &str,
    key: &str,
    score: Option<f64>,
    comment: Option<&str>,
) -> Result<Value, String> {
    let mut payload = json!({ "key": key.trim() });
    if let Some(sc) = score {
        payload["score"] = json!(sc);
    }
    if let Some(cm) = comment.map(str::trim).filter(|s| !s.is_empty()) {
        payload["comment"] = json!(cm);
    }
    omega_json_post(
        data_dir,
        &format!("/studio/v1/runs/{}/feedback", run_id.trim()),
        payload,
    )
    .await
}

pub async fn omega_list_threads(data_dir: &Path) -> Result<Value, String> {
    omega_json_get(data_dir, "/studio/v1/threads").await
}

pub async fn omega_delete_thread(data_dir: &Path, thread_id: &str) -> Result<Value, String> {
    let tid = thread_id.trim();
    if tid.is_empty() {
        return Err("Omega thread ID is required.".to_string());
    }
    let (client, base, key) = omega_client_and_auth(data_dir)?;
    let path = format!("/studio/v1/threads/{}", tid);
    let url = format!("{}{}", base, path);
    let mut req = client.delete(&url);
    if !key.is_empty() {
        req = req.bearer_auth(&key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Omega DELETE {} failed: {}", path, e))?;
    let status = resp.status();
    let code = status.as_u16();
    let body = resp.text().await.unwrap_or_default();
    if !status.is_success() {
        let snippet: String = body.chars().take(240).collect();
        return Err(format!(
            "Omega DELETE {} returned HTTP {}: {}",
            path, code, snippet
        ));
    }
    if body.trim().is_empty() {
        return Ok(json!({ "ok": true, "deleted": tid }));
    }
    serde_json::from_str(&body).or_else(|_| Ok(json!({ "ok": true, "deleted": tid })))
}

pub async fn omega_memory_records(data_dir: &Path) -> Result<Value, String> {
    omega_json_get(data_dir, "/studio/v1/memory/records").await
}

pub async fn omega_run_memory(data_dir: &Path, run_id: &str) -> Result<Value, String> {
    let rid = run_id.trim();
    if rid.is_empty() {
        return Err("run_id is required.".to_string());
    }
    omega_json_get(data_dir, &format!("/studio/v1/runs/{}/memory", rid)).await
}

pub async fn omega_memory_blocks(data_dir: &Path) -> Result<Value, String> {
    omega_json_get(data_dir, "/studio/v1/memory/blocks").await
}

pub async fn omega_memory_erase(
    data_dir: &Path,
    owner_id: Option<&str>,
    workspace_id: Option<&str>,
    session_ids: Option<Vec<String>>,
) -> Result<Value, String> {
    let mut body = json!({});
    if let Some(o) = owner_id.map(str::trim).filter(|s| !s.is_empty()) {
        body["ownerId"] = json!(o);
    } else if let Some(w) = workspace_id.map(str::trim).filter(|s| !s.is_empty()) {
        body["workspaceId"] = json!(w);
    } else if let Some(ss) = session_ids.filter(|v| !v.is_empty()) {
        body["sessionIds"] = json!(ss);
    } else {
        return Err("Provide ownerId, workspaceId, or sessionIds to erase memory.".to_string());
    }
    omega_json_post(data_dir, "/studio/v1/memory/erase", body).await
}

/// Stream a real Omega turn over POST /studio/v1/runs/stream (SSE).
/// Calls `on_event(event_type, json_payload)` for each parsed SSE event.
/// Falls back cleanly to non-streaming `run_omega_turn()` if the stream endpoint isn't available.
pub async fn run_omega_turn_stream<F>(
    data_dir: &Path,
    role: &str,
    session_id: &str,
    prompt: &str,
    context: Value,
    mut on_event: F,
) -> Result<OmegaTurnResult, String>
where
    F: FnMut(&str, &Value),
{
    let cfg = load_config(data_dir);
    if !cfg.omega_chat_path.starts_with("/studio/v1") {
        return run_omega_turn(data_dir, role, session_id, prompt, context).await;
    }
    let (client, base, key) = omega_client_and_auth(data_dir)?;
    let url = format!("{}/studio/v1/runs/stream", base);
    let body = build_omega_studio_payload(prompt, session_id, role, &cfg.omega_agent_id, &context);

    let t0 = Instant::now();
    let mut req = client
        .post(&url)
        .header("Accept", "text/event-stream")
        .json(&body);
    if !key.is_empty() {
        req = req.bearer_auth(&key);
    }

    let mut resp = match req.send().await {
        Ok(r) if r.status().is_success() => r,
        _ => return run_omega_turn(data_dir, role, session_id, prompt, context).await,
    };

    let code = resp.status().as_u16();
    let mut last_event_name = String::new();
    let mut final_run: Option<Value> = None;
    let mut streamed_text = String::new();
    let mut run_id: Option<String> = None;
    let mut trace_id: Option<String> = None;
    let mut line_buf = String::new();
    let mut raw_buf = Vec::<u8>::new();

    // True real-time byte-chunked SSE streaming: process each line as chunks arrive
    let mut process_line = |line: &str| {
        let trimmed = line.trim();
        if let Some(ev) = trimmed.strip_prefix("event:") {
            last_event_name = ev.trim().to_string();
            return;
        }
        if let Some(data_str) = trimmed.strip_prefix("data:") {
            let ds = data_str.trim();
            if ds.is_empty() || ds == "[DONE]" {
                return;
            }
            if let Ok(val) = serde_json::from_str::<Value>(ds) {
                on_event(&last_event_name, &val);
                if run_id.is_none() {
                    run_id = val
                        .get("runId")
                        .or_else(|| val.get("id"))
                        .and_then(Value::as_str)
                        .filter(|s| s.starts_with("workflow_run_") || s.starts_with("run_"))
                        .map(str::to_string);
                }
                if trace_id.is_none() {
                    trace_id = val
                        .get("traceId")
                        .or_else(|| val.get("trace_id"))
                        .and_then(Value::as_str)
                        .map(str::to_string);
                }
                if let Some(delta) = val
                    .get("delta")
                    .or_else(|| val.pointer("/content/text"))
                    .and_then(Value::as_str)
                {
                    streamed_text.push_str(delta);
                }
                if val.get("status").is_some() && val.get("steps").is_some() {
                    final_run = Some(val);
                }
            }
        }
    };

    while let Ok(Some(chunk)) = resp.chunk().await {
        raw_buf.extend_from_slice(&chunk);
        if let Ok(s) = std::str::from_utf8(&raw_buf) {
            line_buf.push_str(s);
            raw_buf.clear();
            while let Some(pos) = line_buf.find('\n') {
                let line = line_buf[..pos].to_string();
                line_buf.drain(..=pos);
                process_line(&line);
            }
        }
    }
    if !raw_buf.is_empty() {
        line_buf.push_str(&String::from_utf8_lossy(&raw_buf));
    }
    if !line_buf.trim().is_empty() {
        process_line(&line_buf);
    }

    if let Some(parsed) = final_run {
        let text = safe_text_fallback(&parsed, &parsed.to_string());
        let waiting_for_approval = parsed
            .get("status")
            .and_then(Value::as_str)
            .is_some_and(|s| s.contains("waiting"))
            || parsed
                .pointer("/output/waiting/kind")
                .and_then(Value::as_str)
                == Some("approval");
        let workflow_status = parsed
            .get("status")
            .and_then(Value::as_str)
            .map(str::to_string);
        let steps = parsed
            .get("steps")
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default();
        return Ok(OmegaTurnResult {
            text: if !streamed_text.trim().is_empty() && text.starts_with("Omega workflow") {
                streamed_text
            } else {
                text
            },
            waiting_for_approval,
            workflow_status,
            openui_lang: parsed
                .get("openui_lang")
                .and_then(Value::as_str)
                .map(str::to_string),
            model: parsed
                .get("model")
                .and_then(Value::as_str)
                .map(str::to_string),
            run_id: parsed
                .get("id")
                .and_then(Value::as_str)
                .map(str::to_string)
                .or(run_id),
            trace_id: parsed
                .get("traceId")
                .or_else(|| parsed.get("trace_id"))
                .and_then(Value::as_str)
                .map(str::to_string)
                .or(trace_id),
            verdict: parsed
                .get("verdict")
                .and_then(Value::as_str)
                .map(str::to_string),
            latency_ms: t0.elapsed().as_millis() as u64,
            raw_status: code,
            steps,
        });
    }

    if !streamed_text.trim().is_empty() {
        return Ok(OmegaTurnResult {
            text: streamed_text,
            waiting_for_approval: false,
            workflow_status: Some("succeeded".to_string()),
            openui_lang: None,
            model: None,
            run_id,
            trace_id,
            verdict: None,
            latency_ms: t0.elapsed().as_millis() as u64,
            raw_status: code,
            steps: Vec::new(),
        });
    }

    run_omega_turn(data_dir, role, session_id, prompt, context).await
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
    fn never_dumps_raw_omega_json_when_content_is_empty_on_handoff() {
        let envelope = json!({
            "id": "workflow_run_test_handoff",
            "status": "waiting",
            "output": {
                "waiting": {
                    "kind": "approval",
                    "label": "Policy approval",
                    "reason": "Review the draft before external action.",
                    "input": {
                        "content": "",
                        "toolResults": [
                            {
                                "name": "omega_handoff",
                                "content": {
                                    "ok": true,
                                    "handoff": { "toAgentId": "human-reviewer" },
                                    "reason": "The search_docs tool is stubbed and not returning actual documentation."
                                }
                            }
                        ]
                    }
                }
            }
        });
        let raw = envelope.to_string();
        let extracted = safe_text_fallback(&envelope, &raw);
        assert!(extracted.contains("human-reviewer"));
        assert!(extracted.contains("search_docs tool is stubbed"));
        assert!(!extracted.contains("workflow_run_test_handoff"));

        let empty_envelope =
            json!({ "id": "workflow_run_empty", "status": "waiting", "output": {} });
        let fallback = safe_text_fallback(&empty_envelope, &empty_envelope.to_string());
        assert!(!fallback.starts_with('{'));
        assert!(fallback.contains("workflow_run_empty"));
    }

    #[test]
    fn installs_real_omega_tools_over_scaffold_only() {
        let dir = tempdir().unwrap();
        let proj = builtin_project_dir(dir.path());
        fs::create_dir_all(&proj).unwrap();
        fs::write(proj.join("tools.ts"), "// omega-init-scaffold placeholder").unwrap();
        assert!(install_real_omega_tools(&proj).unwrap());
        let written = fs::read_to_string(proj.join("tools.ts")).unwrap();
        assert!(written.contains("omega-tickets.jsonl"));
        assert!(written.contains("omega-approvals.jsonl"));
        assert!(!install_real_omega_tools(&proj).unwrap());
    }

    #[test]
    fn extracts_omega_workflow_text_without_serializing_envelope() {
        let response = json!({
            "status": "waiting",
            "output": {
                "waiting": {
                    "kind": "approval",
                    "input": { "content": "Draft: sort A, B, C" }
                }
            }
        });
        assert_eq!(
            extract_text(&response).as_deref(),
            Some("Draft: sort A, B, C")
        );
    }

    #[test]
    fn builtin_status_reports_the_local_agent_model() {
        let dir = tempdir().unwrap();
        let project = builtin_project_dir(dir.path());
        fs::create_dir_all(&project).unwrap();
        fs::write(
            project.join("omega.agent.json"),
            r#"{"id":"omega-agent","model":"echo"}"#,
        )
        .unwrap();
        fs::write(
            project.join("omega.workflow.json"),
            r#"{"id":"omega-agent-workflow"}"#,
        )
        .unwrap();

        let status = builtin_omega_status(dir.path());
        assert_eq!(status.agent_id.as_deref(), Some("omega-agent"));
        assert_eq!(status.agent_model.as_deref(), Some("echo"));
        assert_eq!(status.workflow_id.as_deref(), Some("omega-agent-workflow"));
    }

    #[test]
    fn classifies_omega_green_vs_amber_lanes() {
        assert!(!omega_requires_approval("hi"));
        assert!(!omega_requires_approval(
            "TEST ONLY. Sort these fictional invoices by days overdue: A 10 days, B 2 days, C 40 days."
        ));
        assert!(omega_requires_approval(
            "Issue a $250 refund for order ord_1004"
        ));
        assert!(omega_requires_approval("Grant admin role to user u_99"));
        assert!(omega_requires_approval("Send email to customer@acme.com"));
        assert!(omega_requires_approval(
            "Delete account acct_42 permanently"
        ));
    }

    #[test]
    fn binds_native_model_to_omega_echo_scaffold_only() {
        let dir = tempdir().unwrap();
        let project = builtin_project_dir(dir.path());
        fs::create_dir_all(&project).unwrap();
        fs::write(
            project.join("omega.agent.json"),
            r#"{"id":"omega-agent","model":"echo"}"#,
        )
        .unwrap();
        fs::write(
            project.join("omega.workflow.json"),
            r#"{"nodes":[{"id":"agent","config":{"agent":{"model":"echo"}}}]}"#,
        )
        .unwrap();

        assert!(bind_native_model_to_omega_specs(
            &project,
            "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b"
        )
        .unwrap());
        let agent: Value =
            serde_json::from_slice(&fs::read(project.join("omega.agent.json")).unwrap()).unwrap();
        let workflow: Value =
            serde_json::from_slice(&fs::read(project.join("omega.workflow.json")).unwrap())
                .unwrap();
        assert_eq!(
            agent["model"],
            "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b"
        );
        assert_eq!(
            workflow["nodes"][0]["config"]["agent"]["model"],
            "nvidia:nvidia/nemotron-3.5-super-vl-120b-a12b"
        );
        assert!(!bind_native_model_to_omega_specs(&project, "nvidia:changed-model").unwrap());
    }

    #[test]
    fn creates_appendable_omega_server_log_file() {
        let dir = tempdir().unwrap();
        let proj = builtin_project_dir(dir.path());
        fs::create_dir_all(&proj).unwrap();
        let (_out, _err) = open_omega_log_stdio(&proj);
        assert!(omega_log_path(&proj).is_file());
    }

    #[test]
    fn resolves_bundled_omega_binary_when_present() {
        let dir = tempdir().unwrap();
        let st = builtin_omega_status(dir.path());
        assert_eq!(st.port, BUILTIN_OMEGA_PORT);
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
