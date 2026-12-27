# InvariaGate Typed Tools Catalog (22 Tools)

InvariaGate is a **multi-purpose zero-trust runtime verification engine** for autonomous AI agents. Support tickets are only one example workload. The exact same tool registry, identity gate, policy guard, read-back verifier, and SHA-256 closing ledger serve **any B2B workflow** (finance/billing, SaaS ops, e-commerce, IAM/security, DevOps/SRE, and multi-tenant platforms).

All 22 tools are defined in [agent_runtime.rs](../../src-tauri/src/agent_runtime.rs) and discoverable live via:
- **HTTP:** `GET http://127.0.0.1:8787/api/v1/tools`
- **Tauri IPC:** `list_agent_tools()`

## 21-Tool Architecture & Business Domain Map

```mermaid
flowchart LR
    Agent["LLM Agent / External SDK"] --> Gate["Identity & Security Gate\n(agent_runtime.rs + guard_gateway.rs)"]
    Gate --> R["6 Read Tools\n(db_list, describe, customer,\norders, subs, tickets)"]
    Gate --> A["5 Action Tools\n(credit, unlock, role,\nsubscription, ticket_close)"]
    Gate --> T["6 Multi-Tenant, Workflow\n& Callback Tools"]
    Gate --> S["4 Security & Audit Tools\n(guard_eval, kill_switch,\nregression, verify_chain)"]
    R --> DB[("SQLite Ground Truth")]
    A --> Mon["Rust Reference Monitor\n(policy.rs + monitor.rs)"] --> DB
    T --> Multi[("tenants.db / workflows.db\nHMAC Webhooks / PTY")]
    S --> Ledger[("audit-ledger.jsonl\n& security_suite.rs")]
```

---

## 1. Schema & Grounded Read Tools (6)

Read tools never mutate state. Customer-scoped tools enforce **SHA-256 identity verification** (`verify_customer_identity`) and return a `result_sha256` digest so LLM outputs stay grounded.

| Tool | Identity Required | Policy Guard | Parameters | Real Business Use Case |
| --- | --- | --- | --- | --- |
| `db_list_tables` | No | No | none | Agent schema discovery across allowlisted tables |
| `db_describe_table` | No | No | `table` (allowlist enum) | Verify schema safely while blocking SQL injection |
| `db_get_customer` | Yes | No | `account_id` | Confirm verified customer identity, tier, MFA, and checksum |
| `db_get_orders` | Yes | No | `account_id` | Check real order & refund history before proposing credits |
| `db_get_subscriptions` | Yes | No | `account_id` | Verify active/paused/cancelled plan state before changes |
| `db_get_tickets` | Yes | No | `account_id` | Check open tickets linked to orders, accounts, or plans |

---

## 2. Policy-Gated Action Tools (5)

Action tools pass through the **out-of-context Rust Reference Monitor** (`policy.rs` + `monitor.rs`) before touching the database, followed by independent ground-truth read-back.

| Tool | Identity Required | Policy Guard | Parameters | Real Business Use Case |
| --- | --- | --- | --- | --- |
| `credit_issue` | Yes | Yes | `target_id`, `amount_cents >= 1` | Refunds, SLA credits, duplicate-charge reversals (auto-cap enforced) |
| `account_unlock` | Yes | Yes | `target_id` | Self-service account unlocks (MFA + 24h rate-limit enforced) |
| `role_update` | Yes | Yes | `target_id`, `role` enum | Workspace RBAC changes (`admin`/`owner` blocked for autonomous AI) |
| `subscription_change` | Yes | Yes | `target_id`, `status` enum | Plan pauses, cancellations, and reactivations with read-back |
| `ticket_close` | Yes | Yes | `target_id`, `linked_verified` bool | Blocks closing any ticket until linked entity state is `VERIFIED` |

---

## 3. Multi-Tenant, Workflow, Terminal Guard & Callback Tools (6)

| Tool | Category | Identity | Guard | Parameters | Real Business Use Case |
| --- | --- | --- | --- | --- | --- |
| `tenant_list` | read | No | No | none | List isolated B2B companies and per-company policy caps (`finpay`, `cloudgrid`, `cartflow`) |
| `tenant_get_snapshot` | read | Yes | No | `tenant_id` | Fetch tenant-scoped customers (with SHA-256 checksums) and invoices |
| `tenant_check_credit_policy` | read | Yes | Yes | `tenant_id`, `invoice_id`, `amount_cents >= 1` | Check refund against company's own cap & duplicate-charge ledger; blocks cross-tenant access |
| `terminal_classify_command` | read | No | Yes | `command` | Classify AI-proposed shell commands (`SAFE_READ` / `WRITE_NEEDS_APPROVAL` / `BLOCKED_DANGEROUS`) with `command_sha256` |
| `webhook_emit_callback` | action | Yes | Yes | `event_type` enum, `trace_id`, optional `summary` | Send RFC 2104 HMAC-SHA256 signed callback to Zendesk, Intercom, Slack, Email bridge, or backend |
| `custom_workflow_run` | action | No | Yes | `domain`, `action_name`, `target_entity`, `params`, optional `rules`, `requires_human_review` | Run domain-agnostic workflows (finance, devops, hr, healthcare, ecommerce) with custom deterministic rules (`lte`, `gte`, `eq`, `neq`, `not_in`) persisted in `workflows.db` |

---

## 4. Security Gateway, Kill Switch, Regression & Reply Tools (5)

| Tool | Category | Identity | Guard | Parameters | Real Business Use Case |
| --- | --- | --- | --- | --- | --- |
| `guard_evaluate` | read | No | Yes | `tool_name`, `payload_text`, optional `tenant_id`, `target_url`, `mutates_state`, `require_evidence` | Pre-execution check (kill switch, rate limit, injection, SSRF, secret scan, evidence gate) issuing a signed HMAC-SHA256 permit on `ALLOW` |
| `kill_switch_status` | read | No | No | none | Inspect global, per-tenant, and per-tool emergency kill switch status and live guard counters |
| `security_regression_run` | read | No | No | none | Execute the offline 15-probe red-team security regression suite against live Rust guards |
| `ledger_verify_chain` | read | No | No | none | Verify SHA-256 hash-chain integrity across all audit ledger receipts and detect tampering |
| `reply_compose_and_dispatch` | action | No | Yes | `trace_id`, `verdict`, `receipt_hash`, optional `preferred_channel`, `use_llm_draft` | Compose grounded status reply (optional LLM polish with receipt fact guard) and dispatch to webhook, Zendesk, Intercom, Slack, email API, or `in_app` |

---

## How Different Companies Use the Same Engine

- **Small SaaS Startup:** Connects local SQLite or Supabase REST + 1 webhook to Slack/Zendesk, sets `$50` auto-refund cap, uses `Case History` to review held edge cases.
- **E-Commerce Store:** Connects Shopify connector + `credit_issue` + `tenant_check_credit_policy` to auto-verify duplicate charges while holding high-value orders (`>$250`).
- **Fintech / Enterprise:** Deploys headless HTTP proxy (`POST /api/v1/verify-action`) + TypeScript SDK inside VPC, enforces MFA/role guards, stores tamper-evident SHA-256 `audit-ledger.jsonl` and `closing_reports` for compliance audits.
- **DevOps / Platform Team:** Uses `terminal_classify_command` + bottom dock **Guarded AI Command Bar** to prevent destructive shell executions and keep SHA-256 receipts of every approved command.
