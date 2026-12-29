# Cron Pollers, Live Heartbeat Engine & Always-On Data Flow

InvariaGate combines three complementary mechanisms so autonomous Workers watch business and personal data continuously without polling storms or missed events:

1. **Webhooks (`PUSH` - instant):** External services fire `POST /api/v1/ingest/{channel}` (14 built-in normalizers + custom slugs) -> HMAC check -> `inbound_events.db` -> SSE `inbound_request` -> `P0`/`P1`/`P2` Worker queue.
2. **Cron / Pollers (`PULL` - scheduled):** `src-tauri/src/scheduler.rs` runs enabled jobs on a 15-second Tokio tick (e.g., polling unread personal/business email via Composio Gmail/Outlook or enqueueing recurring Worker tasks) with `(channel, thread_id)` deduplication.
3. **Heartbeat (`WATCH` - health):** Continuously checks `audit-ledger.jsonl` SHA-256 chain integrity, Global Kill Switch state, pending & overdue HITL approvals (`sla_minutes`), and enabled MCP server errors, emitting live `scheduler_heartbeat` and `scheduler_alert` SSE events.

---

## Architecture

```mermaid
flowchart LR
  WH["External Webhooks\n(PUSH · instant)"] --> ING["POST /api/v1/ingest/{channel}\n(ingest.rs)"]
  CRON["Cron Pollers\n(PULL · scheduler.rs)"] -->|Composio / recurring tasks| ING
  ING -->|dedupe + persist| IDB["inbound_events.db"]
  IDB -->|SSE inbound_request| Q["P0 / P1 / P2 Queue"]
  Q --> W["Autonomous Worker\n(MCP + Guard + Read-Back)"]
  HB["Heartbeat Watch\n(every 15s tick)"] -->|Verify| LED["audit-ledger.jsonl"]
  HB -->|SLA age| HITL["hitl_queue (SQLite)"]
  HB -->|Readiness| MCP["mcp_registry.rs"]
  HB -->|SSE scheduler_heartbeat| UI["System Health LIVE\n(SchedulerPanel.tsx)"]
  HB -->|Alert on failure| OUT["outbound_reply.rs\n(Webhook / Slack / Email)"]
```

---

## SQLite Persistence (`scheduler.db`)

- **`scheduled_jobs`:** `id`, `name`, `job_kind`, `enabled`, `interval_secs` (`15..86400`), `target_ref`, `priority` (`P0`/`P1`/`P2`), `config_json`, `last_run_at`, `next_run_at`, `last_status` (`idle`/`ok`/`warning`/`error`), `last_message`, `run_count`, `items_ingested`, `alert_on_failure`, `created_at`.
- **`scheduler_runs`:** `id`, `job_id`, `job_name`, `job_kind`, `status`, `latency_ms`, `items_ingested`, `alert_sent`, `message`, `ran_at`.

### Seeded Default Watchers
| Job ID | Name | Kind | Interval | Default |
| --- | --- | --- | --- | --- |
| `job_hb_hitl` | HITL SLA Overdue Watch | `hitl_sla_watch` | `120s` | ON |
| `job_hb_ledger` | Audit Ledger Integrity Watch | `ledger_integrity_watch` | `300s` | ON |
| `job_hb_mcp` | MCP Server Readiness Watch | `mcp_health_watch` | `180s` | ON |
| `job_poll_gmail` | Composio Gmail Unread Poller | `composio_poll` | `120s` | OFF (enables once `COMPOSIO_API_KEY` is set) |

---

## Supported Job Kinds

| `job_kind` | Behavior |
| --- | --- |
| `composio_poll` | Calls `mcp_registry::call_server_tool()` (e.g., `GMAIL_FETCH_EMAILS`), deduplicates by `(channel, thread_id)`, saves to `inbound_events.db`, and broadcasts `inbound_request` over SSE. Reports honest `warning` if `COMPOSIO_API_KEY` is missing. |
| `custom_prompt` | Enqueues a recurring task directly into `inbound_events.db` (`channel: "cron"`, `verified_user: true`) and broadcasts `inbound_request` over SSE. |
| `hitl_sla_watch` | Counts pending `hitl_queue` items older than `sla_minutes` (default `10`), emits `scheduler_alert`, and dispatches admin alert via `outbound_reply.rs`. |
| `ledger_integrity_watch` | Verifies full SHA-256 chain on `audit-ledger.jsonl`; marks overall heartbeat `critical` on any single-byte tamper. |
| `mcp_health_watch` | Summarizes enabled, verified-online, and errored MCP servers from `mcp_registry.rs`. |

---

## IPC Commands & HTTP Endpoints

- **Tauri IPC (`src-tauri/src/lib.rs`):** `scheduler_get_snapshot`, `scheduler_save_job`, `scheduler_toggle_job`, `scheduler_delete_job`, `scheduler_run_job_now`, `scheduler_heartbeat_now`.
- **HTTP Sidecar (`127.0.0.1:8787`, `src-tauri/src/stream_server.rs`):** `GET /api/v1/scheduler/heartbeat`, `GET /api/v1/scheduler/jobs`.
- **Frontend UI (`src/components/SchedulerPanel.tsx`):** Embedded in **System Health LIVE** with real-time SSE `scheduler_heartbeat` listener, **Pulse Now**, 4 KPI tiles, create-job form, ON/OFF toggle, **Run** now, and delete.

---

## Automated Tests (`scheduler::tests`)

All 4 tests run as part of `cargo test` (**65 / 65 total Rust tests passing**: `54` unit + `4` `e2e_monitor` + `7` `e2e_security_and_channels`):
1. `seeds_default_watchers_and_persists_crud`
2. `heartbeat_detects_valid_and_tampered_ledger`
3. `custom_prompt_ingests_event_and_broadcasts_sse`
4. `composio_poll_reports_honest_warning_without_key`
