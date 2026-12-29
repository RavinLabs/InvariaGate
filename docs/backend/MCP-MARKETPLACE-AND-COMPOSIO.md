# MCP Marketplace, Composio SDK & Guarded Worker Tool Calling

InvariaGate integrates **Model Context Protocol (MCP)** (`stdio`, `http`, `sse`) and the official **`@composio/core` (`0.36.0`)** SDK so autonomous Workers can connect to **1,000+ real SaaS, email, calendar, engineering, and local tools** while remaining protected underneath by InvariaGate's zero-LLM Security Gateway and Human-in-the-Loop (HITL) approval queue.

---

## Why MCP & Composio?

Without MCP and Composio, every AI agent project has to build and maintain brittle, one-off OAuth and REST wrappers for every app (Gmail, Outlook, Slack, GitHub, Notion, Calendar, Linear, Zendesk, local files, Postgres, and more).

**With MCP + Composio inside InvariaGate:**
- **One standard protocol** connects both cloud SaaS apps (via Composio) and local tools (via MCP `stdio` JSON-RPC 2.0).
- **Personal & business flexibility:** Connect **Gmail** or **Outlook** to handle everyday emails, calendars, and drafts alongside business support tickets, DevOps alerts, invoices, and HR workflows.
- **Zero blind trust:** Every MCP tool call still flows through **`guard_gateway.rs`** before execution. Safe/read-only calls run autonomously; mutating or risky calls pause into **`hitl_queue`** until a human approves or rejects.

---

## End-to-End Architecture

```mermaid
flowchart LR
  UI["Settings -> Providers -> MCP Providers\n(McpProvidersPanel.tsx)"] -->|Save COMPOSIO_API_KEY| CFG["mcp_config.json\n(masked on read)"]
  MP["MCP Marketplace\n(McpMarketplacePage.tsx)"] -->|Browse, filter, add, test| REG["mcp_registry.rs\n(mcp_servers.json)"]
  CFG --> REG
  REG -->|Paginated GET /api/v3/toolkits| COMP["Composio API v3\n(1,000+ toolkits)"]
  REG -->|JSON-RPC 2.0 stdio| STDIO["Local MCP stdio server\n(npx / uvx / python / node)"]
  REG -->|build_worker_mcp_context()| W["Autonomous Worker\n(agent_orchestrator.rs)"]
  W -->|mcp_list_servers\nmcp_list_server_tools\nmcp_call_tool| GW["guard_gateway.rs\n(kill switch, injection, SSRF, secrets)"]
  GW -->|Safe / Read-only ALLOW| EXEC["Execute tools/call\nor Composio /tools/execute"]
  GW -->|Mutating / Escalate / Deny| HITL["hitl_queue (SQLite)\nWorker pauses idle until approved"]
```

### Worker Tool-Calling Sequence

```mermaid
sequenceDiagram
  participant Q as P0/P1/P2 Queue
  participant W as Worker (agent_orchestrator.rs)
  participant R as mcp_registry.rs
  participant G as guard_gateway.rs
  participant H as HITL Approval Queue
  participant S as MCP Server (Composio / stdio / HTTP)

  Q->>W: Dispatch job with [INBOUND EVENT] context
  R-->>W: Inject enabled MCP servers into system prompt
  W->>R: mcp_list_server_tools(server)
  R->>S: tools/list (stdio JSON-RPC or Composio /api/v3/tools)
  S-->>R: Tool names + JSON input schemas
  R-->>W: Discovered tool schemas
  W->>G: mcp_call_tool(server, tool_name, arguments, mutates_state)
  alt Safe / Read-only & Guard ALLOW
    G-->>R: Permitted
    R->>S: tools/call or POST /api/v3/tools/execute/{tool}
    S-->>W: Real tool result JSON
  else Mutating / Risky / Guard ESCALATE or DENY
    G-->>H: Enqueue hitl_queue + emit hitl.pause
    H-->>W: Worker pauses idle (HELD_FOR_MCP_APPROVAL)
  end
```

---

## Real Use Cases (Business & Personal)

| Use Case | MCP Server | What Runs Autonomously | What Pauses for Human Approval |
| --- | --- | --- | --- |
| **Personal Email Triage** | `gmail` / `outlook` (Composio) | Read, summarize, classify, draft responses | Sending emails to external/unverified recipients or forwarding sensitive attachments |
| **Customer Support Ops** | `zendesk` / `slack` (Composio) | Look up ticket history, check policy, draft grounded update | Issuing refunds above cap, closing tickets before DB read-back verification |
| **Engineering & DevOps** | `github` / `linear` (Composio) | Inspect PRs, issues, CI runs, triage bugs | Creating/updating production tickets or merging/mutating repositories |
| **Scheduling & Knowledge** | `googlecalendar` / `notion` (Composio) | Check availability, read docs, summarize specs | Creating external invites or overwriting critical workspace pages |
| **Local Offline Tooling** | `stdio-filesystem` / `stdio-memory` / `stdio-fetch` / `stdio-postgres` | Inspect local files, query read-only memory graph or SELECT schema | Writing, deleting, or executing destructive operations |

