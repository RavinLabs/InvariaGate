# src-tauri/src/ - Rust Core Source Tree

Contains the pure Rust backend modules compiled into the **Tauri v2** desktop binary (`invariagate_lib`).

```text
src-tauri/src/
├── main.rs            # Binary entry point -> invariagate_lib::run()
├── lib.rs             # Tauri IPC commands (incl. openui_case_chat, run_autonomous_worker, runtime_omega_*, traject_*, inbound sources, MCP registry, scheduler), AppState, poisoned-mutex error returns, and unit tests (71/71 + 11 E2E)
├── runtime_config.rs  # Pluggable runtime switcher (InvariaGate Native / Future AGI Omega), parallel sidecar manager, --memory-store, per-run & global memory, real tools.ts installer, byte-chunked SSE streaming, and Studio API client
├── traject_db.rs      # Pure-Rust SHA-256 hash-chained TrajectDB (trajectories.jsonl, fork_at_step, verify_trajectory_integrity, find_failure_divergence)
├── scheduler.rs       # Production Cron poller + Heartbeat Engine (scheduler.db, 5 job kinds, 15s Tokio loop, SSE heartbeat & alerts, admin alert dispatch)
├── agent_orchestrator.rs # Domain-agnostic 10-round streaming LLM worker loop, durable SQLite auto-checkpoint/interrupt/resume, parallel subagents (tokio::join!), email/workflow/MCP/TrajectDB/Learning Kit tools, and Omega output guard
├── mcp_registry.rs    # Composio v3 API pagination (1,000+ toolkits), MCP stdio JSON-RPC 2.0 (initialize, tools/list, tools/call), HTTP/SSE probes, and Worker MCP prompt context
├── copilot_agent.rs   # OpenGround A4 OpenUI Lang copilot (17 native components) with reasoning_content streaming, Omega step timeline forwarding, and UTF-8-safe markdown fallback
├── worker_control.rs  # Worker interrupt flags and SQLite checkpoints (worker_checkpoints.db)
├── ingest.rs          # Multi-platform inbound webhook normalizer (14 built-in + unlimited custom slugs) and inbound_sources registry
├── models.rs          # Serde domain structs (state, proposals, spans, ledger, benchmarks)
├── db.rs              # Bundled SQLite schema, seed data, entity read-back, HITL queue, closing_reports
├── db_connectors.rs   # Universal DB connectors (SQLite, REST/PostgREST, TCP probes for Postgres/MySQL/Mongo/Redis)
├── cloud_storage.rs   # Real AWS S3 / R2 / MinIO (pure-Rust SigV4) & Google Drive API v3 multipart uploads
├── tenants.rs         # Multi-company isolated SQLite schema (finpay, cloudgrid, cartflow) & duplicate-invoice guard
├── integrations.rs    # Live HTTPS connectors (Stripe, Zendesk, Shopify) with credential masking
├── workflows.rs       # Domain-agnostic workflow engine & custom deterministic rules (workflows.db)
├── policy.rs          # Deterministic Policy-as-Code evaluator (policies/invariants.json)
├── guard_gateway.rs   # Kill switch, rate limiter, injection/SSRF/secret scanner, evidence gate, HMAC + Ed25519 permits, compliance report
├── security_suite.rs  # Offline 15-probe red-team security regression harness against live Rust guards
├── agent_runtime.rs   # SHA-256 customer identity gate & 22 typed read/action/security/reply tool registry
├── chaos.rs           # Fault injector (502_HTML, SILENT_DROP, PARTIAL_MUTATION, STALE_VERSION, DUPLICATE_WRITE)
├── monitor.rs         # Anderson Reference Monitor (guard_gateway -> policy -> retry -> exec -> read-back -> receipt)
├── ledger.rs          # Append-only SHA-256 hash-chained audit-ledger.jsonl writer & verifier
├── webhook.rs         # Pure RFC 2104 HMAC-SHA256 outbound signed webhook notifier
├── outbound_reply.rs  # Omnichannel grounded reply composer & dispatcher (Zendesk, Intercom, Slack, Email API, Webhook, in_app)
├── redact.rs          # Secret & bearer-token redaction filter
├── rest_adapter.rs    # Live staging HTTP/REST action + independent GET read-back adapter
├── stream_server.rs   # Headless Axum HTTP sidecar, SSE/WebSocket event bus, /api/v1/ingest/*, and /api/v1/* endpoints (127.0.0.1:8787)
├── tracing_store.rs   # Offline SQLite store for traces, spans, context_snapshots, api_calls
├── providers.rs       # rig-core 0.48 ToolDefinitions, JSON/tool_calls parser, NVIDIA NIM & CLI discovery
├── terminal.rs        # portable-pty cross-platform interactive shell session manager
└── terminal_guard.rs  # Deterministic shell command risk classifier (SAFE_READ / WRITE_NEEDS_APPROVAL / BLOCKED_DANGEROUS)
```

## Run All Rust Unit & E2E Tests

```powershell
cargo test --manifest-path src-tauri/Cargo.toml
```

See [docs/backend/RUST-CORE-REFERENCE.md](../../docs/backend/RUST-CORE-REFERENCE.md), [docs/backend/TOOLS-CATALOG.md](../../docs/backend/TOOLS-CATALOG.md), [docs/backend/MCP-MARKETPLACE-AND-COMPOSIO.md](../../docs/backend/MCP-MARKETPLACE-AND-COMPOSIO.md), [docs/backend/CRON-SCHEDULER-AND-HEARTBEAT.md](../../docs/backend/CRON-SCHEDULER-AND-HEARTBEAT.md), and [docs/backend/SECURITY-GATEWAY-AND-REGRESSION.md](../../docs/backend/SECURITY-GATEWAY-AND-REGRESSION.md).
