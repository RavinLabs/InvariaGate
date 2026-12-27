# Agent Runtime and Typed SQL Tools (`src-tauri/src/agent_runtime.rs`)

The Rust agent runtime enforces **verified customer identity** and **allowlisted, schema-validated tool execution** before any data is returned to or mutated by an LLM.

## Identity Verification & Grounded Read Sequence

```mermaid
sequenceDiagram
    participant Agent as Untrusted LLM Agent
    participant RT as agent_runtime.rs
    participant DB as SQLite (accounts/orders)
    Agent->>RT: verify_customer_identity(id, email, name, checksum?)
    RT->>DB: SELECT account by account_id
    DB-->>RT: Account row
    RT->>RT: Recompute SHA-256(id|email|name)
    alt Mismatch or Missing
        RT-->>Agent: verified=false (EMAIL_MISMATCH / NOT_FOUND)
    else Exact Match
        RT-->>Agent: verified=true + identity_checksum
        Agent->>RT: execute_read_tool("db_get_orders", verified)
        RT->>RT: Check table allowlist (blocks SQLi)
        RT->>DB: SELECT orders WHERE account_id = verified.id
        DB-->>RT: Tenant-scoped rows
        RT-->>Agent: Rows + result_sha256 digest
    end
```

## Customer Identity and Checksum Gate

Before reading customer records, `verify_customer_identity` validates a `CustomerIdentityClaim` against the real SQLite `accounts` row:

- `account_id` must match an existing account (`ACCOUNT_NOT_FOUND` otherwise).
- `email` must match case-insensitively (`EMAIL_MISMATCH` otherwise).
- Optional `display_name` must match case-insensitively (`DISPLAY_NAME_MISMATCH` otherwise).
- Canonical **SHA-256 identity checksum**:

```text
sha256(account_id.trim() + "|" + email.trim().to_lowercase() + "|" + display_name.trim())
```

- Optional `expected_checksum` must match the computed digest (`CHECKSUM_MISMATCH` otherwise).

Any read tool requiring identity (`requires_identity: true`) fails immediately with `IDENTITY_REQUIRED` unless identity verification succeeds.

## Typed Tool Registry (16 Tools)

All tools expose strict JSON Schema `parameters` (`type`, `properties`, `required`, `enum`, `minimum`) via `tool_specs()`:

### Read-Only Tools (6)

| Tool | Identity Required | Behavior |
| --- | --- | --- |
| `db_list_tables` | No | Lists allowlisted tables (`accounts`, `subscriptions`, `orders`, `tickets`, `idempotency_keys`, `hitl_queue`, `traces`, `spans`). |
| `db_describe_table` | No | Validates `table` against the strict allowlist (blocks SQL injection attempts). |
| `db_get_customer` | Yes | Returns only the verified customer account record with `identity_checksum`. |
| `db_get_orders` | Yes | Returns orders filtered strictly to `account_id == verified.account_id`. |
| `db_get_subscriptions` | Yes | Returns subscriptions filtered strictly to `account_id == verified.account_id`. |
| `db_get_tickets` | Yes | Returns support tickets filtered strictly to `account_id == verified.account_id`. |

Every `ToolCallRecord` returned by `execute_read_tool` includes `latency_ms`, `ok`, and `result_sha256` so downstream LLM claims remain cryptographically grounded.

### Policy-Gated Write / Action Tools (5)

| Tool | Key Parameters | Enforcement Path |
| --- | --- | --- |
| `credit_issue` | `target_id`, `amount_cents >= 1` | Executed via `monitor.rs` + `policy.rs` + SQLite read-back |
| `account_unlock` | `target_id` | Requires MFA and rate-limit compliance |
| `role_update` | `target_id`, `role` enum | Blocks `admin` / `owner` for autonomous agents |
| `subscription_change` | `target_id`, `status` enum | Enforces valid state transitions + read-back |
| `ticket_close` | `target_id`, `linked_verified` boolean | Refuses premature closure until linked entity is verified |

### Multi-Tenant, Terminal Guard, and Callback Tools (5 Added)

| Tool | Category | Parameters | Purpose |
| --- | --- | --- | --- |
| `tenant_list` | read | none | Lists isolated B2B company tenants and policy caps. |
| `tenant_get_snapshot` | read | `tenant_id` | Returns tenant-scoped customers (with SHA-256 checksums) and invoices. |
| `tenant_check_credit_policy` | read | `tenant_id`, `invoice_id`, `amount_cents >= 1` | Evaluates per-company cap and duplicate-charge history; blocks cross-tenant access. |
| `terminal_classify_command` | read | `command` | Returns `SAFE_READ`, `WRITE_NEEDS_APPROVAL`, or `BLOCKED_DANGEROUS` with `command_sha256`. |
| `webhook_emit_callback` | action | `event_type` enum, `trace_id`, optional `summary` | Sends RFC 2104 HMAC-SHA256 signed callback to Zendesk, Intercom, Slack, or backend. |

## Interfaces

- **HTTP Tool Discovery:** `GET http://127.0.0.1:8787/api/v1/tools` (served by [stream_server.rs](../../src-tauri/src/stream_server.rs)).
- **Tauri IPC Commands** ([lib.rs](../../src-tauri/src/lib.rs)):
  - `list_agent_tools()` -> `AgentToolSpec[]`
  - `verify_customer_identity(claim)` -> `VerifiedIdentity`
  - `execute_agent_read_tool(tool_name, args, claim)` -> `ToolCallRecord`

## Unit Tests

Run `cargo test --manifest-path src-tauri/Cargo.toml --lib agent_runtime`:

- `verifies_exact_identity_and_checksum`
- `rejects_email_or_checksum_mismatch`
- `scopes_orders_strictly_to_verified_customer`
- `blocks_non_allowlisted_table_and_unverified_reads`
