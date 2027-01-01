use chrono::Utc;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use uuid::Uuid;

const TRAJECTORIES_FILE: &str = "trajectories.jsonl";
const MAX_TRAJECTORIES: usize = 512;
const MAX_STEPS_PER_TRAJECTORY: usize = 256;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrajectStep {
    pub index: usize,
    pub node_id: String,
    pub kind: String,
    pub status: String,
    pub latency_ms: u64,
    pub input_preview: String,
    pub output_preview: String,
    pub tool_name: Option<String>,
    pub timestamp: String,
    pub prev_hash: String,
    pub step_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrajectRecord {
    pub trajectory_id: String,
    pub job_id: String,
    pub runtime: String,
    pub model: Option<String>,
    pub tenant_id: String,
    pub request: String,
    pub status: String,
    pub forked_from: Option<String>,
    pub fork_step_index: Option<usize>,
    pub intervention: Option<String>,
    pub started_at: String,
    pub finished_at: Option<String>,
    pub steps: Vec<TrajectStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrajectSummary {
    pub trajectory_id: String,
    pub job_id: String,
    pub runtime: String,
    pub model: Option<String>,
    pub status: String,
    pub step_count: usize,
    pub failed_step_index: Option<usize>,
    pub forked_from: Option<String>,
    pub started_at: String,
    pub finished_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrajectIntegrityResult {
    pub trajectory_id: String,
    pub valid: bool,
    pub steps_checked: usize,
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrajectDivergenceResult {
    pub good_trajectory_id: String,
    pub bad_trajectory_id: String,
    pub diverged_at_step: Option<usize>,
    pub good_step_tool: Option<String>,
    pub bad_step_tool: Option<String>,
    pub bad_step_status: Option<String>,
    pub bad_step_detail: Option<String>,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "event", rename_all = "snake_case")]
enum TrajectLogEntry {
    Begin {
        trajectory_id: String,
        job_id: String,
        runtime: String,
        model: Option<String>,
        tenant_id: String,
        request: String,
        forked_from: Option<String>,
        fork_step_index: Option<usize>,
        intervention: Option<String>,
        timestamp: String,
    },
    Step {
        trajectory_id: String,
        step: TrajectStep,
    },
    Finish {
        trajectory_id: String,
        status: String,
        timestamp: String,
    },
}

fn sha256_hex(input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(input.as_bytes());
    hex::encode(hasher.finalize())
}

fn truncate_chars(s: &str, max_chars: usize) -> String {
    let mut out: String = s.chars().take(max_chars).collect();
    if s.chars().count() > max_chars {
        out.push_str("...");
    }
    out
}

pub fn trajectories_path(data_dir: &Path) -> PathBuf {
    data_dir.join(TRAJECTORIES_FILE)
}

fn append_entry(data_dir: &Path, entry: &TrajectLogEntry) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Failed to create data dir: {}", e))?;
    let path = trajectories_path(data_dir);
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("Failed to open trajectories.jsonl: {}", e))?;
    let line = serde_json::to_string(entry)
        .map_err(|e| format!("Failed to serialize trajectory entry: {}", e))?;
    writeln!(file, "{}", line)
        .map_err(|e| format!("Failed to append trajectories.jsonl: {}", e))?;
    Ok(())
}

fn compute_step_hash(step: &TrajectStep) -> String {
    let payload = format!(
        "{}|{}|{}|{}|{}|{}|{}|{}",
        step.index,
        step.node_id,
        step.kind,
        step.status,
        step.latency_ms,
        step.tool_name.as_deref().unwrap_or(""),
        step.timestamp,
        step.prev_hash
    );
    sha256_hex(&payload)
}

fn load_all_map(data_dir: &Path) -> HashMap<String, TrajectRecord> {
    let path = trajectories_path(data_dir);
    let Ok(content) = fs::read_to_string(&path) else {
        return HashMap::new();
    };
    let mut map: HashMap<String, TrajectRecord> = HashMap::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(entry) = serde_json::from_str::<TrajectLogEntry>(trimmed) else {
            continue;
        };
        match entry {
            TrajectLogEntry::Begin {
                trajectory_id,
                job_id,
                runtime,
                model,
                tenant_id,
                request,
                forked_from,
                fork_step_index,
                intervention,
                timestamp,
            } => {
                map.insert(
                    trajectory_id.clone(),
                    TrajectRecord {
                        trajectory_id,
                        job_id,
                        runtime,
                        model,
                        tenant_id,
                        request,
                        status: "running".to_string(),
                        forked_from,
                        fork_step_index,
                        intervention,
                        started_at: timestamp,
                        finished_at: None,
                        steps: Vec::new(),
                    },
                );
            }
            TrajectLogEntry::Step {
                trajectory_id,
                step,
            } => {
                if let Some(rec) = map.get_mut(&trajectory_id) {
                    if rec.steps.len() < MAX_STEPS_PER_TRAJECTORY {
                        rec.steps.push(step);
                    }
                }
            }
            TrajectLogEntry::Finish {
                trajectory_id,
                status,
                timestamp,
            } => {
                if let Some(rec) = map.get_mut(&trajectory_id) {
                    rec.status = status;
                    rec.finished_at = Some(timestamp);
                }
            }
        }
    }
    map
}