---

## Backend Module (`src-tauri/src/mcp_registry.rs`)

### Persistence Files
- `mcp_config.json` (in app data dir): stores `composio_api_key` (always masked via `mask_secret()` when returned to UI), `composio_user_id`, `composio_base_url` (defaults to `https://backend.composio.dev`), and `updated_at`. Also checks `COMPOSIO_API_KEY` env var as fallback.
- `mcp_servers.json`: stores every registered MCP server (`id`, `name`, `slug`, `transport`, `source`, `category`, `description`, `command`, `args`, `url`, `env`, `enabled`, `status`, `last_latency_ms`, `last_message`, `last_checked_at`, `server_info`).

### Tauri IPC Commands (Registered in `src-tauri/src/lib.rs`)

| IPC Command | Purpose |
| --- | --- |
| `mcp_get_config` | Returns masked Composio config (`composio_configured`, masked key, user ID, base URL) |
| `mcp_save_config` | Persists `COMPOSIO_API_KEY`, user ID, and base URL (ignores masked `****` placeholders) |
| `mcp_list_servers` | Returns all registered MCP servers from `mcp_servers.json` |
| `mcp_add_server` | Validates and adds a `stdio`, `http`, or `sse` MCP server (honest initial status: `untested` or `needs_key`) |
| `mcp_toggle_server` | Enables or disables an MCP server (immediately reflected in Worker prompt context) |
| `mcp_delete_server` | Removes a server from the registry |
| `mcp_test_server` | Runs a real **`stdio` JSON-RPC `initialize`** handshake (5s timeout) or HTTP/SSE reachability probe |
| `mcp_fetch_composio_catalog` | Paginates through `GET /api/v3/toolkits?limit=200&cursor=...` (up to 15 pages = 3,000 toolkits) with slug dedupe and local `stdio` presets |

### Live `stdio` JSON-RPC Handshake & Execution
For any `stdio` server, `stdio_jsonrpc_exchange()` spawns the configured binary with piped `stdin`/`stdout`/`stderr` and `kill_on_drop(true)`:
1. Sends `initialize` (`protocolVersion: "2024-11-05"`, `clientInfo: { name: "InvariaGate", version: "0.5.2" }`).
2. Waits for `id: 1` response (6s timeout) and sends `notifications/initialized`.
3. Sends `tools/list` or `tools/call` (`id: 2`), parses the matching JSON-RPC result, and terminates the child process cleanly.

---

## Frontend Components (`src/components/`)

- **`McpProvidersPanel.tsx`** - Lives inside **Settings -> Providers -> MCP Providers** (under the Framer Motion `layoutId="providerKindSlide"` segmented toggle alongside **LLM Providers**). Manages masked `COMPOSIO_API_KEY`, User ID, Base URL, **Save & Sync Composio**, **Test & Sync**, and **Open MCP Marketplace**.
- **`McpMarketplacePage.tsx`** - Dedicated left-nav **MCP Marketplace** page with:
  - Installed MCP servers grid (ON/OFF toggle, real **Test** handshake button, latency, honest status badges: `ONLINE`, `ERROR`, `NEEDS_KEY`, `UNTESTED`, delete).
  - Custom **Add MCP Server** form supporting `stdio`, `http`, and `sse`.
  - Searchable, filterable marketplace (`All` | `Composio` | `MCP stdio` | `HTTP / SSE`) showing lazy-loaded Composio logos and **Show more** (48 cards per page) so 1,000+ toolkits browse smoothly without UI lag.
  - Ref-stabilized `onToastRef` so `loadAll()` runs strictly once on mount with zero blinking.

---

## Honest Scope Notes

- **Without `COMPOSIO_API_KEY`:** The Marketplace displays 12 honest quick-add presets (8 Composio + 4 local MCP `stdio`). Local `stdio` servers work completely offline if the binary (`npx`, `uvx`, `python`, etc.) is installed on the machine.
- **With `COMPOSIO_API_KEY`:** Live sync fetches all **1,000+ Composio toolkits** with real logos, tool discovery (`tools/list`), and real execution (`tools/call`) scoped to `composio_user_id`.
- **Unit test coverage:** `mcp_registry::tests` verifies secret masking, add/toggle/delete persistence, graceful missing-binary `stdio` error reporting, catalog coverage, and enabled-only Worker prompt context (`50 / 50` Rust unit tests passing).
