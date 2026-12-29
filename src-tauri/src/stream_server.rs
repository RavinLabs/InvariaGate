use crate::ledger::AuditLedger;
use crate::policy::PolicyConfig;
use crate::rest_adapter::{execute_rest_target, RestTargetRequest};
use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path as AxumPath, State,
    },
    http::{header, HeaderValue, StatusCode},
    response::sse::{Event, KeepAlive, Sse},
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use futures_util::stream;
use serde_json::{json, Value};
use std::convert::Infallible;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;
use tokio::sync::broadcast;
use tokio_stream::{wrappers::BroadcastStream, StreamExt};

pub const STREAM_ADDR: &str = "127.0.0.1:8787";

#[derive(Clone)]
pub struct StreamState {
    pub tx: broadcast::Sender<String>,
    pub ledger_path: PathBuf,
}

pub fn create_event_bus() -> broadcast::Sender<String> {
    let (tx, _rx) = broadcast::channel(256);
    tx
}

pub fn publish_event(tx: &broadcast::Sender<String>, event_type: &str, payload: &Value) {
    let msg = json!({
        "event": event_type,
        "timestamp_utc": chrono::Utc::now().to_rfc3339(),
        "data": payload
    });
    let _ = tx.send(msg.to_string());
}

async fn health_handler(State(state): State<StreamState>) -> Json<Value> {
    let chain_valid = AuditLedger::new(state.ledger_path.clone())
        .map(|l| l.verify().valid)
        .unwrap_or(false);
    Json(json!({
        "status": "ok",
        "service": "invariagate-stream",
        "version": "0.1.0",
        "chain_valid": chain_valid,
        "sse_url": format!("http://{}/api/events/sse", STREAM_ADDR),
        "ws_url": format!("ws://{}/api/events/ws", STREAM_ADDR)
    }))
}

async fn ledger_verify_handler(State(state): State<StreamState>) -> Json<Value> {
    match AuditLedger::new(state.ledger_path.clone()) {
        Ok(ledger) => {
            Json(serde_json::to_value(ledger.verify()).unwrap_or(json!({ "valid": false })))
        }
        Err(e) => Json(json!({ "valid": false, "message": e.message })),
    }
}

async fn sse_handler(State(state): State<StreamState>) -> impl IntoResponse {
    let rx = state.tx.subscribe();
    let initial = stream::once(async {
        Ok::<Event, Infallible>(
            Event::default()
                .event("connected")
                .data(json!({ "status": "ok", "transport": "sse" }).to_string()),
        )
    });
    let updates = BroadcastStream::new(rx).filter_map(|msg| match msg {
        Ok(text) => Some(Ok(Event::default().event("monitor").data(text))),
        Err(_) => None,
    });
    let sse = Sse::new(initial.chain(updates)).keep_alive(
        KeepAlive::new()
            .interval(Duration::from_secs(15))
            .text("keep-alive"),
    );
    (
        [(
            header::ACCESS_CONTROL_ALLOW_ORIGIN,
            HeaderValue::from_static("*"),
        )],
        sse,
    )
}

async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<StreamState>,
) -> axum::response::Response {
    ws.on_upgrade(move |socket| handle_ws(socket, state.tx.subscribe()))
}

