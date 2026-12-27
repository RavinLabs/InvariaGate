# Omnichannel Grounded Reply & Post-Approval Auto-Resume

InvariaGate is **not** a ticket-only app. Any B2B workload (support, fintech, DevOps, HR, e-commerce, internal ops) can receive requests from any channel, verify the action in pure Rust, and reply back on the **exact same origin channel** using [outbound_reply.rs](../../src-tauri/src/outbound_reply.rs).

## Core Rule: Rust Owns Truth, LLM Only Polishes Language

```mermaid
flowchart TD
    Ev["VERIFIED Run OR\nHITL Approve / Reject"] --> Facts["Build GroundedReplyFacts\n(verdict, target_id, receipt_hash, note)"]
    Facts --> Draft{"use_llm_draft &\nLive Key Present?"}
    Draft -- Yes --> LLM["Optional LLM Polish\n(temperature 0.1, strict receipt rule)"]
    LLM --> Guard{"Fact Guard:\nReceipt Hash Preserved?"}
    Guard -- Pass --> SrcLLM["draft_source = llm_grounded"]
    Guard -- Fail / HTTP Error --> Fallback["Rust Verified Template\n(draft_source = rust_verified_fallback)"]
    Draft -- No --> Template["Rust Verified Template\n(draft_source = rust_verified_template)"]
    SrcLLM --> Route["resolve_channel()\npreferred -> source_channel -> webhook -> in_app"]
    Fallback --> Route
    Template --> Route
    Route --> Send["Dispatch Across Target Channel"]
```

## Multi-Channel Routing Topology

```mermaid
sequenceDiagram
    participant Core as lib.rs (execute_run / resolve_hitl_item)
    participant OR as outbound_reply.rs
    participant Ch as Origin Channel API
    Core->>OR: compose_and_dispatch(facts, preferred?, use_llm_draft)
    OR->>OR: Draft grounded message + SHA-256 digest
    alt webhook
        OR->>Ch: HMAC-SHA256 POST (X-InvariaGate-Signature)
    else zendesk
        OR->>Ch: PUT /api/v2/tickets/{id}.json (Basic Auth)
    else intercom
        OR->>Ch: POST /conversations/{id}/reply (Bearer)
    else slack
        OR->>Ch: POST SLACK_WEBHOOK_URL ({ text })
    else email_api
        OR->>Ch: POST EMAIL_API_URL (Bearer, Resend/SendGrid/custom)
    else in_app
        OR->>Ch: Offline-safe SQLite record (always available)
    end
    Ch-->>OR: HTTP status / honest delivery error
    OR-->>Core: ReplyDispatchResult (channel_used, draft_source, message_sha256)
```

## Supported Channels & Environment Variables

| Channel | Transport | Env Vars / Config |
| --- | --- | --- |
| `webhook` | RFC 2104 HMAC-SHA256 POST | Configured in **Settings -> Webhooks** |
| `zendesk` | Direct REST `PUT` (solves on `VERIFIED`) | `ZENDESK_SUBDOMAIN`, `ZENDESK_EMAIL`, `ZENDESK_API_TOKEN` |
| `intercom` | Direct REST `POST` reply | `INTERCOM_ACCESS_TOKEN` |
| `slack` | Incoming webhook JSON `{ text }` | `SLACK_WEBHOOK_URL` |
| `email_api` | HTTPS REST email relay (zero SMTP bloat) | `EMAIL_API_URL`, `EMAIL_API_KEY`, `EMAIL_FROM` |
| `in_app` | Local SQLite record | Always available offline |

## Post-Approval Auto-Resume

When a human clicks **Approve** or **Reject** in the HITL Approval Queue (`resolve_hitl_item`), Rust automatically:
1. Applies (or rejects) the state mutation in SQLite.
2. Composes a grounded final message including the human's `reviewer_note` (using optional LLM polish on `approve`).
3. Dispatches the signed outbound update across the configured channel.

## API, IPC & Agent Tool

- **HTTP (`127.0.0.1:8787`):** `GET /api/v1/reply/channels`, `POST /api/v1/reply/dispatch`
- **Tauri IPC:** `list_reply_channels`, `compose_and_send_reply`
- **Typed Tool (`agent_runtime.rs`):** `reply_compose_and_dispatch` (tool #22)
- **UI:** **`Dispatch (<CHANNEL>)`** button in `Case History` ([HistoryReviewPage.tsx](../../src/components/HistoryReviewPage.tsx))
