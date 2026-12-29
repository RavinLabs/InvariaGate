use crate::db::Database;
use crate::guard_gateway;
use crate::ingest;
use crate::ledger::AuditLedger;
use crate::mcp_registry;
use crate::outbound_reply;
use crate::stream_server;
use chrono::{DateTime, Duration as ChronoDuration, Utc};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use tokio::sync::broadcast;
use uuid::Uuid;

const SCHEDULER_DB_FILE: &str = "scheduler.db";
const DEFAULT_TICK_SECS: u64 = 15;
const MIN_INTERVAL_SECS: i64 = 15;
const MAX_INTERVAL_SECS: i64 = 86_400;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScheduledJob {
    pub id: String,
    pub name: String,
    /// "composio_poll" | "hitl_sla_watch" | "ledger_integrity_watch" | "mcp_health_watch" | "custom_prompt"
    pub job_kind: String,
    pub enabled: bool,
    pub interval_secs: i64,
    #[serde(default)]
    pub target_ref: String,
    pub priority: String,
    #[serde(default)]
    pub config_json: String,
    #[serde(default)]
    pub last_run_at: Option<String>,
    pub next_run_at: String,
    pub last_status: String,
    #[serde(default)]
    pub last_message: Option<String>,
    pub run_count: i64,
    pub items_ingested: i64,
    pub alert_on_failure: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScheduledJobInput {
    #[serde(default)]
    pub id: Option<String>,
    pub name: String,
    pub job_kind: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    pub interval_secs: i64,
    #[serde(default)]
    pub target_ref: String,
    #[serde(default = "default_priority")]
    pub priority: String,
    #[serde(default = "default_empty_obj")]
    pub config_json: String,
    #[serde(default = "default_true")]
    pub alert_on_failure: bool,
}

fn default_true() -> bool {
    true
}

fn default_priority() -> String {
    "P1".to_string()
}

fn default_empty_obj() -> String {
    "{}".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SchedulerRunRecord {
    pub id: String,
    pub job_id: String,
    pub job_name: String,
    pub job_kind: String,
    pub status: String,
    pub latency_ms: u64,
    pub items_ingested: i64,
    pub alert_sent: bool,
    pub message: String,
    pub ran_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeartbeatAlert {
    pub severity: String, // "info" | "warning" | "critical"
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeartbeatSnapshot {
    pub checked_at: String,
    pub overall_status: String, // "healthy" | "degraded" | "critical"
    pub ledger_valid: bool,
    pub ledger_receipts: usize,
    pub kill_switch_enabled: bool,
    pub pending_hitl_count: usize,
    pub overdue_hitl_count: usize,
    pub enabled_mcp_count: usize,
    pub error_mcp_count: usize,
    pub active_jobs_count: usize,
    pub alerts: Vec<HeartbeatAlert>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SchedulerSnapshot {
    pub heartbeat: HeartbeatSnapshot,
    pub jobs: Vec<ScheduledJob>,
    pub recent_runs: Vec<SchedulerRunRecord>,
}

pub fn open_db(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS scheduled_jobs (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            job_kind TEXT NOT NULL,
            enabled INTEGER NOT NULL DEFAULT 1,
            interval_secs INTEGER NOT NULL,
            target_ref TEXT NOT NULL DEFAULT '',
            priority TEXT NOT NULL DEFAULT 'P1',
            config_json TEXT NOT NULL DEFAULT '{}',
            last_run_at TEXT,
            next_run_at TEXT NOT NULL,
            last_status TEXT NOT NULL DEFAULT 'idle',
            last_message TEXT,
            run_count INTEGER NOT NULL DEFAULT 0,
            items_ingested INTEGER NOT NULL DEFAULT 0,
            alert_on_failure INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS scheduler_runs (
            id TEXT PRIMARY KEY,
            job_id TEXT NOT NULL,
            job_name TEXT NOT NULL,
            job_kind TEXT NOT NULL,
            status TEXT NOT NULL,
            latency_ms INTEGER NOT NULL,
            items_ingested INTEGER NOT NULL DEFAULT 0,
            alert_sent INTEGER NOT NULL DEFAULT 0,
            message TEXT NOT NULL,
            ran_at TEXT NOT NULL
        );",
    )
    .map_err(|e| e.to_string())?;
    seed_default_jobs_if_empty(&conn)?;
    Ok(conn)
}

fn seed_default_jobs_if_empty(conn: &Connection) -> Result<(), String> {
    let count: i64 = conn
        .query_row("SELECT COUNT(*) FROM scheduled_jobs", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    if count > 0 {
        return Ok(());
    }
    let now = Utc::now();
    let now_str = now.to_rfc3339();
    let defaults = vec![
        (
            "job_hb_hitl",
            "HITL SLA Overdue Watch",
            "hitl_sla_watch",
            true,
            120_i64,
            "hitl_queue",
            "P0",
            r#"{"sla_minutes":10}"#,
        ),
        (
            "job_hb_ledger",
            "Audit Ledger Integrity Watch",
            "ledger_integrity_watch",
            true,
            300_i64,
            "audit-ledger.jsonl",
            "P0",
            "{}",
        ),
        (
            "job_hb_mcp",
            "MCP Server Readiness Watch",
            "mcp_health_watch",
            true,
            180_i64,
            "mcp_registry",
            "P1",
            "{}",
        ),
        (
            "job_poll_gmail",
            "Composio Gmail Unread Poller",
            "composio_poll",
            false,
            120_i64,
            "gmail",
            "P1",
            r#"{"tool_name":"GMAIL_FETCH_EMAILS","query":"is:unread","max_results":5}"#,
        ),
    ];
    for (id, name, kind, enabled, interval, target, prio, cfg) in defaults {
        let next = (now + ChronoDuration::seconds(interval)).to_rfc3339();
        conn.execute(
            "INSERT INTO scheduled_jobs
             (id, name, job_kind, enabled, interval_secs, target_ref, priority, config_json,
              last_run_at, next_run_at, last_status, last_message, run_count, items_ingested, alert_on_failure, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9, 'idle', 'Scheduled and ready', 0, 0, 1, ?10)",
            params![
                id,
                name,
                kind,
                if enabled { 1 } else { 0 },
                interval,
                target,
                prio,
                cfg,
                next,
                now_str
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn validate_job_kind(kind: &str) -> Result<String, String> {
    let k = kind.trim().to_lowercase();
    match k.as_str() {
        "composio_poll"
        | "hitl_sla_watch"
        | "ledger_integrity_watch"
        | "mcp_health_watch"
        | "custom_prompt" => Ok(k),
        _ => Err(format!("Unsupported job_kind '{}'", kind)),
    }
}

fn normalize_priority(raw: &str) -> String {
    match raw.trim().to_uppercase().as_str() {
        "P0" => "P0".to_string(),
        "P2" => "P2".to_string(),
        _ => "P1".to_string(),
    }
}

pub fn save_job(data_dir: &Path, input: ScheduledJobInput) -> Result<ScheduledJob, String> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err("Job name is required".to_string());
    }
    let kind = validate_job_kind(&input.job_kind)?;
    if !(MIN_INTERVAL_SECS..=MAX_INTERVAL_SECS).contains(&input.interval_secs) {
        return Err(format!(
            "Interval must be between {} and {} seconds",
            MIN_INTERVAL_SECS, MAX_INTERVAL_SECS
        ));
    }
    let cfg_json = if input.config_json.trim().is_empty() {
        "{}".to_string()
    } else {
        serde_json::from_str::<Value>(&input.config_json)
            .map_err(|e| format!("config_json must be valid JSON: {}", e))?;
        input.config_json.trim().to_string()
    };

    let prio = normalize_priority(&input.priority);
    let now = Utc::now();
    let now_str = now.to_rfc3339();
    let next_str = (now + ChronoDuration::seconds(input.interval_secs)).to_rfc3339();
    let id = input
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("job_{}", &Uuid::new_v4().simple().to_string()[..8]));

    let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
    conn.execute(
        "INSERT INTO scheduled_jobs
         (id, name, job_kind, enabled, interval_secs, target_ref, priority, config_json,
          last_run_at, next_run_at, last_status, last_message, run_count, items_ingested, alert_on_failure, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9, 'idle', 'Saved', 0, 0, ?10, ?11)
         ON CONFLICT(id) DO UPDATE SET
           name=excluded.name,
           job_kind=excluded.job_kind,
           enabled=excluded.enabled,
           interval_secs=excluded.interval_secs,
           target_ref=excluded.target_ref,
           priority=excluded.priority,
           config_json=excluded.config_json,
           alert_on_failure=excluded.alert_on_failure,
           next_run_at=excluded.next_run_at",
        params![
            id,
            name,
            kind,
            if input.enabled { 1 } else { 0 },
            input.interval_secs,
            input.target_ref.trim(),
            prio,
            cfg_json,
            next_str,
            if input.alert_on_failure { 1 } else { 0 },
            now_str
        ],
    )
    .map_err(|e| e.to_string())?;
    get_job(&conn, &id)
}

fn row_to_job(r: &rusqlite::Row<'_>) -> rusqlite::Result<ScheduledJob> {
    Ok(ScheduledJob {
        id: r.get(0)?,
        name: r.get(1)?,
        job_kind: r.get(2)?,
        enabled: r.get::<_, i64>(3)? != 0,
        interval_secs: r.get(4)?,
        target_ref: r.get(5)?,
        priority: r.get(6)?,
        config_json: r.get(7)?,
        last_run_at: r.get(8)?,
        next_run_at: r.get(9)?,
        last_status: r.get(10)?,
        last_message: r.get(11)?,
        run_count: r.get(12)?,
        items_ingested: r.get(13)?,
        alert_on_failure: r.get::<_, i64>(14)? != 0,
        created_at: r.get(15)?,
    })
}

fn get_job(conn: &Connection, id: &str) -> Result<ScheduledJob, String> {
    conn.query_row(
        "SELECT id, name, job_kind, enabled, interval_secs, target_ref, priority, config_json,
                last_run_at, next_run_at, last_status, last_message, run_count, items_ingested, alert_on_failure, created_at
         FROM scheduled_jobs WHERE id = ?1",
        params![id],
        row_to_job,
    )
    .map_err(|e| format!("Scheduled job '{}' not found: {}", id, e))
}

pub fn list_jobs(data_dir: &Path) -> Result<Vec<ScheduledJob>, String> {
    let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, job_kind, enabled, interval_secs, target_ref, priority, config_json,
                    last_run_at, next_run_at, last_status, last_message, run_count, items_ingested, alert_on_failure, created_at
             FROM scheduled_jobs ORDER BY enabled DESC, created_at ASC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], row_to_job).map_err(|e| e.to_string())?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

pub fn toggle_job(data_dir: &Path, id: &str, enabled: bool) -> Result<ScheduledJob, String> {
    let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
    let updated = conn
        .execute(
            "UPDATE scheduled_jobs SET enabled = ?1 WHERE id = ?2",
            params![if enabled { 1 } else { 0 }, id],
        )
        .map_err(|e| e.to_string())?;
    if updated == 0 {
        return Err(format!("Scheduled job '{}' not found", id));
    }
    get_job(&conn, id)
}

pub fn delete_job(data_dir: &Path, id: &str) -> Result<usize, String> {
    let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
    let deleted = conn
        .execute("DELETE FROM scheduled_jobs WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    if deleted == 0 {
        return Err(format!("Scheduled job '{}' not found", id));
    }
    let remaining: i64 = conn
        .query_row("SELECT COUNT(*) FROM scheduled_jobs", [], |r| r.get(0))
        .unwrap_or(0);
    Ok(remaining as usize)
}

pub fn list_runs(data_dir: &Path, limit: usize) -> Result<Vec<SchedulerRunRecord>, String> {
    let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
    let mut stmt = conn
        .prepare(
            "SELECT id, job_id, job_name, job_kind, status, latency_ms, items_ingested, alert_sent, message, ran_at
             FROM scheduler_runs ORDER BY ran_at DESC LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![limit.clamp(1, 100) as i64], |r| {
            Ok(SchedulerRunRecord {
                id: r.get(0)?,
                job_id: r.get(1)?,
                job_name: r.get(2)?,
                job_kind: r.get(3)?,
                status: r.get(4)?,
                latency_ms: r.get::<_, i64>(5)? as u64,
                items_ingested: r.get(6)?,
                alert_sent: r.get::<_, i64>(7)? != 0,
                message: r.get(8)?,
                ran_at: r.get(9)?,
            })
        })
        .map_err(|e| e.to_string())?;
    Ok(rows.filter_map(|x| x.ok()).collect())
}

fn count_pending_hitl(db_path: &Path, sla_minutes: i64) -> (usize, usize) {
    let Ok(db) = Database::open(db_path) else {
        return (0, 0);
    };
    let Ok(items) = db.list_hitl(Some("pending")) else {
        return (0, 0);
    };
    let now = Utc::now();
    let overdue = items
        .iter()
        .filter(|it| {
            DateTime::parse_from_rfc3339(&it.created_at)
                .map(|dt| (now - dt.with_timezone(&Utc)).num_minutes() >= sla_minutes)
                .unwrap_or(false)
        })
        .count();
    (items.len(), overdue)
}

pub fn compute_heartbeat(
    data_dir: &Path,
    db_path: &Path,
    ledger_path: &Path,
    sla_minutes: i64,
) -> HeartbeatSnapshot {
    let mut alerts = Vec::new();
    let ledger_res = AuditLedger::new(ledger_path.to_path_buf()).map(|l| l.verify());
    let (ledger_valid, ledger_receipts) = match ledger_res {
        Ok(v) => (v.valid, v.total_records as usize),
        Err(_) => (false, 0),
    };
    if !ledger_valid {
        alerts.push(HeartbeatAlert {
            severity: "critical".to_string(),
            code: "LEDGER_INVALID".to_string(),
            message: "Audit ledger SHA-256 chain failed verification.".to_string(),
        });
    }

    let guard = guard_gateway::get_status(data_dir);
    let kill_switch_enabled = guard.kill_switch.global_enabled;
    if kill_switch_enabled {
        alerts.push(HeartbeatAlert {
            severity: "warning".to_string(),
            code: "KILL_SWITCH_ACTIVE".to_string(),
            message: "Global Kill Switch is ON; mutating actions are blocked.".to_string(),
        });
    }

    let (pending_hitl_count, overdue_hitl_count) = count_pending_hitl(db_path, sla_minutes);
    if overdue_hitl_count > 0 {
        alerts.push(HeartbeatAlert {
            severity: "warning".to_string(),
            code: "HITL_SLA_OVERDUE".to_string(),
            message: format!(
                "{} pending HITL approval(s) have waited >= {} min.",
                overdue_hitl_count, sla_minutes
            ),
        });
    }

    let mcp_servers = mcp_registry::list_servers(data_dir);
    let enabled_mcp_count = mcp_servers.iter().filter(|s| s.enabled).count();
    let error_mcp_count = mcp_servers
        .iter()
        .filter(|s| s.enabled && s.status == "error")
        .count();
    if error_mcp_count > 0 {
        alerts.push(HeartbeatAlert {
            severity: "warning".to_string(),
            code: "MCP_SERVER_ERROR".to_string(),
            message: format!(
                "{} enabled MCP server(s) reported an error.",
                error_mcp_count
            ),
        });
    }

    let active_jobs_count = list_jobs(data_dir)
        .map(|jobs| jobs.iter().filter(|j| j.enabled).count())
        .unwrap_or(0);

    let overall_status = if alerts.iter().any(|a| a.severity == "critical") {
        "critical"
    } else if alerts.iter().any(|a| a.severity == "warning") {
        "degraded"
    } else {
        "healthy"
    }
    .to_string();

    HeartbeatSnapshot {
        checked_at: Utc::now().to_rfc3339(),
        overall_status,
        ledger_valid,
        ledger_receipts,
        kill_switch_enabled,
        pending_hitl_count,
        overdue_hitl_count,
        enabled_mcp_count,
        error_mcp_count,
        active_jobs_count,
        alerts,
    }
}

pub fn get_snapshot(
    data_dir: &Path,
    db_path: &Path,
    ledger_path: &Path,
) -> Result<SchedulerSnapshot, String> {
    let heartbeat = compute_heartbeat(data_dir, db_path, ledger_path, 10);
    let jobs = list_jobs(data_dir)?;
    let recent_runs = list_runs(data_dir, 30)?;
    Ok(SchedulerSnapshot {
        heartbeat,
        jobs,
        recent_runs,
    })
}

async fn maybe_send_admin_alert(
    data_dir: &Path,
    tx: Option<&broadcast::Sender<String>>,
    job_name: &str,
    summary: &str,
) -> bool {
    if let Some(bus) = tx {
        stream_server::publish_event(
            bus,
            "scheduler_alert",
            &json!({ "job": job_name, "message": summary, "at": Utc::now().to_rfc3339() }),
        );
    }
    let req = outbound_reply::ReplyDispatchRequest {
        facts: outbound_reply::GroundedReplyFacts {
            trace_id: format!("hb_{}", &Uuid::new_v4().simple().to_string()[..8]),
            domain: Some("heartbeat".to_string()),
            action_type: Some("scheduler.alert".to_string()),
            target_id: Some(job_name.to_string()),
            verdict: "ATTENTION_REQUIRED".to_string(),
            summary: summary.to_string(),
            receipt_hash: outbound_reply::sha256_hex(&format!("{}|{}", job_name, summary)),
            reviewer_note: None,
            source_channel: None,
            recipient: None,
            thread_id: None,
        },
        preferred_channel: None,
        custom_message: Some(format!("[InvariaGate Heartbeat] {}: {}", job_name, summary)),
        use_llm_draft: false,
        event_type: Some("scheduler.alert".to_string()),
    };
    let res = outbound_reply::compose_and_dispatch(data_dir, &req).await;
    res.delivery_ok
}

fn enqueue_inbound_item(
    data_dir: &Path,
    tx: Option<&broadcast::Sender<String>>,
    channel: &str,
    thread_id: Option<String>,
    sender_email: Option<String>,
    message: String,
    priority: &str,
    raw_payload: &Value,
) -> Result<bool, String> {
    let conn = ingest::open_db(&data_dir.join("inbound_events.db"))?;
    if let Some(tid) = thread_id.as_deref() {
        let existing: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM inbound_events WHERE channel = ?1 AND thread_id = ?2",
                params![channel, tid],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if existing > 0 {
            return Ok(false); // Deduplicate already-ingested polled item
        }
    }
    let ev = ingest::InboundEvent {
        job_id: format!("inb_{}", &Uuid::new_v4().simple().to_string()[..8]),
        tenant_id: "default".to_string(),
        channel: channel.to_string(),
        thread_id,
        sender_id: None,
        sender_email,
        sender_name: None,
        verified_user: true,
        message,
        priority: priority.to_string(),
        signature_valid: Some(true),
        status: "queued".to_string(),
        raw_payload: raw_payload.to_string(),
        created_at: Utc::now().to_rfc3339(),
    };
    ingest::save_event(&conn, &ev)?;
    if let Some(bus) = tx {
        stream_server::publish_event(
            bus,
            "inbound_request",
            &serde_json::to_value(&ev).unwrap_or(json!({})),
        );
    }
    Ok(true)
}

pub async fn run_job_now(
    data_dir: &Path,
    db_path: &Path,
    ledger_path: &Path,
    tx: Option<&broadcast::Sender<String>>,
    job_id: &str,
) -> Result<SchedulerRunRecord, String> {
    let job = {
        let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
        get_job(&conn, job_id)?
    };
    let cfg: Value = serde_json::from_str(&job.config_json).unwrap_or(json!({}));
    let t0 = Instant::now();
    let mut items_ingested: i64 = 0;
    let mut alert_sent = false;

    let (status, message) = match job.job_kind.as_str() {
        "hitl_sla_watch" => {
            let sla_mins = cfg
                .get("sla_minutes")
                .and_then(|v| v.as_i64())
                .unwrap_or(10)
                .max(1);
            let (pending, overdue) = count_pending_hitl(db_path, sla_mins);
            if overdue > 0 {
                let msg = format!(
                    "{} of {} pending approval(s) breached {}m SLA.",
                    overdue, pending, sla_mins
                );
                if job.alert_on_failure {
                    alert_sent = maybe_send_admin_alert(data_dir, tx, &job.name, &msg).await;
                }
                ("warning".to_string(), msg)
            } else {
                (
                    "ok".to_string(),
                    format!(
                        "{} pending HITL item(s), 0 overdue ({}m SLA).",
                        pending, sla_mins
                    ),
                )
            }
        }
        "ledger_integrity_watch" => match AuditLedger::new(ledger_path.to_path_buf()) {
            Ok(ledger) => {
                let v = ledger.verify();
                if v.valid {
                    (
                        "ok".to_string(),
                        format!("SHA-256 ledger verified ({} receipts).", v.total_records),
                    )
                } else {
                    let msg = format!("Ledger tamper detected at seq {:?}!", v.first_invalid_seq);
                    if job.alert_on_failure {
                        alert_sent = maybe_send_admin_alert(data_dir, tx, &job.name, &msg).await;
                    }
                    ("error".to_string(), msg)
                }
            }
            Err(e) => ("error".to_string(), format!("Ledger error: {}", e.message)),
        },
        "mcp_health_watch" => {
            let servers = mcp_registry::list_servers(data_dir);
            let enabled = servers.iter().filter(|s| s.enabled).count();
            let online = servers
                .iter()
                .filter(|s| s.enabled && s.status == "online")
                .count();
            let errs = servers
                .iter()
                .filter(|s| s.enabled && s.status == "error")
                .count();
            if errs > 0 {
                let msg = format!(
                    "{} enabled MCP server(s) in ERROR state ({}/{} online).",
                    errs, online, enabled
                );
                if job.alert_on_failure {
                    alert_sent = maybe_send_admin_alert(data_dir, tx, &job.name, &msg).await;
                }
                ("warning".to_string(), msg)
            } else {
                (
                    "ok".to_string(),
                    format!(
                        "{} enabled MCP server(s) healthy ({} verified online).",
                        enabled, online
                    ),
                )
            }
        }
        "composio_poll" => {
            let mcp_cfg = mcp_registry::load_config(data_dir);
            if mcp_cfg.composio_api_key.trim().is_empty() {
                (
                    "warning".to_string(),
                    "COMPOSIO_API_KEY not configured in Settings -> Providers -> MCP Providers."
                        .to_string(),
                )
            } else {
                let tool_name = cfg
                    .get("tool_name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("GMAIL_FETCH_EMAILS");
                let poll_args = json!({
                    "query": cfg.get("query").and_then(|v| v.as_str()).unwrap_or("is:unread"),
                    "max_results": cfg.get("max_results").and_then(|v| v.as_i64()).unwrap_or(5)
                });
                match mcp_registry::call_server_tool(
                    data_dir,
                    &job.target_ref,
                    tool_name,
                    poll_args,
                )
                .await
                {
                    Ok(res) => {
                        let list = res["result"]["data"]["messages"]
                            .as_array()
                            .or_else(|| res["result"]["data"]["items"].as_array())
                            .or_else(|| res["result"]["items"].as_array())
                            .cloned()
                            .unwrap_or_default();
                        for item in &list {
                            let tid = item["id"]
                                .as_str()
                                .or_else(|| item["threadId"].as_str())
                                .map(|s| s.to_string());
                            let subj = item["subject"]
                                .as_str()
                                .or_else(|| item["snippet"].as_str())
                                .unwrap_or("Polled message");
                            let from = item["sender"]
                                .as_str()
                                .or_else(|| item["from"].as_str())
                                .map(|s| s.to_string());
                            let text =
                                format!("[POLLED {}] {}", job.target_ref.to_uppercase(), subj);
                            if enqueue_inbound_item(
                                data_dir,
                                tx,
                                &job.target_ref,
                                tid,
                                from,
                                text,
                                &job.priority,
                                item,
                            )
                            .unwrap_or(false)
                            {
                                items_ingested += 1;
                            }
                        }
                        (
                            "ok".to_string(),
                            format!(
                                "Polled '{}' via {}: {} fetched, {} new enqueued.",
                                job.target_ref,
                                tool_name,
                                list.len(),
                                items_ingested
                            ),
                        )
                    }
                    Err(e) => {
                        if job.alert_on_failure {
                            alert_sent = maybe_send_admin_alert(data_dir, tx, &job.name, &e).await;
                        }
                        ("error".to_string(), e)
                    }
                }
            }
        }
        "custom_prompt" => {
            let prompt = cfg
                .get("prompt")
                .and_then(|v| v.as_str())
                .unwrap_or(&job.target_ref)
                .trim();
            if prompt.is_empty() {
                (
                    "error".to_string(),
                    "Custom prompt job has empty prompt.".to_string(),
                )
            } else {
                match enqueue_inbound_item(
                    data_dir,
                    tx,
                    "cron",
                    None,
                    Some("scheduler@invariagate.local".to_string()),
                    prompt.to_string(),
                    &job.priority,
                    &json!({ "job_id": job.id, "job_name": job.name }),
                ) {
                    Ok(true) => {
                        items_ingested = 1;
                        (
                            "ok".to_string(),
                            format!("Enqueued scheduled task '{}' into worker queue.", job.name),
                        )
                    }
                    Ok(false) => ("ok".to_string(), "Skipped duplicate item.".to_string()),
                    Err(e) => ("error".to_string(), e),
                }
            }
        }
        other => ("error".to_string(), format!("Unknown job_kind: {}", other)),
    };

    let latency_ms = t0.elapsed().as_millis() as u64;
    let ran_at = Utc::now();
    let ran_at_str = ran_at.to_rfc3339();
    let next_run_str = (ran_at + ChronoDuration::seconds(job.interval_secs)).to_rfc3339();

    let rec = SchedulerRunRecord {
        id: format!("srun_{}", &Uuid::new_v4().simple().to_string()[..8]),
        job_id: job.id.clone(),
        job_name: job.name.clone(),
        job_kind: job.job_kind.clone(),
        status: status.clone(),
        latency_ms,
        items_ingested,
        alert_sent,
        message: message.clone(),
        ran_at: ran_at_str.clone(),
    };

    let conn = open_db(&data_dir.join(SCHEDULER_DB_FILE))?;
    conn.execute(
        "UPDATE scheduled_jobs SET
           last_run_at = ?1,
           next_run_at = ?2,
           last_status = ?3,
           last_message = ?4,
           run_count = run_count + 1,
           items_ingested = items_ingested + ?5
         WHERE id = ?6",
        params![
            ran_at_str,
            next_run_str,
            status,
            message,
            items_ingested,
            job.id
        ],
    )
    .map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO scheduler_runs
         (id, job_id, job_name, job_kind, status, latency_ms, items_ingested, alert_sent, message, ran_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![
            rec.id,
            rec.job_id,
            rec.job_name,
            rec.job_kind,
            rec.status,
            rec.latency_ms as i64,
            rec.items_ingested,
            if rec.alert_sent { 1 } else { 0 },
            rec.message,
            rec.ran_at
        ],
    )
    .map_err(|e| e.to_string())?;

    if let Some(bus) = tx {
        let hb = compute_heartbeat(data_dir, db_path, ledger_path, 10);
        stream_server::publish_event(
            bus,
            "scheduler_heartbeat",
            &serde_json::to_value(&hb).unwrap_or(json!({})),
        );
    }

    Ok(rec)
}

pub async fn run_due_jobs(
    data_dir: &Path,
    db_path: &Path,
    ledger_path: &Path,
    tx: Option<&broadcast::Sender<String>>,
) -> Vec<SchedulerRunRecord> {
    let now = Utc::now();
    let due_ids: Vec<String> = list_jobs(data_dir)
        .unwrap_or_default()
        .into_iter()
        .filter(|j| {
            j.enabled
                && DateTime::parse_from_rfc3339(&j.next_run_at)
                    .map(|dt| dt.with_timezone(&Utc) <= now)
                    .unwrap_or(true)
        })
        .map(|j| j.id)
        .collect();
    let mut out = Vec::new();
    for id in due_ids {
        if let Ok(rec) = run_job_now(data_dir, db_path, ledger_path, tx, &id).await {
            out.push(rec);
        }
    }
    out
}

pub fn spawn_scheduler(
    data_dir: PathBuf,
    db_path: PathBuf,
    ledger_path: PathBuf,
    tx: broadcast::Sender<String>,
) {
    std::thread::spawn(move || {
        let Ok(rt) = tokio::runtime::Runtime::new() else {
            return;
        };
        rt.block_on(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(DEFAULT_TICK_SECS));
            loop {
                interval.tick().await;
                let _ = run_due_jobs(&data_dir, &db_path, &ledger_path, Some(&tx)).await;
                let hb = compute_heartbeat(&data_dir, &db_path, &ledger_path, 10);
                stream_server::publish_event(
                    &tx,
                    "scheduler_heartbeat",
                    &serde_json::to_value(&hb).unwrap_or(json!({})),
                );
            }
        });
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn seeds_default_watchers_and_persists_crud() {
        let dir = tempdir().unwrap();
        let jobs = list_jobs(dir.path()).unwrap();
        assert!(jobs.len() >= 4);
        assert!(jobs.iter().any(|j| j.job_kind == "hitl_sla_watch"));
        assert!(jobs.iter().any(|j| j.job_kind == "ledger_integrity_watch"));

        assert!(save_job(
            dir.path(),
            ScheduledJobInput {
                id: None,
                name: "Too Fast".into(),
                job_kind: "custom_prompt".into(),
                enabled: true,
                interval_secs: 2,
                target_ref: "test".into(),
                priority: "P2".into(),
                config_json: "{}".into(),
                alert_on_failure: false,
            }
        )
        .is_err());

        let created = save_job(
            dir.path(),
            ScheduledJobInput {
                id: None,
                name: "Daily Summary".into(),
                job_kind: "custom_prompt".into(),
                enabled: true,
                interval_secs: 300,
                target_ref: "summary".into(),
                priority: "P2".into(),
                config_json: r#"{"prompt":"Summarize today's inbox"}"#.into(),
                alert_on_failure: true,
            },
        )
        .unwrap();
        let toggled = toggle_job(dir.path(), &created.id, false).unwrap();
        assert!(!toggled.enabled);
        let remaining = delete_job(dir.path(), &created.id).unwrap();
        assert_eq!(remaining, jobs.len());
    }

    #[test]
    fn heartbeat_detects_valid_and_tampered_ledger() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("ops.db");
        let ledger_path = dir.path().join("ledger.jsonl");
        let _db = Database::open(&db_path).unwrap();
        let ledger = AuditLedger::new(ledger_path.clone()).unwrap();
        ledger
            .append(
                "tr_ok",
                "invariagate",
                "credit.issue",
                "ord_1",
                None,
                "NONE",
                &json!({}),
                &json!({}),
                &json!({}),
                "VERIFIED",
            )
            .unwrap();

        let healthy = compute_heartbeat(dir.path(), &db_path, &ledger_path, 10);
        assert!(healthy.ledger_valid);
        assert_eq!(healthy.overall_status, "healthy");

        let raw = std::fs::read_to_string(&ledger_path).unwrap();
        std::fs::write(&ledger_path, raw.replacen("VERIFIED", "TAMPERED", 1)).unwrap();

        let bad = compute_heartbeat(dir.path(), &db_path, &ledger_path, 10);
        assert!(!bad.ledger_valid);
        assert_eq!(bad.overall_status, "critical");
        assert!(bad.alerts.iter().any(|a| a.code == "LEDGER_INVALID"));
    }

    #[tokio::test]
    async fn custom_prompt_ingests_event_and_broadcasts_sse() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("ops.db");
        let ledger_path = dir.path().join("ledger.jsonl");
        let _db = Database::open(&db_path).unwrap();
        let _ledger = AuditLedger::new(ledger_path.clone()).unwrap();
        let tx = stream_server::create_event_bus();
        let mut rx = tx.subscribe();

        let job = save_job(
            dir.path(),
            ScheduledJobInput {
                id: None,
                name: "Morning Triage".into(),
                job_kind: "custom_prompt".into(),
                enabled: true,
                interval_secs: 60,
                target_ref: "morning".into(),
                priority: "P1".into(),
                config_json: r#"{"prompt":"Check pending tickets and summarize risks"}"#.into(),
                alert_on_failure: false,
            },
        )
        .unwrap();

        let rec = run_job_now(dir.path(), &db_path, &ledger_path, Some(&tx), &job.id)
            .await
            .unwrap();
        assert_eq!(rec.status, "ok");
        assert_eq!(rec.items_ingested, 1);

        let conn = ingest::open_db(&dir.path().join("inbound_events.db")).unwrap();
        let events = ingest::list_recent(&conn, 5).unwrap();
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].channel, "cron");

        let mut saw_inbound = false;
        while let Ok(msg) = rx.try_recv() {
            if msg.contains("inbound_request") {
                saw_inbound = true;
            }
        }
        assert!(saw_inbound);
    }

    #[tokio::test]
    async fn composio_poll_reports_honest_warning_without_key() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("ops.db");
        let ledger_path = dir.path().join("ledger.jsonl");
        let _db = Database::open(&db_path).unwrap();
        let _ledger = AuditLedger::new(ledger_path.clone()).unwrap();

        let rec = run_job_now(dir.path(), &db_path, &ledger_path, None, "job_poll_gmail")
            .await
            .unwrap();
        assert_eq!(rec.status, "warning");
        assert!(rec.message.contains("COMPOSIO_API_KEY"));
        let runs = list_runs(dir.path(), 10).unwrap();
        assert_eq!(runs.len(), 1);
    }
}
