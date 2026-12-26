use crate::models::{AppError, LedgerReceipt, LedgerVerifyResult};
use chrono::Utc;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};

const GENESIS_HASH: &str = "0000000000000000000000000000000000000000000000000000000000000000";

pub struct AuditLedger {
    pub path: PathBuf,
}

impl AuditLedger {
    pub fn new(path: PathBuf) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        if !path.exists() {
            fs::write(&path, "")?;
        }
        Ok(Self { path })
    }

    pub fn hash_value(val: &Value) -> String {
        let s = serde_json::to_string(val).unwrap_or_default();
        let mut h = Sha256::new();
        h.update(s.as_bytes());
        hex::encode(h.finalize())
    }

    fn compute_record_hash(
        seq: u64,
        trace_id: &str,
        timestamp_utc: &str,
        mode: &str,
        action_type: &str,
        target_id: &str,
        policy_rule_id: &Option<String>,
        chaos_mode: &str,
        pre_state_hash: &str,
        expected_post_hash: &str,
        actual_post_hash: &str,
        verdict: &str,
        prev_hash: &str,
    ) -> String {
        let canonical = json!({
            "seq": seq,
            "trace_id": trace_id,
            "timestamp_utc": timestamp_utc,
            "mode": mode,
            "action_type": action_type,
            "target_id": target_id,
            "policy_rule_id": policy_rule_id,
            "chaos_mode": chaos_mode,
            "pre_state_hash": pre_state_hash,
            "expected_post_hash": expected_post_hash,
            "actual_post_hash": actual_post_hash,
            "verdict": verdict,
            "prev_hash": prev_hash
        });
        let s = serde_json::to_string(&canonical).unwrap_or_default();
        let mut h = Sha256::new();
        h.update(s.as_bytes());
        hex::encode(h.finalize())
    }

    fn last_entry(&self) -> Result<Option<LedgerReceipt>, AppError> {
        let entries = self.read_all()?;
        Ok(entries.into_iter().last())
    }

    pub fn append(
        &self,
        trace_id: &str,
        mode: &str,
        action_type: &str,
        target_id: &str,
        policy_rule_id: Option<String>,
        chaos_mode: &str,
        pre_state: &Value,
        expected_post: &Value,
        actual_post: &Value,
        verdict: &str,
    ) -> Result<LedgerReceipt, AppError> {
        let last = self.last_entry()?;
        let seq = last.as_ref().map(|e| e.seq + 1).unwrap_or(1);
        let prev_hash = last
            .as_ref()
            .map(|e| e.record_hash.clone())
            .unwrap_or_else(|| GENESIS_HASH.to_string());
        let timestamp_utc = Utc::now().to_rfc3339();
        let pre_state_hash = Self::hash_value(pre_state);
        let expected_post_hash = Self::hash_value(expected_post);
        let actual_post_hash = Self::hash_value(actual_post);

        let record_hash = Self::compute_record_hash(
            seq,
            trace_id,
            &timestamp_utc,
            mode,
            action_type,
            target_id,
            &policy_rule_id,
            chaos_mode,
            &pre_state_hash,
            &expected_post_hash,
            &actual_post_hash,
            verdict,
            &prev_hash,
        );

        let receipt = LedgerReceipt {
            seq,
            trace_id: trace_id.to_string(),
            timestamp_utc,
            mode: mode.to_string(),
            action_type: action_type.to_string(),
            target_id: target_id.to_string(),
            policy_rule_id,
            chaos_mode: chaos_mode.to_string(),
            pre_state_hash,
            expected_post_hash,
            actual_post_hash,
            verdict: verdict.to_string(),
            prev_hash,
            record_hash,
        };

        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)?;
        writeln!(file, "{}", serde_json::to_string(&receipt)?)?;
        Ok(receipt)
    }

    pub fn read_all(&self) -> Result<Vec<LedgerReceipt>, AppError> {
        if !Path::new(&self.path).exists() {
            return Ok(vec![]);
        }
        let file = fs::File::open(&self.path)?;
        let reader = BufReader::new(file);
        let mut out = Vec::new();
        for line in reader.lines() {
            let line = line?;
            if line.trim().is_empty() {
                continue;
            }
            let r: LedgerReceipt = serde_json::from_str(&line).map_err(|e| {
                AppError::new("LEDGER_CORRUPT", format!("corrupt JSONL line: {}", e))
            })?;
            out.push(r);
        }
        Ok(out)
    }

    pub fn verify(&self) -> LedgerVerifyResult {
        let entries = match self.read_all() {
            Ok(e) => e,
            Err(err) => {
                return LedgerVerifyResult {
                    valid: false,
                    total_records: 0,
                    first_invalid_seq: Some(1),
                    message: err.message,
                };
            }
        };

        let mut expected_prev = GENESIS_HASH.to_string();
        for (idx, r) in entries.iter().enumerate() {
            let expected_seq = (idx as u64) + 1;
            if r.seq != expected_seq || r.prev_hash != expected_prev {
                return LedgerVerifyResult {
                    valid: false,
                    total_records: entries.len() as u64,
                    first_invalid_seq: Some(r.seq),
                    message: format!("Chain link broken at seq {}", r.seq),
                };
            }
            let recomputed = Self::compute_record_hash(
                r.seq,
                &r.trace_id,
                &r.timestamp_utc,
                &r.mode,
                &r.action_type,
                &r.target_id,
                &r.policy_rule_id,
                &r.chaos_mode,
                &r.pre_state_hash,
                &r.expected_post_hash,
                &r.actual_post_hash,
                &r.verdict,
                &r.prev_hash,
            );
            if recomputed != r.record_hash {
                return LedgerVerifyResult {
                    valid: false,
                    total_records: entries.len() as u64,
                    first_invalid_seq: Some(r.seq),
                    message: format!("SHA-256 hash mismatch detected at seq {}", r.seq),
                };
            }
            expected_prev = r.record_hash.clone();
        }

        LedgerVerifyResult {
            valid: true,
            total_records: entries.len() as u64,
            first_invalid_seq: None,
            message: format!("All {} audit receipts verified intact", entries.len()),
        }
    }
}