async fn handle_ws(mut socket: WebSocket, mut rx: broadcast::Receiver<String>) {
    let hello = json!({ "event": "connected", "transport": "ws", "status": "ok" }).to_string();
    if socket.send(Message::Text(hello.into())).await.is_err() {
        return;
    }

    loop {
        tokio::select! {
            msg = rx.recv() => {
                match msg {
                    Ok(text) => {
                        if socket.send(Message::Text(text.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
            incoming = socket.recv() => {
                match incoming {
                    Some(Ok(Message::Ping(p))) => {
                        let _ = socket.send(Message::Pong(p)).await;
                    }
                    Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }
}

async fn tenants_handler(State(state): State<StreamState>) -> Json<Value> {
    let db_path = state
        .ledger_path
        .parent()
        .map(|p| p.join("tenants.db"))
        .unwrap_or_else(|| PathBuf::from("tenants.db"));
    match crate::tenants::open_and_seed(&db_path).and_then(|c| crate::tenants::list_tenants(&c)) {
        Ok(list) => Json(json!({ "tenants": list })),
        Err(e) => Json(json!({ "tenants": [], "error": e })),
    }
}

async fn tools_handler() -> Json<Value> {
    Json(json!({
        "tools": crate::agent_runtime::tool_specs()
    }))
}

async fn policy_handler() -> Json<Value> {
    let cfg = PolicyConfig::default_config();
    Json(json!({
        "policy": cfg,
        "hash": cfg.sha256_hash()
    }))
}

async fn verify_action_handler(
    State(state): State<StreamState>,
    Json(input): Json<RestTargetRequest>,
) -> (StatusCode, Json<Value>) {
    match execute_rest_target(input).await {
        Ok(result) => {
            let status = if result.verdict == "VERIFIED" {
                StatusCode::OK
            } else {
                StatusCode::CONFLICT
            };
            publish_event(
                &state.tx,
                "headless_verify_action",
                &json!({
                    "verdict": result.verdict,
                    "action_status": result.action_status,
                    "readback_status": result.readback_status,
                    "mismatches": result.mismatches.len(),
                    "receipt_hash": result.receipt_hash
                }),
            );
            (
                status,
                Json(serde_json::to_value(result).unwrap_or(json!({ "verdict": "ERROR" }))),
            )
        }
        Err(err) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "code": err.code, "message": err.message })),
        ),
    }
}

async fn guard_status_handler(State(state): State<StreamState>) -> Json<Value> {
    let dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."));
    let snap = crate::guard_gateway::get_status(dir);
    Json(serde_json::to_value(snap).unwrap_or(json!({ "error": "serialize_failed" })))
}

async fn guard_kill_switch_handler(
    State(state): State<StreamState>,
    Json(body): Json<crate::guard_gateway::KillSwitchUpdateInput>,
) -> (StatusCode, Json<Value>) {
    let dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."));
    match crate::guard_gateway::save_kill_switch(dir, body) {
        Ok(next) => {
            publish_event(
                &state.tx,
                "kill_switch_updated",
                &serde_json::to_value(&next).unwrap_or_default(),
            );
            (
                StatusCode::OK,
                Json(serde_json::to_value(next).unwrap_or(json!({}))),
            )
        }
        Err(e) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": e })),
        ),
    }
}

async fn guard_evaluate_handler(
    State(state): State<StreamState>,
    Json(body): Json<crate::guard_gateway::GuardEvaluateInput>,
) -> (StatusCode, Json<Value>) {
    let dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."));
    let res = crate::guard_gateway::evaluate_guard(dir, &body);
    let status = match res.decision {
        crate::guard_gateway::GuardDecision::Allow => StatusCode::OK,
        crate::guard_gateway::GuardDecision::Escalate => StatusCode::ACCEPTED,
        crate::guard_gateway::GuardDecision::Deny => StatusCode::FORBIDDEN,
    };
    (
        status,
        Json(serde_json::to_value(res).unwrap_or(json!({ "decision": "DENY" }))),
    )
}

async fn security_regression_handler() -> Json<Value> {
    let report = crate::security_suite::run_security_regression_suite();
    Json(serde_json::to_value(report).unwrap_or(json!({ "all_passed": false })))
}

async fn compliance_report_handler(State(state): State<StreamState>) -> Json<Value> {
    let dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."));
    let report = crate::guard_gateway::build_compliance_report(dir, &state.ledger_path, "1.0.0");
    Json(serde_json::to_value(report).unwrap_or(json!({ "error": "report_failed" })))
}

async fn reply_channels_handler(State(state): State<StreamState>) -> Json<Value> {
    let dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."));
    let list = crate::outbound_reply::list_channel_statuses(dir);
    Json(serde_json::to_value(list).unwrap_or(json!([])))
}

async fn reply_dispatch_handler(
    State(state): State<StreamState>,
    Json(body): Json<crate::outbound_reply::ReplyDispatchRequest>,
) -> (StatusCode, Json<Value>) {
    let dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."));
    let res = crate::outbound_reply::compose_and_dispatch(dir, &body).await;
    let code = if res.delivery_ok {
        StatusCode::OK
    } else {
        StatusCode::BAD_GATEWAY
    };
    (code, Json(serde_json::to_value(res).unwrap_or(json!({}))))
}

async fn ingest_recent_handler(State(state): State<StreamState>) -> Json<Value> {
    let db_path = state
        .ledger_path
        .parent()
        .map(|p| p.join("inbound_events.db"))
        .unwrap_or_else(|| PathBuf::from("inbound_events.db"));
    match crate::ingest::open_db(&db_path).and_then(|c| crate::ingest::list_recent(&c, 50)) {
        Ok(list) => Json(json!({ "events": list })),
        Err(e) => Json(json!({ "events": [], "error": e })),
    }
}

async fn ingest_endpoints_handler() -> Json<Value> {
    Json(crate::ingest::channel_endpoints(&format!(
        "http://{}",
        STREAM_ADDR
    )))
}

async fn ingest_common(
    state: StreamState,
    channel_hint: Option<String>,
    body: Value,
) -> (StatusCode, Json<Value>) {
    match crate::ingest::parse_platform_payload(channel_hint.as_deref(), &body, None) {
        Ok((ev, challenge)) => {
            let db_path = state
                .ledger_path
                .parent()
                .map(|p| p.join("inbound_events.db"))
                .unwrap_or_else(|| PathBuf::from("inbound_events.db"));
            if let Ok(conn) = crate::ingest::open_db(&db_path) {
                let _ = crate::ingest::save_event(&conn, &ev);
            }
            if let Some(ch) = challenge {
                return (StatusCode::OK, Json(json!({ "challenge": ch })));
            }
            publish_event(
                &state.tx,
                "inbound_request",
                &serde_json::to_value(&ev).unwrap_or_default(),
            );
            let resp = crate::ingest::InboundAcceptResponse {
                accepted: true,
                job_id: ev.job_id,
                tenant_id: ev.tenant_id,
                channel: ev.channel,
                thread_id: ev.thread_id,
                priority: ev.priority,
                verified_user: ev.verified_user,
                signature_valid: ev.signature_valid,
                status: ev.status,
                received_at: ev.created_at,
                challenge: None,
            };
            (
                StatusCode::ACCEPTED,
                Json(serde_json::to_value(resp).unwrap_or_default()),
            )
        }
        Err(e) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "accepted": false, "error": e })),
        ),
    }
}