pub fn begin_trajectory(
    data_dir: &Path,
    job_id: &str,
    runtime: &str,
    model: Option<&str>,
    tenant_id: &str,
    request: &str,
) -> Result<String, String> {
    let trajectory_id = format!("traj_{}", &Uuid::new_v4().simple().to_string()[..12]);
    let entry = TrajectLogEntry::Begin {
        trajectory_id: trajectory_id.clone(),
        job_id: job_id.to_string(),
        runtime: runtime.to_string(),
        model: model.map(str::to_string),
        tenant_id: tenant_id.to_string(),
        request: truncate_chars(request, 600),
        forked_from: None,
        fork_step_index: None,
        intervention: None,
        timestamp: Utc::now().to_rfc3339(),
    };
    append_entry(data_dir, &entry)?;
    Ok(trajectory_id)
}

#[allow(clippy::too_many_arguments)]
pub fn record_step(
    data_dir: &Path,
    trajectory_id: &str,
    index: usize,
    node_id: &str,
    kind: &str,
    status: &str,
    latency_ms: u64,
    tool_name: Option<&str>,
    input_preview: &str,
    output_preview: &str,
    prev_hash: &str,
) -> Result<String, String> {
    let mut step = TrajectStep {
        index,
        node_id: node_id.to_string(),
        kind: kind.to_string(),
        status: status.to_string(),
        latency_ms,
        input_preview: truncate_chars(input_preview, 320),
        output_preview: truncate_chars(output_preview, 480),
        tool_name: tool_name.map(str::to_string),
        timestamp: Utc::now().to_rfc3339(),
        prev_hash: prev_hash.to_string(),
        step_hash: String::new(),
    };
    step.step_hash = compute_step_hash(&step);
    let hash = step.step_hash.clone();
    append_entry(
        data_dir,
        &TrajectLogEntry::Step {
            trajectory_id: trajectory_id.to_string(),
            step,
        },
    )?;
    Ok(hash)
}

pub fn finish_trajectory(data_dir: &Path, trajectory_id: &str, status: &str) -> Result<(), String> {
    append_entry(
        data_dir,
        &TrajectLogEntry::Finish {
            trajectory_id: trajectory_id.to_string(),
            status: status.to_string(),
            timestamp: Utc::now().to_rfc3339(),
        },
    )
}

pub fn get_trajectory(data_dir: &Path, trajectory_id: &str) -> Option<TrajectRecord> {
    load_all_map(data_dir).remove(trajectory_id.trim())
}

