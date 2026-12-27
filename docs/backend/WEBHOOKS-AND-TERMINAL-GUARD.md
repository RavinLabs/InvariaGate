# Signed Webhooks and Terminal Guard

This guide documents two defense-in-depth backend modules introduced to connect InvariaGate safely with external business systems and live operator terminals.

## Signed Callback Sequence (HMAC-SHA256)

```mermaid
sequenceDiagram
    participant Mon as monitor.rs / HITL Queue
    participant WH as webhook.rs
    participant Ext as Zendesk / Intercom / Slack / Backend
    Mon->>WH: dispatch_event(event_type, json_payload)
    WH->>WH: Compute RFC 2104 HMAC-SHA256(secret, raw_body)
    WH->>Ext: POST webhook_url + X-InvariaGate-Signature
    Ext-->>WH: HTTP 2xx / Error + Latency
    WH-->>Mon: WebhookDeliveryResult
```

## Terminal Command Risk State Machine

```mermaid
stateDiagram-v2
    [*] --> Classify : AI Proposes Shell Command
    Classify --> SAFE_READ : Read-only allowlist (ls, git status, etc.)
    Classify --> WRITE_NEEDS_APPROVAL : Writes, chains, or unknown command
    Classify --> BLOCKED_DANGEROUS : rm -rf, pipe-to-shell, dd, shutdown
    SAFE_READ --> ExecutePTY : Run Live + SHA-256 Receipt
    WRITE_NEEDS_APPROVAL --> HumanApprove : Awaits Operator Click
    HumanApprove --> ExecutePTY : Approve & Run + SHA-256 Receipt
    BLOCKED_DANGEROUS --> [*] : Hard-Blocked (No PTY Write)
```

---

## 1. Outbound Signed Webhooks (`src-tauri/src/webhook.rs`)

When a verification run finishes (`VERIFIED` or `S0_BLOCKED`) or a human reviewer resolves an escalation (`HITL_APPROVED` or `HITL_REJECTED`), InvariaGate can POST a signed JSON callback to Zendesk, Intercom, Slack, or any company backend.

### Signature Standard (RFC 2104 HMAC-SHA256)

Every webhook request includes:
- `X-InvariaGate-Event`: event type string (for example `VERIFIED`, `S0_BLOCKED`, `HITL_APPROVED`, `HITL_REJECTED`, `TEST_PING`)
- `X-InvariaGate-Signature`: `sha256=<hex_hmac_sha256(secret, raw_json_body)>`

The HMAC implementation uses pure Rust over the existing `sha2` crate (zero extra dependencies) and is verified against the official RFC 4231 test vector.

### Configuration & Security

- Managed in **Settings -> Webhooks** ([WebhooksSettingsPanel.tsx](../../src/components/WebhooksSettingsPanel.tsx)).
- Persisted locally in `webhook.json` inside the app data directory.
- Raw secrets are never returned to the frontend; the UI receives only `has_secret: boolean`.
- IPC commands registered in [lib.rs](../../src-tauri/src/lib.rs):
  - `get_webhook_config()`
  - `save_webhook_config(input)`
  - `send_test_webhook()`

---

## 2. Confirmation-Gated AI Terminal Bridge (`src-tauri/src/terminal_guard.rs`)

Before any AI-proposed shell command is written into a live bottom-dock PTY session, `classify_command` evaluates risk deterministically and computes a `command_sha256` receipt:

| Risk Level | Example Commands | Behavior |
| --- | --- | --- |
| `SAFE_READ` | `git status`, `dir`, `ls`, `cargo test`, `npm run build` | Allowed without chaining (`;`, `&&`, `||`, `>`, backtick). |
| `WRITE_NEEDS_APPROVAL` | Chained commands or arbitrary state-changing commands | Blocked unless caller passes `approved: true`. |
| `BLOCKED_DANGEROUS` | `rm -rf /`, `del /f /s /q`, `DROP TABLE`, `curl ... \| bash` | Always rejected (`COMMAND_BLOCKED`). |

### IPC Commands

- `classify_terminal_command(command)` -> `CommandClassification`
- `execute_guarded_terminal_command(session_id, command, approved)` -> writes directly into the live `portable-pty` session only when allowed or explicitly approved, and broadcasts a `terminal_command_executed` event containing `risk` and `command_sha256`.

### Desktop UI Integration

The bottom **Terminal** tab ([TerminalDrawer.tsx](../../src/components/TerminalDrawer.tsx)) includes a live **Guarded AI Command Bar** directly above the split PTY panes:
- Press `Enter` or click **Check** to call `classify_terminal_command`.
- Displays the risk badge (`SAFE_READ`, `WRITE_NEEDS_APPROVAL`, `BLOCKED_DANGEROUS`), tooltip reason, and short `command_sha256` prefix (`#xxxxxx`).
- Renders **Run Live** for `SAFE_READ`, **Approve & Run** for `WRITE_NEEDS_APPROVAL`, and no execution button for `BLOCKED_DANGEROUS`.

---

## 3. Native SQL Wire Drivers and OAuth Plugins (Honest Scope)

Desktop builds intentionally avoid bundling heavy native C/SQL wire drivers (`sqlx` for Postgres/MySQL) or vendor-specific OAuth plugins (Stripe, Zendesk, Shopify). Instead:
- Local/external **SQLite** runs direct `rusqlite` queries and table/row discovery.
- Staging/cloud **Postgres/MySQL/MongoDB/Redis** are verified via real TCP reachability probes (`db_connectors.rs`).
- Live mutations and read-backs against external systems run through **HTTP/REST/PostgREST/Supabase** (`rest_adapter.rs` and `POST /api/v1/verify-action`) plus signed **HMAC-SHA256 webhooks** (`webhook.rs`).

---

## Unit Tests

Verified via `cargo test --manifest-path src-tauri/Cargo.toml --lib`:
- `webhook::tests::hmac_sha256_matches_rfc_4231_vector`
- `webhook::tests::masks_secret_and_persists_config`
- `terminal_guard::tests::allows_safe_read_commands`
- `terminal_guard::tests::blocks_destructive_and_pipe_to_shell`
- `terminal_guard::tests::requires_approval_for_chained_or_write_commands`