async fn ingest_universal_handler(
    State(state): State<StreamState>,
    Json(body): Json<Value>,
) -> (StatusCode, Json<Value>) {
    ingest_common(state, None, body).await
}

async fn ingest_channel_handler(
    State(state): State<StreamState>,
    AxumPath(channel): AxumPath<String>,
    Json(body): Json<Value>,
) -> (StatusCode, Json<Value>) {
    ingest_common(state, Some(channel), body).await
}

async fn scheduler_heartbeat_handler(State(state): State<StreamState>) -> Json<Value> {
    let data_dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."))
        .to_path_buf();
    let hb = crate::scheduler::compute_heartbeat(
        &data_dir,
        &data_dir.join("invariagate.db"),
        &state.ledger_path,
        10,
    );
    Json(serde_json::to_value(hb).unwrap_or(json!({})))
}

async fn scheduler_jobs_handler(State(state): State<StreamState>) -> Json<Value> {
    let data_dir = state
        .ledger_path
        .parent()
        .unwrap_or_else(|| std::path::Path::new("."))
        .to_path_buf();
    let jobs = crate::scheduler::list_jobs(&data_dir).unwrap_or_default();
    Json(json!({ "count": jobs.len(), "jobs": jobs }))
}

pub fn build_router(state: StreamState) -> Router {
    Router::new()
        .route("/health", get(health_handler))
        .route("/api/ledger/verify", get(ledger_verify_handler))
        .route("/api/v1/policy", get(policy_handler))
        .route("/api/v1/tools", get(tools_handler))
        .route("/api/v1/tenants", get(tenants_handler))
        .route("/api/v1/verify-action", post(verify_action_handler))
        .route("/api/v1/guard/status", get(guard_status_handler))
        .route("/api/v1/guard/kill-switch", post(guard_kill_switch_handler))
        .route("/api/v1/guard/evaluate", post(guard_evaluate_handler))
        .route(
            "/api/v1/security/regression",
            post(security_regression_handler),
        )
        .route("/api/v1/compliance/report", get(compliance_report_handler))
        .route("/api/v1/reply/channels", get(reply_channels_handler))
        .route("/api/v1/reply/dispatch", post(reply_dispatch_handler))
        .route("/api/v1/ingest", post(ingest_universal_handler))
        .route("/api/v1/ingest/recent", get(ingest_recent_handler))
        .route("/api/v1/ingest/endpoints", get(ingest_endpoints_handler))
        .route("/api/v1/ingest/{channel}", post(ingest_channel_handler))
        .route(
            "/api/v1/scheduler/heartbeat",
            get(scheduler_heartbeat_handler),
        )
        .route("/api/v1/scheduler/jobs", get(scheduler_jobs_handler))
        .route("/api/events/sse", get(sse_handler))
        .route("/api/events/ws", get(ws_handler))
        .with_state(state)
}

pub fn spawn_stream_server(tx: broadcast::Sender<String>, ledger_path: PathBuf) {
    let state = StreamState { tx, ledger_path };
    std::thread::spawn(move || {
        let rt = match tokio::runtime::Runtime::new() {
            Ok(r) => r,
            Err(_) => return,
        };
        rt.block_on(async move {
            let addr: SocketAddr = STREAM_ADDR.parse().expect("valid loopback addr");
            if let Ok(listener) = tokio::net::TcpListener::bind(addr).await {
                let _ = axum::serve(listener, build_router(state)).await;
            }
        });
    });
}