pub fn list_trajectories(data_dir: &Path, limit: usize) -> Vec<TrajectSummary> {
    let mut list: Vec<TrajectSummary> = load_all_map(data_dir)
        .into_values()
        .map(|rec| {
            let failed_step_index = rec
                .steps
                .iter()
                .find(|s| {
                    let st = s.status.to_lowercase();
                    st == "error" || st == "failed" || st == "blocked"
                })
                .map(|s| s.index);
            TrajectSummary {
                trajectory_id: rec.trajectory_id,
                job_id: rec.job_id,
                runtime: rec.runtime,
                model: rec.model,
                status: rec.status,
                step_count: rec.steps.len(),
                failed_step_index,
                forked_from: rec.forked_from,
                started_at: rec.started_at,
                finished_at: rec.finished_at,
            }
        })
        .collect();
    list.sort_by(|a, b| b.started_at.cmp(&a.started_at));
    list.truncate(limit.clamp(1, MAX_TRAJECTORIES));
    list
}

/// Zero-prefix counterfactual fork at step_index: copies steps 0..step_index hashes cleanly
/// without re-running prefix steps, then appends the intervention step.
pub fn fork_at_step(
    data_dir: &Path,
    source_trajectory_id: &str,
    step_index: usize,
    intervention: &str,
) -> Result<TrajectRecord, String> {
    let source = get_trajectory(data_dir, source_trajectory_id)
        .ok_or_else(|| format!("Trajectory '{}' not found.", source_trajectory_id))?;
    if step_index > source.steps.len() {
        return Err(format!(
            "Fork step {} exceeds recorded step count ({}).",
            step_index,
            source.steps.len()
        ));
    }

    let fork_id = format!("traj_fork_{}", &Uuid::new_v4().simple().to_string()[..10]);
    let now = Utc::now().to_rfc3339();
    append_entry(
        data_dir,
        &TrajectLogEntry::Begin {
            trajectory_id: fork_id.clone(),
            job_id: format!("{}_fork", source.job_id),
            runtime: source.runtime.clone(),
            model: source.model.clone(),
            tenant_id: source.tenant_id.clone(),
            request: source.request.clone(),
            forked_from: Some(source.trajectory_id.clone()),
            fork_step_index: Some(step_index),
            intervention: Some(intervention.trim().to_string()),
            timestamp: now,
        },
    )?;

    let mut prev_hash = "GENESIS".to_string();
    for (idx, step) in source.steps.iter().take(step_index).enumerate() {
        prev_hash = record_step(
            data_dir,
            &fork_id,
            idx,
            &step.node_id,
            &step.kind,
            &step.status,
            step.latency_ms,
            step.tool_name.as_deref(),
            &step.input_preview,
            &step.output_preview,
            &prev_hash,
        )?;
    }

    let _ = record_step(
        data_dir,
        &fork_id,
        step_index,
        "counterfactual_intervention",
        "fork",
        "ok",
        0,
        Some("traject_fork_at_step"),
        &format!(
            "Forked from {} at step {}",
            source.trajectory_id, step_index
        ),
        intervention,
        &prev_hash,
    )?;
    finish_trajectory(data_dir, &fork_id, "forked")?;
    get_trajectory(data_dir, &fork_id)
        .ok_or_else(|| "Failed to reload newly forked trajectory.".to_string())
}

