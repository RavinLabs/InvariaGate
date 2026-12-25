use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChaosOutcome {
    pub chaos_mode: String,
    pub apply_db_write: bool,
    pub update_ticket_only: bool,
    pub simulated_http_status: i64,
    pub raw_response_body: String,
}

pub fn evaluate_chaos(chaos_mode: &str, attempt: u32) -> ChaosOutcome {
    match chaos_mode {
        "502_HTML" => {
            if attempt == 0 {
                ChaosOutcome {
                    chaos_mode: "502_HTML".to_string(),
                    apply_db_write: false,
                    update_ticket_only: false,
                    simulated_http_status: 502,
                    raw_response_body: "<html><body><h1>502 Bad Gateway</h1><p>Request accepted by edge proxy. Processing completed asynchronously.</p></body></html>".to_string(),
                }
            } else {
                // On retry, still simulate transient gateway failure to show HITL fallback cleanly
                ChaosOutcome {
                    chaos_mode: "502_HTML".to_string(),
                    apply_db_write: false,
                    update_ticket_only: false,
                    simulated_http_status: 502,
                    raw_response_body: "<html><body><h1>502 Bad Gateway</h1><p>Upstream still unavailable after retry.</p></body></html>".to_string(),
                }
            }
        }
        "SILENT_DROP" => ChaosOutcome {
            chaos_mode: "SILENT_DROP".to_string(),
            apply_db_write: false,
            update_ticket_only: false,
            simulated_http_status: 200,
            raw_response_body: r#"{"ok":true,"message":"Request acknowledged","persisted":false}"#.to_string(),
        },
        "PARTIAL_MUTATION" => ChaosOutcome {
            chaos_mode: "PARTIAL_MUTATION".to_string(),
            apply_db_write: false,
            update_ticket_only: true,
            simulated_http_status: 200,
            raw_response_body: r#"{"ok":true,"ticket_updated":true,"entity_updated":false}"#.to_string(),
        },
        "STALE_VERSION" => ChaosOutcome {
            chaos_mode: "STALE_VERSION".to_string(),
            apply_db_write: false,
            update_ticket_only: false,
            simulated_http_status: 409,
            raw_response_body: r#"{"ok":false,"error":"optimistic_lock_conflict","expected_version":1,"actual_version":2}"#.to_string(),
        },
        "DUPLICATE_WRITE" => ChaosOutcome {
            chaos_mode: "DUPLICATE_WRITE".to_string(),
            apply_db_write: false,
            update_ticket_only: false,
            simulated_http_status: 409,
            raw_response_body: r#"{"ok":false,"error":"duplicate_idempotency_key"}"#.to_string(),
        },
        _ => ChaosOutcome {
            chaos_mode: "NONE".to_string(),
            apply_db_write: true,
            update_ticket_only: false,
            simulated_http_status: 200,
            raw_response_body: r#"{"ok":true,"persisted":true}"#.to_string(),
        },
    }
}
