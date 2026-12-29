# Multi-Platform Inbound Webhook Gateway & Source Registry

InvariaGate accepts real incoming customer and operations requests from **multiple companies and multiple platforms simultaneously** through one unified Rust ingestion layer (`src-tauri/src/ingest.rs` + `src-tauri/src/stream_server.rs`).

## Architecture Flow

```mermaid
flowchart LR
  ZD["Zendesk / Intercom / Email"] --> HTTP["POST /api/v1/ingest/:channel"]
  SL["Slack / Teams / WhatsApp"] --> HTTP
  DEV["GitHub / Linear / Jira / PagerDuty"] --> HTTP
  BIZ["Stripe / Shopify / HubSpot / Custom ERP"] --> HTTP
  HTTP --> NORM["ingest.rs Normalizer"]
  NORM --> DB[("inbound_events.db")]
  NORM --> SSE["SSE Bus: inbound_request"]
  SSE --> UI["Live Inbox + P0/P1/P2 Queue"]
  UI --> W["Autonomous Worker Slot"]
```

## Supported Platforms (14 Built-In + Unlimited Custom)

| Channel | Payload Highlights | Default Priority |
| --- | --- | --- |
| `api` | `message` / `text` / `user_request`, `sender`, `tenant_id` | Auto (`P0`/`P1`/`P2`) |
| `zendesk` | `ticket.description` / `comment.body`, `ticket.requester`, `subdomain` | Mapped from `ticket.priority` |
| `intercom` | `data.item.source.body`, `author`, `app_id` | Auto |
| `slack` | `event.text`, `team_id`, plus `url_verification` challenge handshake | Auto |
| `email` | `subject` + `text`/`body`, `from`, `message_id` | Auto |
| `stripe` | `type`, `data.object.id`, `amount` (cents) | Always `P0` |
| `shopify` | `id`/`order_id`, `note`, `customer`, `shop_domain` | Auto |
| `github` | `issue`/`pull_request` title, body, comment, `repository.full_name` | Auto |
| `linear` | `data.title`, `data.description`, `identifier`, `organizationId` | Auto |
| `jira` | `issue.fields.summary`, `description`, `reporter`, `key` | Auto |
| `teams` | `text`, `from.user.displayName`, `conversation.id` | Auto |
| `whatsapp` | `Body`, `From`, `ProfileName`, `MessageSid` | Auto |
| `hubspot` | `subscriptionType`, `objectId`, `propertyValue`, `portalId` | Auto |
| `pagerduty` | `incident.title`, `incident.id` | Always `P0` |
| `<custom>` | Any lowercase `[a-z0-9_-]{1,32}` slug (e.g. `freshdesk`, `my-erp`) | Auto |

## HTTP Endpoints (`127.0.0.1:8787`)

- `POST /api/v1/ingest` - Universal door (auto-reads `channel` from JSON body).
- `POST /api/v1/ingest/:channel` - Dedicated URL per platform or custom service.
- `GET /api/v1/ingest/recent` - Lists recent persisted requests from `inbound_events.db`.
- `GET /api/v1/ingest/endpoints` - Returns universal and per-channel URLs.

Every accepted request returns HTTP `202 Accepted` with `job_id`, `tenant_id`, `channel`, `priority`, `verified_user`, and `received_at`.

## Per-Company Source Registry (`inbound_sources`)

Companies can register unlimited inbound sources in **Settings -> Webhooks & Channels** (`src/components/InboundGatewayPanel.tsx`):

- **`inbound_sources` table** (`id`, `tenant_id`, `channel`, `label`, `enabled`, `hmac_secret`, `created_at`).
- **Enable / Disable toggle** per source without deleting history.
- **Masked HMAC secret rotation** (`rotate_inbound_source_secret` IPC).
- **Copyable endpoint URL** and ready-to-run `curl` snippet per channel.

## IPC Commands (`src-tauri/src/lib.rs`)

- `list_inbound_events(limit)`
- `clear_inbound_events()`
- `submit_inbound_event(channel, payload)`
- `list_inbound_sources()`
- `save_inbound_source(input)`
- `toggle_inbound_source(id, enabled)`
- `rotate_inbound_source_secret(id)`
- `delete_inbound_source(id)`

## Related Docs

- [OMNICHANNEL-REPLY-AND-AUTO-RESUME.md](OMNICHANNEL-REPLY-AND-AUTO-RESUME.md)
- [AUTONOMOUS-WORKER-ORCHESTRATOR.md](AUTONOMOUS-WORKER-ORCHESTRATOR.md)
- [RUST-CORE-REFERENCE.md](RUST-CORE-REFERENCE.md)