pub fn verify_trajectory_integrity(data_dir: &Path, trajectory_id: &str) -> TrajectIntegrityResult {
    let Some(rec) = get_trajectory(data_dir, trajectory_id) else {
        return TrajectIntegrityResult {
            trajectory_id: trajectory_id.to_string(),
            valid: false,
            steps_checked: 0,
            reason: Some("Trajectory not found.".to_string()),
        };
    };

    let mut expected_prev = "GENESIS".to_string();
    for (i, step) in rec.steps.iter().enumerate() {
        if step.prev_hash != expected_prev {
            return TrajectIntegrityResult {
                trajectory_id: rec.trajectory_id,
                valid: false,
                steps_checked: i + 1,
                reason: Some(format!(
                    "Hash chain broken at step {} (prev_hash mismatch).",
                    step.index
                )),
            };
        }
        let recomputed = compute_step_hash(step);
        if step.step_hash != recomputed {
            return TrajectIntegrityResult {
                trajectory_id: rec.trajectory_id,
                valid: false,
                steps_checked: i + 1,
                reason: Some(format!(
                    "Step {} digest mismatch (record was modified).",
                    step.index
                )),
            };
        }
        expected_prev = step.step_hash.clone();
    }

    TrajectIntegrityResult {
        trajectory_id: rec.trajectory_id,
        valid: true,
        steps_checked: rec.steps.len(),
        reason: None,
    }
}

pub fn find_failure_divergence(
    data_dir: &Path,
    good_trajectory_id: &str,
    bad_trajectory_id: &str,
) -> Result<TrajectDivergenceResult, String> {
    let good = get_trajectory(data_dir, good_trajectory_id)
        .ok_or_else(|| format!("Good trajectory '{}' not found.", good_trajectory_id))?;
    let bad = get_trajectory(data_dir, bad_trajectory_id)
        .ok_or_else(|| format!("Bad trajectory '{}' not found.", bad_trajectory_id))?;

    let max_len = good.steps.len().max(bad.steps.len());
    for i in 0..max_len {
        let gs = good.steps.get(i);
        let bs = bad.steps.get(i);
        let differs = match (gs, bs) {
            (Some(g), Some(b)) => {
                g.tool_name != b.tool_name || g.status != b.status || g.node_id != b.node_id
            }
            _ => true,
        };
        if differs {
            let summary = format!(
                "Runs diverge at step {}: good={}/{} vs bad={}/{}",
                i,
                gs.and_then(|s| s.tool_name.as_deref())
                    .or_else(|| gs.map(|s| s.node_id.as_str()))
                    .unwrap_or("none"),
                gs.map(|s| s.status.as_str()).unwrap_or("missing"),
                bs.and_then(|s| s.tool_name.as_deref())
                    .or_else(|| bs.map(|s| s.node_id.as_str()))
                    .unwrap_or("none"),
                bs.map(|s| s.status.as_str()).unwrap_or("missing"),
            );
            return Ok(TrajectDivergenceResult {
                good_trajectory_id: good.trajectory_id,
                bad_trajectory_id: bad.trajectory_id,
                diverged_at_step: Some(i),
                good_step_tool: gs.and_then(|s| s.tool_name.clone()),
                bad_step_tool: bs.and_then(|s| s.tool_name.clone()),
                bad_step_status: bs.map(|s| s.status.clone()),
                bad_step_detail: bs.map(|s| s.output_preview.clone()),
                summary,
            });
        }
    }

    Ok(TrajectDivergenceResult {
        good_trajectory_id: good.trajectory_id,
        bad_trajectory_id: bad.trajectory_id,
        diverged_at_step: None,
        good_step_tool: None,
        bad_step_tool: None,
        bad_step_status: None,
        bad_step_detail: None,
        summary: "No divergence found between trajectories.".to_string(),
    })
}

/// Helper used by Agent Learning Kit scorer IPC to extract the actual tool sequence.
pub fn extract_tool_sequence(data_dir: &Path, trajectory_id: &str) -> Result<Vec<String>, String> {
    let rec = get_trajectory(data_dir, trajectory_id)
        .ok_or_else(|| format!("Trajectory '{}' not found.", trajectory_id))?;
    Ok(rec
        .steps
        .iter()
        .filter_map(|s| {
            s.tool_name
                .clone()
                .filter(|t| !t.trim().is_empty())
                .or_else(|| {
                    if s.kind == "tool" {
                        Some(s.node_id.clone())
                    } else {
                        None
                    }
                })
        })
        .collect())
}

