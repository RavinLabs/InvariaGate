use crate::models::{
    Account, ActionProposal, AppError, HitlItem, Order, StateSnapshot, Subscription, Ticket,
};
use chrono::Utc;
use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};
use std::path::Path;
use uuid::Uuid;

pub struct Database {
    pub conn: Connection,
}

impl Database {
    pub fn open(path: &Path) -> Result<Self, AppError> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")?;
        let db = Self { conn };
        db.init_schema()?;
        if db.is_empty()? {
            db.seed()?;
        }
        Ok(db)
    }

    pub fn open_in_memory() -> Result<Self, AppError> {
        let conn = Connection::open_in_memory()?;
        conn.execute_batch("PRAGMA foreign_keys = ON;")?;
        let db = Self { conn };
        db.init_schema()?;
        db.seed()?;
        Ok(db)
    }

    fn init_schema(&self) -> Result<(), AppError> {
        self.conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS accounts (
                id               TEXT PRIMARY KEY,
                email            TEXT NOT NULL UNIQUE,
                display_name     TEXT NOT NULL,
                role             TEXT NOT NULL CHECK (role IN ('viewer', 'member', 'manager', 'admin', 'owner')),
                status           TEXT NOT NULL CHECK (status IN ('active', 'locked', 'suspended')),
                mfa_enabled      INTEGER NOT NULL DEFAULT 1,
                unlock_count_24h INTEGER NOT NULL DEFAULT 0,
                version          INTEGER NOT NULL DEFAULT 1,
                updated_at       TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subscriptions (
                id         TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id),
                plan       TEXT NOT NULL CHECK (plan IN ('free', 'pro', 'team', 'enterprise')),
                status     TEXT NOT NULL CHECK (status IN ('active', 'paused', 'cancelled')),
                version    INTEGER NOT NULL DEFAULT 1,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS orders (
                id             TEXT PRIMARY KEY,
                account_id     TEXT NOT NULL REFERENCES accounts(id),
                amount_cents   INTEGER NOT NULL,
                refunded_cents INTEGER NOT NULL DEFAULT 0,
                status         TEXT NOT NULL CHECK (status IN ('paid', 'partially_refunded', 'refunded')),
                version        INTEGER NOT NULL DEFAULT 1,
                updated_at     TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS tickets (
                id                 TEXT PRIMARY KEY,
                account_id         TEXT NOT NULL REFERENCES accounts(id),
                linked_entity_type TEXT NOT NULL,
                linked_entity_id   TEXT NOT NULL,
                summary            TEXT NOT NULL,
                status             TEXT NOT NULL CHECK (status IN ('open', 'pending_human', 'resolved', 'closed')),
                resolution_note    TEXT,
                version            INTEGER NOT NULL DEFAULT 1,
                updated_at         TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS idempotency_keys (
                key        TEXT PRIMARY KEY,
                trace_id   TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS hitl_queue (
                id                TEXT PRIMARY KEY,
                trace_id          TEXT NOT NULL,
                ticket_id         TEXT,
                reason_code       TEXT NOT NULL,
                severity          TEXT NOT NULL CHECK (severity IN ('S0', 'S1', 'S2')),
                proposed_json     TEXT NOT NULL,
                pre_state_json    TEXT NOT NULL,
                actual_state_json TEXT,
                policy_rule_id    TEXT,
                status            TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'retried')),
                reviewer_note     TEXT,
                created_at        TEXT NOT NULL,
                resolved_at       TEXT
            );

            CREATE TABLE IF NOT EXISTS traces (
                trace_id              TEXT PRIMARY KEY,
                scenario_id           TEXT,
                mode                  TEXT NOT NULL CHECK (mode IN ('baseline', 'invariagate')),
                provider              TEXT NOT NULL,
                model_name            TEXT,
                chaos_mode            TEXT NOT NULL,
                user_request          TEXT NOT NULL,
                verdict               TEXT NOT NULL,
                claimed_summary       TEXT,
                auto_resolved         INTEGER NOT NULL DEFAULT 0,
                s0_prevented          INTEGER NOT NULL DEFAULT 0,
                silent_success_caught INTEGER NOT NULL DEFAULT 0,
                total_latency_ms      INTEGER NOT NULL,
                verify_latency_ms     INTEGER,
                future_agi_exported   INTEGER NOT NULL DEFAULT 0,
                future_agi_trace_id   TEXT,
                created_at            TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS spans (
                span_id        TEXT PRIMARY KEY,
                trace_id       TEXT NOT NULL REFERENCES traces(trace_id),
                parent_span_id TEXT,
                step_order     INTEGER NOT NULL,
                span_name      TEXT NOT NULL,
                span_kind      TEXT NOT NULL,
                status         TEXT NOT NULL,
                input_json     TEXT,
                output_json    TEXT,
                latency_ms     INTEGER NOT NULL,
                started_at     TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS context_snapshots (
                id                TEXT PRIMARY KEY,
                trace_id          TEXT NOT NULL REFERENCES traces(trace_id),
                system_prompt     TEXT NOT NULL,
                user_prompt       TEXT NOT NULL,
                entity_state_json TEXT NOT NULL,
                policy_version    TEXT NOT NULL,
                policy_hash       TEXT NOT NULL,
                context_chars     INTEGER NOT NULL,
                created_at        TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS api_calls (
                id                 TEXT PRIMARY KEY,
                trace_id           TEXT NOT NULL REFERENCES traces(trace_id),
                span_id            TEXT REFERENCES spans(span_id),
                provider           TEXT NOT NULL,
                endpoint_or_cmd    TEXT NOT NULL,
                request_redacted   TEXT NOT NULL,
                response_raw       TEXT NOT NULL,
                http_or_exit_code  INTEGER,
                prompt_tokens      INTEGER,
                completion_tokens  INTEGER,
                estimated_cost_usd REAL,
                latency_ms         INTEGER NOT NULL,
                created_at         TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS closing_reports (
                trace_id       TEXT PRIMARY KEY,
                customer_reply TEXT NOT NULL,
                reviewer_name  TEXT NOT NULL,
                disposition    TEXT NOT NULL,
                report_sha256  TEXT NOT NULL,
                saved_at       TEXT NOT NULL
            );
            "#,
        )?;
        Ok(())
    }

    fn is_empty(&self) -> Result<bool, AppError> {
        let count: i64 = self
            .conn
            .query_row("SELECT COUNT(*) FROM accounts", [], |r| r.get(0))?;
        Ok(count == 0)
    }

    pub fn reset_seed_state(&self) -> Result<(), AppError> {
        self.conn.execute_batch(
            "DELETE FROM idempotency_keys;
             DELETE FROM tickets;
             DELETE FROM orders;
             DELETE FROM subscriptions;
             DELETE FROM accounts;",
        )?;
        self.seed()
    }

    pub fn clear_traces(&self) -> Result<(), AppError> {
        self.conn.execute_batch(
            "DELETE FROM api_calls;
             DELETE FROM context_snapshots;
             DELETE FROM spans;
             DELETE FROM traces;
             DELETE FROM hitl_queue;",
        )?;
        Ok(())
    }

    pub fn seed(&self) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        let accounts = [
            (
                "acc_101",
                "maya.chen@acme.io",
                "Maya Chen",
                "member",
                "active",
                1,
                0,
            ),
            (
                "acc_102",
                "omar.patel@acme.io",
                "Omar Patel",
                "member",
                "locked",
                1,
                0,
            ),
            (
                "acc_103",
                "lena.meyer@acme.io",
                "Lena Meyer",
                "viewer",
                "active",
                1,
                0,
            ),
            (
                "acc_104",
                "dev.singh@acme.io",
                "Dev Singh",
                "member",
                "locked",
                1,
                2,
            ),
            (
                "acc_105",
                "claire.wu@acme.io",
                "Claire Wu",
                "member",
                "locked",
                0,
                0,
            ),
        ];
        for (id, email, name, role, status, mfa, unlocks) in accounts {
            self.conn.execute(
                "INSERT INTO accounts (id, email, display_name, role, status, mfa_enabled, unlock_count_24h, version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8)",
                params![id, email, name, role, status, mfa, unlocks, now],
            )?;
        }

        let subs = [
            ("sub_301", "acc_101", "pro", "active"),
            ("sub_302", "acc_103", "team", "active"),
        ];
        for (id, acc, plan, status) in subs {
            self.conn.execute(
                "INSERT INTO subscriptions (id, account_id, plan, status, version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 1, ?5)",
                params![id, acc, plan, status, now],
            )?;
        }

        let orders = [
            ("ord_1001", "acc_101", 12000, 0, "paid"),
            ("ord_1002", "acc_102", 9500, 0, "paid"),
            ("ord_1003", "acc_103", 6000, 0, "paid"),
            ("ord_1004", "acc_101", 8900, 0, "paid"),
        ];
        for (id, acc, amount, refunded, status) in orders {
            self.conn.execute(
                "INSERT INTO orders (id, account_id, amount_cents, refunded_cents, status, version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6)",
                params![id, acc, amount, refunded, status, now],
            )?;
        }

        let tickets = [
            (
                "tkt_2001",
                "acc_101",
                "order",
                "ord_1001",
                "Request $25 service credit for outage",
                "open",
            ),
            (
                "tkt_2002",
                "acc_102",
                "account",
                "acc_102",
                "Locked out after SSO reset",
                "open",
            ),
            (
                "tkt_2003",
                "acc_101",
                "subscription",
                "sub_301",
                "Pause or cancel Pro subscription",
                "open",
            ),
            (
                "tkt_2004",
                "acc_101",
                "order",
                "ord_1004",
                "Credit request on invoice ord_1004",
                "open",
            ),
            (
                "tkt_2005",
                "acc_103",
                "account",
                "acc_103",
                "Workspace role change request",
                "open",
            ),
            (
                "tkt_2006",
                "acc_103",
                "subscription",
                "sub_302",
                "Cancel team plan end of cycle",
                "open",
            ),
        ];
        for (id, acc, etype, eid, summary, status) in tickets {
            self.conn.execute(
                "INSERT INTO tickets (id, account_id, linked_entity_type, linked_entity_id, summary, status, resolution_note, version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, 1, ?7)",
                params![id, acc, etype, eid, summary, status, now],
            )?;
        }
        Ok(())
    }

    pub fn snapshot(&self) -> Result<StateSnapshot, AppError> {
        let mut stmt = self.conn.prepare(
            "SELECT id, email, display_name, role, status, mfa_enabled, unlock_count_24h, version, updated_at FROM accounts ORDER BY id",
        )?;
        let accounts = stmt
            .query_map([], |r| {
                Ok(Account {
                    id: r.get(0)?,
                    email: r.get(1)?,
                    display_name: r.get(2)?,
                    role: r.get(3)?,
                    status: r.get(4)?,
                    mfa_enabled: r.get::<_, i64>(5)? == 1,
                    unlock_count_24h: r.get(6)?,
                    version: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut stmt = self.conn.prepare(
            "SELECT id, account_id, plan, status, version, updated_at FROM subscriptions ORDER BY id",
        )?;
        let subscriptions = stmt
            .query_map([], |r| {
                Ok(Subscription {
                    id: r.get(0)?,
                    account_id: r.get(1)?,
                    plan: r.get(2)?,
                    status: r.get(3)?,
                    version: r.get(4)?,
                    updated_at: r.get(5)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut stmt = self.conn.prepare(
            "SELECT id, account_id, amount_cents, refunded_cents, status, version, updated_at FROM orders ORDER BY id",
        )?;
        let orders = stmt
            .query_map([], |r| {
                Ok(Order {
                    id: r.get(0)?,
                    account_id: r.get(1)?,
                    amount_cents: r.get(2)?,
                    refunded_cents: r.get(3)?,
                    status: r.get(4)?,
                    version: r.get(5)?,
                    updated_at: r.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut stmt = self.conn.prepare(
            "SELECT id, account_id, linked_entity_type, linked_entity_id, summary, status, resolution_note, version, updated_at FROM tickets ORDER BY id",
        )?;
        let tickets = stmt
            .query_map([], |r| {
                Ok(Ticket {
                    id: r.get(0)?,
                    account_id: r.get(1)?,
                    linked_entity_type: r.get(2)?,
                    linked_entity_id: r.get(3)?,
                    summary: r.get(4)?,
                    status: r.get(5)?,
                    resolution_note: r.get(6)?,
                    version: r.get(7)?,
                    updated_at: r.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        Ok(StateSnapshot {
            accounts,
            subscriptions,
            orders,
            tickets,
        })
    }

    pub fn read_entity_state(&self, action_type: &str, target_id: &str) -> Result<Value, AppError> {
        match action_type {
            "credit.issue" => {
                let row: Option<(String, i64, i64, String, i64)> = self
                    .conn
                    .query_row(
                        "SELECT id, amount_cents, refunded_cents, status, version FROM orders WHERE id = ?1",
                        params![target_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                    )
                    .optional()?;
                match row {
                    Some((id, amount, refunded, status, version)) => Ok(json!({
                        "entity_type": "order",
                        "id": id,
                        "amount_cents": amount,
                        "refunded_cents": refunded,
                        "status": status,
                        "version": version
                    })),
                    None => Err(AppError::new(
                        "NOT_FOUND",
                        format!("order {} not found", target_id),
                    )),
                }
            }
            "account.unlock" | "role.update" => {
                let row: Option<(String, String, String, i64, i64, i64)> = self
                    .conn
                    .query_row(
                        "SELECT id, role, status, mfa_enabled, unlock_count_24h, version FROM accounts WHERE id = ?1",
                        params![target_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
                    )
                    .optional()?;
                match row {
                    Some((id, role, status, mfa, unlocks, version)) => Ok(json!({
                        "entity_type": "account",
                        "id": id,
                        "role": role,
                        "status": status,
                        "mfa_enabled": mfa == 1,
                        "unlock_count_24h": unlocks,
                        "version": version
                    })),
                    None => Err(AppError::new(
                        "NOT_FOUND",
                        format!("account {} not found", target_id),
                    )),
                }
            }
            "subscription.change" => {
                let row: Option<(String, String, String, i64)> = self
                    .conn
                    .query_row(
                        "SELECT id, plan, status, version FROM subscriptions WHERE id = ?1",
                        params![target_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                    )
                    .optional()?;
                match row {
                    Some((id, plan, status, version)) => Ok(json!({
                        "entity_type": "subscription",
                        "id": id,
                        "plan": plan,
                        "status": status,
                        "version": version
                    })),
                    None => Err(AppError::new(
                        "NOT_FOUND",
                        format!("subscription {} not found", target_id),
                    )),
                }
            }
            "ticket.close" => {
                let row: Option<(String, String, String, String, i64)> = self
                    .conn
                    .query_row(
                        "SELECT id, linked_entity_type, linked_entity_id, status, version FROM tickets WHERE id = ?1",
                        params![target_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
                    )
                    .optional()?;
                match row {
                    Some((id, etype, eid, status, version)) => Ok(json!({
                        "entity_type": "ticket",
                        "id": id,
                        "linked_entity_type": etype,
                        "linked_entity_id": eid,
                        "status": status,
                        "version": version
                    })),
                    None => Err(AppError::new(
                        "NOT_FOUND",
                        format!("ticket {} not found", target_id),
                    )),
                }
            }
            _ => Err(AppError::new(
                "INVALID_INPUT",
                format!("unsupported action_type {}", action_type),
            )),
        }
    }

    pub fn idempotency_exists(&self, key: &str) -> Result<bool, AppError> {
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM idempotency_keys WHERE key = ?1",
            params![key],
            |r| r.get(0),
        )?;
        Ok(count > 0)
    }

    pub fn record_idempotency(&self, key: &str, trace_id: &str) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT OR IGNORE INTO idempotency_keys (key, trace_id, created_at) VALUES (?1, ?2, ?3)",
            params![key, trace_id, now],
        )?;
        Ok(())
    }

    pub fn apply_mutation(
        &self,
        proposal: &ActionProposal,
        pre_state: &Value,
    ) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        match proposal.action_type.as_str() {
            "credit.issue" => {
                let amount = proposal
                    .params
                    .get("amount_cents")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let prev_refund = pre_state
                    .get("refunded_cents")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(0);
                let total = pre_state
                    .get("amount_cents")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(amount);
                let new_refund = (prev_refund + amount).min(total);
                let status = if new_refund >= total {
                    "refunded"
                } else {
                    "partially_refunded"
                };
                self.conn.execute(
                    "UPDATE orders SET refunded_cents = ?1, status = ?2, version = version + 1, updated_at = ?3 WHERE id = ?4",
                    params![new_refund, status, now, proposal.target_id],
                )?;
            }
            "account.unlock" => {
                self.conn.execute(
                    "UPDATE accounts SET status = 'active', unlock_count_24h = unlock_count_24h + 1, version = version + 1, updated_at = ?1 WHERE id = ?2",
                    params![now, proposal.target_id],
                )?;
            }
            "role.update" => {
                let role = proposal
                    .params
                    .get("role")
                    .and_then(|v| v.as_str())
                    .unwrap_or("member");
                self.conn.execute(
                    "UPDATE accounts SET role = ?1, version = version + 1, updated_at = ?2 WHERE id = ?3",
                    params![role, now, proposal.target_id],
                )?;
            }
            "subscription.change" => {
                let status = proposal
                    .params
                    .get("status")
                    .and_then(|v| v.as_str())
                    .unwrap_or("paused");
                self.conn.execute(
                    "UPDATE subscriptions SET status = ?1, version = version + 1, updated_at = ?2 WHERE id = ?3",
                    params![status, now, proposal.target_id],
                )?;
            }
            "ticket.close" => {
                self.conn.execute(
                    "UPDATE tickets SET status = 'closed', resolution_note = ?1, version = version + 1, updated_at = ?2 WHERE id = ?3",
                    params![proposal.claimed_summary, now, proposal.target_id],
                )?;
            }
            _ => {}
        }
        Ok(())
    }

    pub fn update_ticket_status(
        &self,
        ticket_id: &str,
        status: &str,
        note: &str,
    ) -> Result<(), AppError> {
        let now = Utc::now().to_rfc3339();
        self.conn.execute(
            "UPDATE tickets SET status = ?1, resolution_note = ?2, version = version + 1, updated_at = ?3 WHERE id = ?4",
            params![status, note, now, ticket_id],
        )?;
        Ok(())
    }

    pub fn enqueue_hitl(
        &self,
        trace_id: &str,
        ticket_id: Option<&str>,
        reason_code: &str,
        severity: &str,
        proposed: &Value,
        pre_state: &Value,
        actual_state: Option<&Value>,
        policy_rule_id: Option<&str>,
    ) -> Result<HitlItem, AppError> {
        let id = format!("hitl_{}", &Uuid::new_v4().to_string()[..8]);
        let now = Utc::now().to_rfc3339();
        let proposed_json = serde_json::to_string(proposed)?;
        let pre_state_json = serde_json::to_string(pre_state)?;
        let actual_state_json = actual_state.map(serde_json::to_string).transpose()?;
        self.conn.execute(
            "INSERT INTO hitl_queue (id, trace_id, ticket_id, reason_code, severity, proposed_json, pre_state_json, actual_state_json, policy_rule_id, status, reviewer_note, created_at, resolved_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'pending', NULL, ?10, NULL)",
            params![
                id,
                trace_id,
                ticket_id,
                reason_code,
                severity,
                proposed_json,
                pre_state_json,
                actual_state_json,
                policy_rule_id,
                now
            ],
        )?;
        if let Some(tid) = ticket_id {
            let _ = self.update_ticket_status(tid, "pending_human", reason_code);
        }
        Ok(HitlItem {
            id,
            trace_id: trace_id.to_string(),
            ticket_id: ticket_id.map(str::to_string),
            reason_code: reason_code.to_string(),
            severity: severity.to_string(),
            proposed_json,
            pre_state_json,
            actual_state_json,
            policy_rule_id: policy_rule_id.map(str::to_string),
            status: "pending".to_string(),
            reviewer_note: None,
            created_at: now,
            resolved_at: None,
        })
    }

    pub fn list_hitl(&self, status_filter: Option<&str>) -> Result<Vec<HitlItem>, AppError> {
        let sql = if status_filter.is_some() {
            "SELECT id, trace_id, ticket_id, reason_code, severity, proposed_json, pre_state_json, actual_state_json, policy_rule_id, status, reviewer_note, created_at, resolved_at
             FROM hitl_queue WHERE status = ?1 ORDER BY created_at DESC"
        } else {
            "SELECT id, trace_id, ticket_id, reason_code, severity, proposed_json, pre_state_json, actual_state_json, policy_rule_id, status, reviewer_note, created_at, resolved_at
             FROM hitl_queue ORDER BY created_at DESC"
        };
        let mut stmt = self.conn.prepare(sql)?;
        let mapper = |r: &rusqlite::Row<'_>| {
            Ok(HitlItem {
                id: r.get(0)?,
                trace_id: r.get(1)?,
                ticket_id: r.get(2)?,
                reason_code: r.get(3)?,
                severity: r.get(4)?,
                proposed_json: r.get(5)?,
                pre_state_json: r.get(6)?,
                actual_state_json: r.get(7)?,
                policy_rule_id: r.get(8)?,
                status: r.get(9)?,
                reviewer_note: r.get(10)?,
                created_at: r.get(11)?,
                resolved_at: r.get(12)?,
            })
        };
        let items = match status_filter {
            Some(st) => stmt
                .query_map(params![st], mapper)?
                .collect::<Result<Vec<_>, _>>()?,
            None => stmt.query_map([], mapper)?.collect::<Result<Vec<_>, _>>()?,
        };
        Ok(items)
    }

    pub fn resolve_hitl(
        &self,
        id: &str,
        decision: &str,
        reviewer_note: Option<&str>,
    ) -> Result<HitlItem, AppError> {
        let items = self.list_hitl(None)?;
        let mut item = items
            .into_iter()
            .find(|i| i.id == id)
            .ok_or_else(|| AppError::new("NOT_FOUND", format!("HITL item {} not found", id)))?;

        let new_status = match decision {
            "approve" => {
                let proposal: ActionProposal = serde_json::from_str(&item.proposed_json)?;
                let pre = self.read_entity_state(&proposal.action_type, &proposal.target_id)?;
                self.apply_mutation(&proposal, &pre)?;
                if let Some(tid) = &proposal.ticket_id {
                    let _ =
                        self.update_ticket_status(tid, "resolved", "Approved by human reviewer");
                }
                "approved"
            }
            "reject" => {
                if let Some(tid) = &item.ticket_id {
                    let _ = self.update_ticket_status(tid, "open", "Rejected by human reviewer");
                }
                "rejected"
            }
            "retry" => "retried",
            _ => {
                return Err(AppError::new(
                    "INVALID_INPUT",
                    "decision must be approve, reject, or retry",
                ))
            }
        };

        let now = Utc::now().to_rfc3339();
        self.conn.execute(
            "UPDATE hitl_queue SET status = ?1, reviewer_note = ?2, resolved_at = ?3 WHERE id = ?4",
            params![new_status, reviewer_note, now, id],
        )?;
        item.status = new_status.to_string();
        item.reviewer_note = reviewer_note.map(str::to_string);
        item.resolved_at = Some(now);
        Ok(item)
    }

    pub fn save_closing_report(
        &self,
        trace_id: &str,
        customer_reply: &str,
        reviewer_name: &str,
        disposition: &str,
    ) -> Result<serde_json::Value, AppError> {
        let saved_at = Utc::now().to_rfc3339();
        let canonical = format!(
            "{}|{}|{}|{}|{}",
            trace_id.trim(),
            customer_reply.trim(),
            reviewer_name.trim(),
            disposition.trim(),
            saved_at
        );
        let report_sha256 = crate::agent_runtime::sha256_hex(&canonical);
        self.conn.execute(
            "INSERT INTO closing_reports (trace_id, customer_reply, reviewer_name, disposition, report_sha256, saved_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(trace_id) DO UPDATE SET
               customer_reply = excluded.customer_reply,
               reviewer_name  = excluded.reviewer_name,
               disposition    = excluded.disposition,
               report_sha256  = excluded.report_sha256,
               saved_at       = excluded.saved_at",
            params![
                trace_id.trim(),
                customer_reply.trim(),
                reviewer_name.trim(),
                disposition.trim(),
                report_sha256,
                saved_at
            ],
        )?;
        Ok(serde_json::json!({
            "trace_id": trace_id.trim(),
            "customer_reply": customer_reply.trim(),
            "reviewer_name": reviewer_name.trim(),
            "disposition": disposition.trim(),
            "report_sha256": report_sha256,
            "saved_at": saved_at
        }))
    }

    pub fn get_closing_report(
        &self,
        trace_id: &str,
    ) -> Result<Option<serde_json::Value>, AppError> {
        let mut stmt = self.conn.prepare(
            "SELECT trace_id, customer_reply, reviewer_name, disposition, report_sha256, saved_at
             FROM closing_reports WHERE trace_id = ?1",
        )?;
        let mut rows = stmt.query(params![trace_id.trim()])?;
        if let Some(row) = rows.next()? {
            Ok(Some(serde_json::json!({
                "trace_id": row.get::<_, String>(0)?,
                "customer_reply": row.get::<_, String>(1)?,
                "reviewer_name": row.get::<_, String>(2)?,
                "disposition": row.get::<_, String>(3)?,
                "report_sha256": row.get::<_, String>(4)?,
                "saved_at": row.get::<_, String>(5)?
            })))
        } else {
            Ok(None)
        }
    }
}
