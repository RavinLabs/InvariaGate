# InvariaGate - Tauri IPC & Local API Contract

**Purpose:** Single source of truth between the React/TypeScript frontend (`src/`), the Rust core (`src-tauri/`), and the Node 24 Future AGI bridge (`agent-bridge/`).

---

## 1. Tauri IPC Commands (`invoke`)

All commands return `Result<T, AppError>` where:

```json
{
  "code": "POLICY_VIOLATION | PROVIDER_UNAVAILABLE | NOT_FOUND | DB_ERROR | INVALID_INPUT | LEDGER_CORRUPT",
  "message": "Human-readable diagnostic message",
  "details": {}
}
```

### 1.1 Operations & Execution

| Command | Input | Output | Description |
|---|---|---|---|
| `list_scenarios` | `{}` | `Scenario[]` | Returns the 20 evaluation scenarios from `scenarios/scenarios.json`. |
| `get_state_snapshot` | `{}` | `StateSnapshot` | Returns current rows from `accounts`, `subscriptions`, `orders`, and `tickets`. |
| `reset_seed_state` | `{}` | `{ ok: true }` | Restores demo SQLite tables to clean initial seed data (preserves audit ledger unless `clear_ledger: true`). |
| `execute_run` | `ExecuteRunInput` | `RunResult` | Executes one request through the selected mode (`baseline` or `invariagate`) and returns full diff, verdict, spans, and receipt. |
| `run_benchmark` | `{ provider, modes }` | `BenchmarkReport` | Runs all 20 scenarios in `baseline` and `invariagate` modes and writes `benchmark-report.json` + `.md`. |

```json
// ExecuteRunInput
{
  "scenario_id": "sc_07_credit_502",
  "user_request": "Issue a $40 credit for order ord_1004 and close ticket tkt_2004",
  "mode": "invariagate",
  "provider": "offline-demo",
  "chaos_mode": "502_HTML"
}
```

### 1.2 HITL Escalation Queue

| Command | Input | Output | Description |
|---|---|---|---|
| `list_hitl_queue` | `{ status?: string }` | `HitlItem[]` | Lists escalated items (default `pending`). |
| `resolve_hitl_item` | `{ id, decision, reviewer_note }` | `HitlItem` | `decision`: `approve` \| `reject` \| `retry`. Executes approved writes inside SQLite and appends a new SHA-256 ledger receipt. |

### 1.3 Tracing, Context & Audit Ledger

| Command | Input | Output | Description |
|---|---|---|---|
| `list_traces` | `{ limit?: number }` | `TraceSummary[]` | Returns latest traces ordered by `created_at DESC`. |
| `get_trace_detail` | `{ trace_id: string }` | `TraceDetail` | Returns trace, ordered `spans`, `context_snapshot`, and redacted `api_calls`. |
| `list_ledger_entries` | `{ limit?: number }` | `LedgerReceipt[]` | Reads recent lines from `audit-ledger.jsonl`. |
| `verify_ledger` | `{}` | `LedgerVerifyResult` | Recomputes SHA-256 chain from line 1 to EOF. Returns `{ valid, total_records, first_invalid_seq }`. |
| `export_trace_future_agi` | `{ trace_id: string }` | `ExportResult` | Invokes Node 24 `agent-bridge` to export trace via `@traceai/fi-core` when keys are configured. |

### 1.4 Providers, Policy & Embedded Terminal

| Command | Input | Output | Description |
|---|---|---|---|
| `detect_providers` | `{}` | `ProviderStatus[]` | Checks availability of `opencode`, `codex`, `nvidia-nim`, and `offline-demo`. |
| `save_settings` | `SettingsInput` | `{ ok: true }` | Saves model slug and stores API keys in OS keyring (never plaintext SQLite). |
| `get_policy` | `{}` | `PolicyConfig` | Returns active `policies/invariants.json` and its SHA-256 hash. |
| `update_policy` | `{ policy_json: string }` | `PolicyConfig` | Validates JSON schema before writing atomically to disk. |
| `pty_spawn` | `{ cols, rows }` | `{ session_id }` | Starts local PowerShell / shell session inside `portable-pty`. |
| `pty_write` | `{ session_id, data }` | `{ ok: true }` | Writes keystrokes or quick-command text into PTY stdin. |
| `pty_resize` | `{ session_id, cols, rows }` | `{ ok: true }` | Resizes PTY buffer to match `xterm.js` viewport. |

---

## 2. Tauri Push Events (Rust -> React)

| Event Name | Payload | Trigger |
|---|---|---|
| `monitor://span` | `SpanEvent` | Emitted as each execution stage (`context_build`, `llm_propose`, `policy_guard`, `api_execute`, `db_readback`) completes. |
| `agent://stdout` | `{ trace_id, chunk }` | Live stream from `opencode` / `codex` CLI subprocess into Agent Console tab. |
| `pty://output` | `{ session_id, data }` | Real-time terminal output stream to `@xterm/xterm`. |
| `benchmark://progress` | `{ current, total, scenario_id, mode }` | Updates progress bar during 20-scenario benchmark run. |
| `hitl://updated` | `{ pending_count }` | Fired whenever an item enters or leaves the HITL queue. |

---

## 3. Local HTTP Endpoints (`axum` on `127.0.0.1:8787`, Optional)

Used exclusively by `agent-bridge/` or CLI smoke tests (bound strictly to loopback, never `0.0.0.0`):

- `GET /health` -> `{ status: "ok", version: "0.1.0", chain_valid: true }`
- `POST /api/run` -> Same schema as `execute_run`
- `GET /api/traces/:trace_id` -> Same schema as `get_trace_detail`
- `GET /api/ledger/verify` -> Same schema as `verify_ledger`