pub fn summary_json(data_dir: &Path, limit: usize) -> Value {
    let list = list_trajectories(data_dir, limit);
    json!({
        "count": list.len(),
        "path": trajectories_path(data_dir).to_string_lossy().to_string(),
        "trajectories": list
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn records_verifies_and_detects_tampering() {
        let dir = tempdir().unwrap();
        let tid = begin_trajectory(
            dir.path(),
            "job_1",
            "invariagate_native",
            Some("nemotron-3-ultra"),
            "default",
            "Check order ord_1001",
        )
        .unwrap();
        let h0 = record_step(
            dir.path(),
            &tid,
            0,
            "db_read",
            "tool",
            "ok",
            12,
            Some("db_query_readonly"),
            "SELECT * FROM orders",
            "1 row",
            "GENESIS",
        )
        .unwrap();
        let _h1 = record_step(
            dir.path(),
            &tid,
            1,
            "policy_check",
            "guard",
            "ok",
            2,
            Some("guard_evaluate_action"),
            "credit.issue",
            "ALLOW",
            &h0,
        )
        .unwrap();
        finish_trajectory(dir.path(), &tid, "succeeded").unwrap();

        let ok = verify_trajectory_integrity(dir.path(), &tid);
        assert!(ok.valid);
        assert_eq!(ok.steps_checked, 2);

        // Tamper with a single byte on disk
        let path = trajectories_path(dir.path());
        let tampered = fs::read_to_string(&path)
            .unwrap()
            .replace("\"ok\"", "\"hacked\"");
        fs::write(&path, tampered).unwrap();
        let bad = verify_trajectory_integrity(dir.path(), &tid);
        assert!(!bad.valid);
        assert!(bad.reason.unwrap().contains("digest mismatch"));
    }

    #[test]
    fn forks_at_step_without_prefix_replay_and_finds_divergence() {
        let dir = tempdir().unwrap();
        let good = begin_trajectory(dir.path(), "j_ok", "omega", None, "default", "task").unwrap();
        let g0 = record_step(
            dir.path(),
            &good,
            0,
            "input",
            "input",
            "ok",
            5,
            Some("omega.input"),
            "task",
            "task",
            "GENESIS",
        )
        .unwrap();
        let _g1 = record_step(
            dir.path(),
            &good,
            1,
            "agent",
            "agent",
            "ok",
            900,
            Some("search_docs"),
            "q",
            "found",
            &g0,
        )
        .unwrap();
        finish_trajectory(dir.path(), &good, "succeeded").unwrap();

        let bad = begin_trajectory(dir.path(), "j_bad", "omega", None, "default", "task").unwrap();
        let b0 = record_step(
            dir.path(),
            &bad,
            0,
            "input",
            "input",
            "ok",
            5,
            Some("omega.input"),
            "task",
            "task",
            "GENESIS",
        )
        .unwrap();
        let _b1 = record_step(
            dir.path(),
            &bad,
            1,
            "agent",
            "agent",
            "error",
            400,
            Some("search_docs"),
            "q",
            "timeout",
            &b0,
        )
        .unwrap();
        finish_trajectory(dir.path(), &bad, "failed").unwrap();

        let div = find_failure_divergence(dir.path(), &good, &bad).unwrap();
        assert_eq!(div.diverged_at_step, Some(1));
        assert_eq!(div.bad_step_status.as_deref(), Some("error"));

        let forked =
            fork_at_step(dir.path(), &bad, 1, "Retry search_docs with cached index").unwrap();
        assert_eq!(forked.forked_from.as_deref(), Some(bad.as_str()));
        assert_eq!(forked.fork_step_index, Some(1));
        assert_eq!(forked.steps.len(), 2);
        assert!(verify_trajectory_integrity(dir.path(), &forked.trajectory_id).valid);
    }
}
