use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::Path;
use std::sync::{Mutex, OnceLock};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerCheckpoint {
    pub job_id: String,
    pub trace_id: Option<String>,
    pub stage: String,
    pub status: String,
    pub state_json: String,
    pub note: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkerCheckpointInput {
    pub job_id: String,
    #[serde(default)]
    pub trace_id: Option<String>,
    pub stage: String,
    pub status: String,
    #[serde(default = "empty_obj")]
    pub state_json: String,
    #[serde(default)]
    pub note: String,
}

fn empty_obj() -> String {
    "{}".to_string()
}

fn interrupted_jobs() -> &'static Mutex<HashSet<String>> {
    static SET: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    SET.get_or_init(|| Mutex::new(HashSet::new()))
}

pub fn open_db(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let conn = Connection::open(path).map_err(|e| e.to_string())?;
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS worker_checkpoints (
            job_id      TEXT PRIMARY KEY,
            trace_id    TEXT,
            stage       TEXT NOT NULL,
            status      TEXT NOT NULL,
            state_json  TEXT NOT NULL,
            note        TEXT NOT NULL,
            updated_at  TEXT NOT NULL
        );
        "#,
    )
    .map_err(|e| e.to_string())?;
    Ok(conn)
}

pub fn request_interrupt(
    conn: &Connection,
    job_id: &str,
    reason: &str,
) -> Result<WorkerCheckpoint, String> {
    let jid = job_id.trim().to_string();
    if let Ok(mut set) = interrupted_jobs().lock() {
        set.insert(jid.clone());
    }
    let existing = get_checkpoint(conn, &jid).ok().flatten();
    let preserved_state = existing
        .as_ref()
        .map(|cp| cp.state_json.clone())
        .filter(|s| !s.trim().is_empty() && s.trim() != "{}")
        .unwrap_or_else(empty_obj);
    let preserved_stage = existing
        .as_ref()
        .map(|cp| cp.stage.clone())
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "interrupted".to_string());
    let preserved_trace = existing.and_then(|cp| cp.trace_id);

    save_checkpoint(
        conn,
        WorkerCheckpointInput {
            job_id: jid,
            trace_id: preserved_trace,
            stage: preserved_stage,
            status: "INTERRUPTED".to_string(),
            state_json: preserved_state,
            note: if reason.trim().is_empty() {
                "Operator interrupted active worker job".to_string()
            } else {
                reason.trim().to_string()
            },
        },
    )
}

pub fn get_checkpoint(conn: &Connection, job_id: &str) -> Result<Option<WorkerCheckpoint>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT job_id, trace_id, stage, status, state_json, note, updated_at
             FROM worker_checkpoints
             WHERE job_id = ?1
             LIMIT 1",
        )
        .map_err(|e| e.to_string())?;

    let mut rows = stmt
        .query_map(params![job_id.trim()], |row| {
            Ok(WorkerCheckpoint {
                job_id: row.get(0)?,
                trace_id: row.get(1)?,
                stage: row.get(2)?,
                status: row.get(3)?,
                state_json: row.get(4)?,
                note: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    match rows.next() {
        Some(r) => Ok(Some(r.map_err(|e| e.to_string())?)),
        None => Ok(None),
    }
}

pub fn clear_interrupt(job_id: &str) {
    if let Ok(mut set) = interrupted_jobs().lock() {
        set.remove(job_id.trim());
    }
}

pub fn is_interrupted(job_id: &str) -> bool {
    interrupted_jobs()
        .lock()
        .map(|s| s.contains(job_id.trim()))
        .unwrap_or(false)
}

pub fn save_checkpoint(
    conn: &Connection,
    input: WorkerCheckpointInput,
) -> Result<WorkerCheckpoint, String> {
    let now = Utc::now().to_rfc3339();
    conn.execute(
        r#"
        INSERT INTO worker_checkpoints (job_id, trace_id, stage, status, state_json, note, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
        ON CONFLICT(job_id) DO UPDATE SET
            trace_id = COALESCE(excluded.trace_id, worker_checkpoints.trace_id),
            stage = excluded.stage,
            status = excluded.status,
            state_json = excluded.state_json,
            note = excluded.note,
            updated_at = excluded.updated_at
        "#,
        params![
            input.job_id.trim(),
            input.trace_id,
            input.stage.trim(),
            input.status.trim(),
            input.state_json,
            input.note,
            now
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(WorkerCheckpoint {
        job_id: input.job_id.trim().to_string(),
        trace_id: input.trace_id,
        stage: input.stage.trim().to_string(),
        status: input.status.trim().to_string(),
        state_json: input.state_json,
        note: input.note,
        updated_at: now,
    })
}

pub fn list_checkpoints(conn: &Connection, limit: i64) -> Result<Vec<WorkerCheckpoint>, String> {
    let mut stmt = conn
        .prepare(
            "SELECT job_id, trace_id, stage, status, state_json, note, updated_at
             FROM worker_checkpoints
             ORDER BY updated_at DESC
             LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map(params![limit.max(1).min(200)], |row| {
            Ok(WorkerCheckpoint {
                job_id: row.get(0)?,
                trace_id: row.get(1)?,
                stage: row.get(2)?,
                status: row.get(3)?,
                state_json: row.get(4)?,
                note: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for r in rows {
        out.push(r.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saves_interrupts_and_lists_worker_checkpoints() {
        let dir = tempfile::tempdir().unwrap();
        let conn = open_db(&dir.path().join("worker_checkpoints.db")).unwrap();

        let cp = save_checkpoint(
            &conn,
            WorkerCheckpointInput {
                job_id: "job_test_1".into(),
                trace_id: Some("tr_123".into()),
                stage: "policy_guard".into(),
                status: "CHECKPOINTED".into(),
                state_json: r#"{"step":3}"#.into(),
                note: "Before write".into(),
            },
        )
        .unwrap();
        assert_eq!(cp.stage, "policy_guard");
        assert!(!is_interrupted("job_test_1"));

        let intr = request_interrupt(&conn, "job_test_1", "Operator stop").unwrap();
        assert_eq!(intr.status, "INTERRUPTED");
        assert!(is_interrupted("job_test_1"));

        clear_interrupt("job_test_1");
        assert!(!is_interrupted("job_test_1"));

        let list = list_checkpoints(&conn, 10).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].trace_id.as_deref(), Some("tr_123"));
    }
}
