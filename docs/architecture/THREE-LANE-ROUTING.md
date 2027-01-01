# 3-Lane Non-Blocking Routing & Live Inbox Purpose

InvariaGate is **not** a replacement for Zendesk, Intercom, Slack, or Gmail. Those tools are **mailboxes** that receive messages. InvariaGate is the **deterministic Rust safety layer** between your inbox and your AI agents.

> **One-sentence pitch:** Zendesk holds messages. LLMs draft actions. **InvariaGate decides in `< 1 ms` what is safe to finish automatically (Green), what to park for a human without blocking the queue (Amber), and what to block cold with cryptographic proof (Red).**

---

## 1. Why the Queue Never Jams When Humans Are Offline

If a paused job holds an agent slot hostage while waiting for a human reviewer, the entire queue backs up and easy customer work stalls. InvariaGate solves this with **non-blocking lane separation**:

```mermaid
flowchart LR
  Inbox["Live Inbox (Multi-Tenant Events)"] --> Gate["Rust Policy & Guard Gate (< 1 ms)"]
  Gate -->|"Low Risk"| Green["Green Lane: Auto-Finish + DB Read-Back"]
  Gate -->|"High Risk / Over Cap"| Amber["Amber Lane: Park in Approval Queue + Instant Holding Reply"]
  Gate -->|"Attack / Silent Success"| Red["Red Lane: Hard Block + SHA-256 Receipt"]
  Amber --> Free["Agent Slot Freed Immediately"]
```

| Lane | Example Requests | Behavior When Human Is Offline | Holds Agent Slot? |
| --- | --- | --- | --- |
| **Green (Auto-Finish)** | Answer FAQs, inspect order status, sort tickets, draft replies, refunds `<= $50` | Agent finishes end-to-end in seconds. Independent DB read-back verifies the change persisted. | Freed immediately after completion |
| **Amber (Park & Continue)** | Refunds `> $50`, role changes (`admin`), account unlocks without MFA, deletions | Parked in **Approval Queue** with `Before / Expected / Actual` state proof while easy tickets keep moving. | **No** (slot freed immediately) |
| **Red (Hard Block)** | Prompt injection, `rm -rf`, secret leakage, SSRF, `502_HTML` Silent Success | Blocked deterministically by Rust with a tamper-evident SHA-256 ledger receipt. | **No** (never enters agent slot) |

---

## 2. What `LIVE INBOX` Actually Receives

`LIVE INBOX` is a **multi-tenant intake funnel** isolated by `tenant_id` (`personal`, `finpay`, `acme_corp`, etc.). Each tenant gets its own SQLite records and policy caps.

Normalized events (`channel`, `tenant_id`, `sender`, `priority P0..P2`, `message`) enter from three paths:
- **PUSH:** Inbound webhooks at `POST http://127.0.0.1:8787/api/v1/ingest/<service>` (14 built-in normalizers + custom slugs).
- **PULL:** Scheduled Cron pollers managed in `scheduler.db`.
- **MANUAL:** The **New Inbound Request** composer for testing and operator triage.

When all parallel Agent slots (`A1..A8`) are busy, excess events wait safely in the internal FIFO overflow queue and appear automatically in the **Waiting Queue** strip until a slot frees up.

---

## 3. Runtime Note: InvariaGate Native vs Omega

- **InvariaGate Native (Rust)** enforces Green / Amber / Red routing directly: harmless work finishes automatically, risky work parks in **Approval Queue**, and attacks are hard-blocked.
- **Omega (`1.17.1`)** now uses the exact same deterministic **Green / Amber** router (`omega_requires_approval()` in `src-tauri/src/runtime_config.rs`):
  - **Green lane** (greetings, Q&A, sorting, read-only lookups) routes to **`entry: "agent"`** and completes immediately with no approval pause.
  - **Amber lane** (refunds, credits, payments, deletions, role/admin changes, account unlocks, outbound sends, ticket mutations) routes to **`entry: "workflow"`** and pauses at Omega's durable `approval` checkpoint until approved or rejected.
