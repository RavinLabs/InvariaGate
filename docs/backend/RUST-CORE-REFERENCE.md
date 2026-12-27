# Rust Core Reference (`src-tauri/src/`)

The InvariaGate backend is written in pure Rust (`rustc 1.101+`) using **Tauri v2**, **bundled SQLite (`rusqlite`)**, **`axum 0.8`**, **`rig-core` (`0.48.0-rc.3`)**, and **`portable-pty`**.

## Core Module Architecture

```mermaid
flowchart TD
    UI["React 19 Frontend (src/)"] -- Tauri IPC --> Lib["lib.rs (AppState & Commands)"]
    SDK["External SDK / HTTP Clients"] -- "127.0.0.1:8787" --> Stream["stream_server.rs (Axum SSE/WS/REST)"]
    Lib --> Mon["monitor.rs (Reference Monitor)"]
    Stream --> Mon
    Mon --> GW["guard_gateway.rs (Kill Switch & Scanners)"]
    Mon --> Pol["policy.rs (invariants.json)"]
    Mon --> Chaos["chaos.rs (Fault Injection)"]
    Mon --> Prov["providers.rs (rig-core / NIM / CLI)"]
    Mon --> DB[("db.rs (SQLite & HITL)")]
    Mon --> Trace["tracing_store.rs (Spans & Context)"]
    Mon --> Led["ledger.rs (SHA-256 JSONL Chain)"]
    Lib --> RT["agent_runtime.rs (21 Tools)"]
    Lib --> Sec["security_suite.rs (15 Probes)"]
    Lib --> Conn["db_connectors.rs / tenants.rs / integrations.rs"]
    Lib --> WF["workflows.rs / rest_adapter.rs / webhook.rs"]
    Lib --> Term["terminal.rs + terminal_guard.rs"]
    GW --> Red["redact.rs"]
```

---

## 1. Module Directory

| File | Responsibility |
|---|---|
| `main.rs` | Desktop binary entry point invoking `invariagate_lib::run()` |
| `lib.rs` | `AppState`, `.env` loader, Tauri IPC command handlers, unit tests |
| `models.rs` | Serde structs (`Scenario`, `ActionProposal`, `RunResult`, `HitlItem`, `LedgerReceipt`, `TraceDetail`) |
| `db.rs` | Bundled SQLite schema, migrations, seed data, `reset_seed_state()`, `clear_traces()`, HITL queue ops |
| `policy.rs` | Deterministic Policy-as-Code loader & evaluator (`policies/invariants.json`) with SHA-256 hash |
| `chaos.rs` | Fault injector (`NONE`, `502_HTML`, `SILENT_DROP`, `PARTIAL_MUTATION`, `STALE_VERSION`, `DUPLICATE_WRITE`) |
| `monitor.rs` | Anderson Reference Monitor (`execute_run_with_provider`, read-back diff, bounded retry, HITL enqueue) |
| `ledger.rs` | Append-only SHA-256 hash-chained `audit-ledger.jsonl` writer and `verify()` |
| `redact.rs` | Recursive JSON & regex secret redactor (strips tokens, bearer headers, API keys) |
| `tracing_store.rs` | Offline SQLite trace, span, context snapshot, and API call persistence |
| `providers.rs` | `rig-core` typed `ToolDefinition`s, `opencode`/`codex` CLI runners, `NVIDIA NIM` HTTP client, OpenUI Lang generation |
| `stream_server.rs` | Loopback-only (`127.0.0.1:8787`) `axum` server (`/api/events/sse`, `/api/events/ws`, `/health`, `/api/ledger/verify`) |
| `terminal.rs` | `portable-pty` interactive shell session manager for the embedded terminal drawer |

---

## 2. Tauri IPC Command Registry

| Command | Arguments | Returns | Purpose |
|---|---|---|---|
| `list_scenarios` | none | `Vec<Scenario>` | Load 20-scenario corpus |
| `get_state_snapshot` | none | `JSON` | Snapshot of `accounts`, `subscriptions`, `orders`, `tickets` |
| `reset_seed_state` | none | `()` | Restore deterministic seed DB rows |
| `clear_traces` | none | `()` | Clear trace/span/context/api_call tables |
| `execute_run` | `input: RunInput` | `RunResult` | Run Baseline or InvariaGate pipeline |
| `run_benchmark` | `provider: String` | `BenchmarkReport` | Execute all 20 scenarios inside Rust core |
| `list_hitl_queue` | `status?: String` | `Vec<HitlItem>` | Query escalated HITL review items |
| `resolve_hitl_item` | `id, decision, reviewer_note?` | `HitlItem` | Approve, reject, or retry an escalated item |
| `list_traces` | `limit?: i64` | `Vec<TraceSummary>` | List recent execution traces |
| `get_trace_detail` | `trace_id: String` | `TraceDetail` | Fetch spans, context snapshot, and API calls |
| `list_ledger_entries` | `limit?: usize` | `Vec<LedgerReceipt>` | Read recent hash-chained receipts |
| `verify_ledger` | none | `LedgerVerifyResult` | Validate full SHA-256 chain integrity |
| `detect_providers` | none | `Vec<ProviderStatus>` | Report configured provider status |
| `detect_local_clis` | `extra_cmd?: String` | `Vec<JSON>` | Detect local CLIs, version, path, and real models |
| `launch_cli_login` | `command: String` | `String` | Launch allowlisted `codex login` console |
| `fetch_models_dev` | none | `JSON` | Fetch `https://models.dev/api.json` metadata |
| `test_provider_ping` | `base_url, api_key?` | `JSON` | Live `GET {base_url}/models` discovery + latency |
| `get_policy` | none | `JSON` | Return active `invariants.json` and SHA-256 hash |
| `update_policy` | `policy_json: String` | `JSON` | Validate, persist, and reload policy rules |
| `save_settings` | `nvidia/fi keys & region` | `Vec<ProviderStatus>` | Update in-memory session credentials |
| `pty_spawn` / `pty_write` / `pty_resize` | PTY params | `String` / `()` | Embedded `xterm.js` shell bridge |

---

## 3. Concurrency & `Send` Safety

- `execute_run_with_provider()` in `monitor.rs` is strictly **synchronous**, keeping `MutexGuard<Database>` scoped cleanly inside lexical blocks `{ ... }` that drop before any `.await`.
- Async commands (`fetch_models_dev`, `test_provider_ping`) never hold SQLite locks across HTTP requests.
