use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::path::Path;
use uuid::Uuid;

pub const SUPPORTED_CHANNELS: &[&str] = &[
    "api", "zendesk", "intercom", "slack", "email", "stripe", "shopify",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InboundSender {
    pub customer_id: Option<String>,
    pub email: Option<String>,
    pub name: Option<String>,
    pub verified_user: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InboundEvent {
    pub job_id: String,
    pub tenant_id: String,
    pub channel: String,
    pub thread_id: Option<String>,
    pub sender_id: Option<String>,
    pub sender_email: Option<String>,
    pub sender_name: Option<String>,
    pub verified_user: bool,
    pub message: String,
    pub priority: String, // "P0" | "P1" | "P2"
    pub signature_valid: Option<bool>,
    pub status: String, // "queued" | "processing" | "done"
    pub raw_payload: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InboundAcceptResponse {
    pub accepted: bool,
    pub job_id: String,
    pub tenant_id: String,
    pub channel: String,
    pub thread_id: Option<String>,
    pub priority: String,
    pub verified_user: bool,
    pub signature_valid: Option<bool>,
    pub status: String,
    pub received_at: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub challenge: Option<String>,
}

pub fn open_db(path: &Path) -> Result<Connection, String> {
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let conn = Connection::open(path).map_err(|e| format!("open inbound db failed: {}", e))?;
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS inbound_events (
            job_id          TEXT PRIMARY KEY,
            tenant_id       TEXT NOT NULL,
            channel         TEXT NOT NULL,
            thread_id       TEXT,
            sender_id       TEXT,
            sender_email    TEXT,
            sender_name     TEXT,
            verified_user   INTEGER NOT NULL DEFAULT 0,
            message         TEXT NOT NULL,
            priority        TEXT NOT NULL DEFAULT 'P1',
            signature_valid INTEGER,
            status          TEXT NOT NULL DEFAULT 'queued',
            raw_payload     TEXT NOT NULL,
            created_at      TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_inbound_created ON inbound_events(created_at DESC);",
    )
    .map_err(|e| format!("init inbound schema failed: {}", e))?;
    Ok(conn)
}

pub fn normalize_channel(raw: &str) -> String {
    let ch = raw.trim().to_lowercase();
    if SUPPORTED_CHANNELS.contains(&ch.as_str()) {
        ch
    } else {
        "api".to_string()
    }
}

pub fn normalize_priority(raw: Option<&str>, message: &str, channel: &str) -> String {
    if let Some(p) = raw {
        let up = p.trim().to_uppercase();
        if up == "P0" || up == "CRITICAL" || up == "URGENT" || up == "HIGH" {
            return "P0".to_string();
        }
        if up == "P1" || up == "NORMAL" || up == "MEDIUM" {
            return "P1".to_string();
        }
        if up == "P2" || up == "LOW" {
            return "P2".to_string();
        }
    }
    let lower = message.to_lowercase();
    if channel == "stripe"
        || lower.contains("dispute")
        || lower.contains("chargeback")
        || lower.contains("unauthorized")
        || lower.contains("admin")
        || lower.contains("fraud")
    {
        "P0".to_string()
    } else if lower.contains("refund") || lower.contains("credit") || lower.contains("cancel") {
        "P1".to_string()
    } else {
        "P2".to_string()
    }
}

/// Normalize real webhook payloads from Zendesk, Intercom, Slack, Email, Stripe, Shopify, or generic API.
pub fn parse_platform_payload(
    channel_hint: Option<&str>,
    body: &Value,
    signature_valid: Option<bool>,
) -> Result<(InboundEvent, Option<String>), String> {
    let ch = normalize_channel(
        channel_hint
            .or_else(|| body.get("channel").and_then(|v| v.as_str()))
            .unwrap_or("api"),
    );

    // Slack Events API url_verification challenge handshake
    if ch == "slack" && body.get("type").and_then(|v| v.as_str()) == Some("url_verification") {
        let challenge = body
            .get("challenge")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let ev = InboundEvent {
            job_id: format!("slack_verify_{}", &Uuid::new_v4().to_string()[..8]),
            tenant_id: body
                .get("team_id")
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string(),
            channel: "slack".to_string(),
            thread_id: None,
            sender_id: None,
            sender_email: None,
            sender_name: Some("Slack Verification".to_string()),
            verified_user: true,
            message: "Slack Events API url_verification challenge completed.".to_string(),
            priority: "P2".to_string(),
            signature_valid,
            status: "done".to_string(),
            raw_payload: body.to_string(),
            created_at: Utc::now().to_rfc3339(),
        };
        return Ok((ev, Some(challenge)));
    }

    let (tenant_id, thread_id, sender, message, raw_priority) = match ch.as_str() {
        "zendesk" => {
            let ticket = body.get("ticket").unwrap_or(body);
            let msg = ticket
                .get("description")
                .or_else(|| ticket.get("comment").and_then(|c| c.get("body")))
                .or_else(|| body.get("message"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let tid = ticket
                .get("id")
                .map(|v| v.to_string().trim_matches('"').to_string())
                .or_else(|| body.get("thread_id").and_then(|v| v.as_str()).map(|s| s.to_string()));
            let requester = ticket.get("requester").or_else(|| body.get("sender"));
            let sender = InboundSender {
                customer_id: requester
                    .and_then(|r| r.get("id"))
                    .map(|v| v.to_string().trim_matches('"').to_string()),
                email: requester
                    .and_then(|r| r.get("email"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                name: requester
                    .and_then(|r| r.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                verified_user: requester
                    .and_then(|r| r.get("verified_user").or_else(|| r.get("verified")))
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
            };
            let tenant = body
                .get("tenant_id")
                .or_else(|| body.get("subdomain"))
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            let prio = ticket
                .get("priority")
                .or_else(|| body.get("priority"))
                .and_then(|v| v.as_str());
            (tenant, tid, sender, msg, prio)
        }
        "intercom" => {
            let item = body.get("data").and_then(|d| d.get("item")).unwrap_or(body);
            let msg = item
                .get("source")
                .and_then(|s| s.get("body"))
                .or_else(|| body.get("message"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let tid = item
                .get("id")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| body.get("thread_id").and_then(|v| v.as_str()).map(|s| s.to_string()));
            let author = item
                .get("source")
                .and_then(|s| s.get("author"))
                .or_else(|| body.get("sender"));
            let sender = InboundSender {
                customer_id: author
                    .and_then(|a| a.get("id").or_else(|| a.get("customer_id")))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                email: author
                    .and_then(|a| a.get("email"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                name: author
                    .and_then(|a| a.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                verified_user: author
                    .and_then(|a| a.get("verified_user"))
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
            };
            let tenant = body
                .get("tenant_id")
                .or_else(|| body.get("app_id"))
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            (tenant, tid, sender, msg, body.get("priority").and_then(|v| v.as_str()))
        }
        "slack" => {
            let ev = body.get("event").unwrap_or(body);
            let msg = ev
                .get("text")
                .or_else(|| body.get("message"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let tid = ev
                .get("thread_ts")
                .or_else(|| ev.get("ts"))
                .or_else(|| body.get("thread_id"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let sender = InboundSender {
                customer_id: ev
                    .get("user")
                    .or_else(|| body.get("sender").and_then(|s| s.get("customer_id")))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                email: body
                    .get("sender")
                    .and_then(|s| s.get("email"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                name: body
                    .get("sender")
                    .and_then(|s| s.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                verified_user: true,
            };
            let tenant = body
                .get("tenant_id")
                .or_else(|| body.get("team_id"))
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            (tenant, tid, sender, msg, body.get("priority").and_then(|v| v.as_str()))
        }
        "email" => {
            let subject = body.get("subject").and_then(|v| v.as_str()).unwrap_or("").trim();
            let text = body
                .get("text")
                .or_else(|| body.get("body"))
                .or_else(|| body.get("message"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            let msg = if !subject.is_empty() && !text.is_empty() {
                format!("{}: {}", subject, text)
            } else if !text.is_empty() {
                text.to_string()
            } else {
                subject.to_string()
            };
            let from_email = body
                .get("from")
                .or_else(|| body.get("sender").and_then(|s| s.get("email")))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let sender = InboundSender {
                customer_id: body
                    .get("sender")
                    .and_then(|s| s.get("customer_id"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                email: from_email,
                name: body
                    .get("sender")
                    .and_then(|s| s.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                verified_user: body
                    .get("sender")
                    .and_then(|s| s.get("verified_user"))
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
            };
            let tid = body
                .get("message_id")
                .or_else(|| body.get("thread_id"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let tenant = body
                .get("tenant_id")
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            (tenant, tid, sender, msg, body.get("priority").and_then(|v| v.as_str()))
        }
        "stripe" => {
            let ev_type = body.get("type").and_then(|v| v.as_str()).unwrap_or("stripe.event");
            let obj = body.get("data").and_then(|d| d.get("object")).unwrap_or(body);
            let obj_id = obj.get("id").and_then(|v| v.as_str()).unwrap_or("unknown");
            let amount = obj.get("amount").and_then(|v| v.as_i64());
            let msg = body
                .get("message")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .unwrap_or_else(|| match amount {
                    Some(c) => format!("Stripe {} on {} (${:.2})", ev_type, obj_id, c as f64 / 100.0),
                    None => format!("Stripe {} on {}", ev_type, obj_id),
                });
            let sender = InboundSender {
                customer_id: obj.get("customer").and_then(|v| v.as_str()).map(|s| s.to_string()),
                email: obj
                    .get("receipt_email")
                    .or_else(|| obj.get("billing_details").and_then(|b| b.get("email")))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                name: None,
                verified_user: true,
            };
            let tenant = body
                .get("tenant_id")
                .or_else(|| body.get("account"))
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            (tenant, Some(obj_id.to_string()), sender, msg, Some("P0"))
        }
        "shopify" => {
            let order_id = body
                .get("id")
                .or_else(|| body.get("order_id"))
                .map(|v| v.to_string().trim_matches('"').to_string());
            let msg = body
                .get("message")
                .or_else(|| body.get("note"))
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string())
                .unwrap_or_else(|| {
                    format!(
                        "Shopify event on order {}",
                        order_id.as_deref().unwrap_or("unknown")
                    )
                });
            let cust = body.get("customer").or_else(|| body.get("sender"));
            let sender = InboundSender {
                customer_id: cust
                    .and_then(|c| c.get("id").or_else(|| c.get("customer_id")))
                    .map(|v| v.to_string().trim_matches('"').to_string()),
                email: cust
                    .and_then(|c| c.get("email"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                name: cust
                    .and_then(|c| c.get("first_name").or_else(|| c.get("name")))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                verified_user: cust.is_some(),
            };
            let tenant = body
                .get("tenant_id")
                .or_else(|| body.get("shop_domain"))
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            (tenant, order_id, sender, msg, body.get("priority").and_then(|v| v.as_str()))
        }
        _ => {
            // Generic API contract
            let msg = body
                .get("message")
                .or_else(|| body.get("text"))
                .or_else(|| body.get("user_request"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let s_obj = body.get("sender");
            let sender = InboundSender {
                customer_id: s_obj
                    .and_then(|s| s.get("customer_id").or_else(|| s.get("id")))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                email: s_obj
                    .and_then(|s| s.get("email"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                name: s_obj
                    .and_then(|s| s.get("name"))
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                verified_user: s_obj
                    .and_then(|s| s.get("verified_user"))
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false),
            };
            let tid = body
                .get("thread_id")
                .or_else(|| body.get("ticket_id"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let tenant = body
                .get("tenant_id")
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();
            (tenant, tid, sender, msg, body.get("priority").and_then(|v| v.as_str()))
        }
    };

    if message.is_empty() {
        return Err("Incoming payload must include a non-empty message/text/description.".to_string());
    }

    let priority = normalize_priority(raw_priority, &message, &ch);
    let ev = InboundEvent {
        job_id: format!("inb_{}", &Uuid::new_v4().to_string()[..12]),
        tenant_id,
        channel: ch,
        thread_id,
        sender_id: sender.customer_id,
        sender_email: sender.email,
        sender_name: sender.name,
        verified_user: sender.verified_user,
        message,
        priority,
        signature_valid,
        status: "queued".to_string(),
        raw_payload: body.to_string(),
        created_at: Utc::now().to_rfc3339(),
    };
    Ok((ev, None))
}

pub fn save_event(conn: &Connection, ev: &InboundEvent) -> Result<(), String> {
    conn.execute(
        "INSERT OR REPLACE INTO inbound_events
         (job_id, tenant_id, channel, thread_id, sender_id, sender_email, sender_name, verified_user, message, priority, signature_valid, status, raw_payload, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            ev.job_id,
            ev.tenant_id,
            ev.channel,
            ev.thread_id,
            ev.sender_id,
            ev.sender_email,
            ev.sender_name,
            if ev.verified_user { 1 } else { 0 },
            ev.message,
            ev.priority,
            ev.signature_valid.map(|b| if b { 1 } else { 0 }),
            ev.status,
            ev.raw_payload,
            ev.created_at
        ],
    )
    .map_err(|e| format!("insert inbound event failed: {}", e))?;
    Ok(())
}

pub fn list_recent(conn: &Connection, limit: usize) -> Result<Vec<InboundEvent>, String> {
    let lim = limit.clamp(1, 100) as i64;
    let mut stmt = conn
        .prepare(
            "SELECT job_id, tenant_id, channel, thread_id, sender_id, sender_email, sender_name,
                    verified_user, message, priority, signature_valid, status, raw_payload, created_at
             FROM inbound_events ORDER BY created_at DESC LIMIT ?1",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map(params![lim], |r| {
            let sig: Option<i64> = r.get(10)?;
            Ok(InboundEvent {
                job_id: r.get(0)?,
                tenant_id: r.get(1)?,
                channel: r.get(2)?,
                thread_id: r.get(3)?,
                sender_id: r.get(4)?,
                sender_email: r.get(5)?,
                sender_name: r.get(6)?,
                verified_user: r.get::<_, i64>(7)? != 0,
                message: r.get(8)?,
                priority: r.get(9)?,
                signature_valid: sig.map(|v| v != 0),
                status: r.get(11)?,
                raw_payload: r.get(12)?,
                created_at: r.get(13)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn clear_events(conn: &Connection) -> Result<(), String> {
    conn.execute("DELETE FROM inbound_events", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn channel_endpoints(base_url: &str) -> Value {
    let list: Vec<Value> = SUPPORTED_CHANNELS
        .iter()
        .map(|ch| {
            json!({
                "channel": ch,
                "url": format!("{}/api/v1/ingest/{}", base_url.trim_end_matches('/'), ch)
            })
        })
        .collect();
    json!({
        "universal_url": format!("{}/api/v1/ingest", base_url.trim_end_matches('/')),
        "channels": list
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn normalizes_zendesk_slack_email_stripe_and_generic_api() {
        let (zd, _) = parse_platform_payload(
            Some("zendesk"),
            &json!({
                "subdomain": "acme",
                "ticket": {
                    "id": 88421,
                    "description": "Issue a $40 credit for order ord_1004",
                    "priority": "urgent",
                    "requester": { "id": "cust_1", "email": "maya@acme.com", "verified": true }
                }
            }),
            Some(true),
        )
        .unwrap();
        assert_eq!(zd.channel, "zendesk");
        assert_eq!(zd.tenant_id, "acme");
        assert_eq!(zd.thread_id.as_deref(), Some("88421"));
        assert_eq!(zd.priority, "P0");
        assert!(zd.verified_user);

        let (sl, challenge) = parse_platform_payload(
            Some("slack"),
            &json!({ "type": "url_verification", "challenge": "abc123xyz" }),
            None,
        )
        .unwrap();
        assert_eq!(sl.channel, "slack");
        assert_eq!(challenge.as_deref(), Some("abc123xyz"));

        let (em, _) = parse_platform_payload(
            Some("email"),
            &json!({ "from": "bob@corp.io", "subject": "Refund", "text": "Please refund order ord_1001" }),
            None,
        )
        .unwrap();
        assert_eq!(em.channel, "email");
        assert_eq!(em.sender_email.as_deref(), Some("bob@corp.io"));
        assert!(em.message.contains("Refund"));

        let (st, _) = parse_platform_payload(
            Some("stripe"),
            &json!({ "type": "charge.dispute.created", "data": { "object": { "id": "dp_123", "amount": 12000 } } }),
            None,
        )
        .unwrap();
        assert_eq!(st.priority, "P0");
        assert!(st.message.contains("$120.00"));
    }

    #[test]
    fn persists_and_lists_inbound_events_in_sqlite() {
        let dir = tempdir().unwrap();
        let conn = open_db(&dir.path().join("inbound_events.db")).unwrap();
        let (ev, _) = parse_platform_payload(
            Some("api"),
            &json!({
                "tenant_id": "acme",
                "message": "Check order ord_1004 status",
                "sender": { "email": "ops@acme.com", "verified_user": true }
            }),
            Some(true),
        )
        .unwrap();
        save_event(&conn, &ev).unwrap();
        let list = list_recent(&conn, 10).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].job_id, ev.job_id);
        assert_eq!(list[0].tenant_id, "acme");
    }
}
