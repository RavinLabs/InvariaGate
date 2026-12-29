# Autonomous Worker Orchestrator & Live Streaming UI

Every Worker slot (`#1` to `#8`) in InvariaGate runs a real multi-round streaming LLM tool-calling loop (`src-tauri/src/agent_orchestrator.rs`) instead of a hardcoded linear sequence.

## Execution Sequence

```mermaid
sequenceDiagram
  participant Q as P0/P1/P2 Queue
  participant W as Worker Slot (agent_orchestrator.rs)
  participant LLM as Streaming LLM (SSE)
  participant SA as Parallel Subagents (tokio::join!)
  participant G as Rust Guard + DB Read-Back
  participant H as Approval Queue (HITL)

  Q->>W: Dispatch highest-priority job with [INBOUND EVENT] context
  W->>LLM: Round 1..10 (stream: true, tool_choice: auto)
  LLM-->>W: reasoning_content -> thinking.delta
  LLM-->>W: content -> narration
  LLM->>W: tool_calls (dynamic selection, incl. MCP tools)
  W->>SA: delegate_subagents (data_scout, security_auditor, policy_checker)
  SA-->>W: Grounded state + latencies
  W->>G: submit_verified_action / mcp_call_tool (zero-LLM guard + read-back)
  alt Blocked, Mutating MCP Tool, or Read-Back Mismatch
    G-->>H: Pause & emit hitl.pause (Worker stays idle)
    H-->>Q: Approve / Reject / Retry -> auto-enqueue P0 continuation
  else Verified / Safe Read
    G-->>W: Receipt hash + verified result
  end
  W-->>LLM: Final summary round (tool_choice: none on round 10)
```

## Key Engineering Guarantees

- **Domain-Agnostic, Autonomy by Default:** Handles any task (personal email, business email, support, invoices, DevOps alerts, HR requests, scheduling notes, or general questions) with zero hardcoded scripts. Low-risk work completes autonomously; high-risk or mutating calls pause into `hitl_queue`.
- **Dynamic Tool Calling (Zero Fixed Script):** The model chooses when and which tools to invoke (`delegate_subagents`, `db_list_tables`, `db_query_readonly`, `ledger_verify_chain`, `kill_switch_status`, `policy_get_summary`, `tenant_list`, `traces_list_recent`, `guard_evaluate_action`, `submit_verified_action`, `inbox_list_recent`, `reply_list_channels`, `workflow_list_runs`, `reply_compose_and_dispatch`, `mcp_list_servers`, `mcp_list_server_tools`, `mcp_call_tool`).
- **Live MCP Awareness:** `mcp_registry::build_worker_mcp_context()` injects all currently enabled MCP servers into every Worker's system prompt automatically. Mutating or risky `mcp_call_tool` calls pause into `hitl_queue` with `HELD_FOR_MCP_APPROVAL` and hold the Worker idle until human review.
- **Full Inbound Event Context:** When `POST /api/v1/ingest/{channel}` emits `inbound_request`, `App.tsx` passes `[INBOUND EVENT]` metadata (`channel`, `tenant_id`, `priority`, `thread_id`, `sender_email`, `sender_name`, `sender_id`, `verified_user`) alongside the message so Workers know who sent it, whether they are verified, and where to reply back.
- **Schema-Aware Read-Only SQL:** `db_list_tables` returns real row counts and `PRAGMA table_info` column names. `db_query_readonly` trims a single trailing semicolon while blocking multi-statement or non-`SELECT` queries.
- **Parallel Subagent Execution:** `delegate_subagents` runs `data_scout`, `security_auditor`, and `policy_checker` concurrently via `tokio::join!`.
- **No SSE Refresh Storm:** Per-token `thinking.delta` and `narration` deltas emit only over Tauri IPC (`agent:stream`). Coarse lifecycle events emit over the global SSE bus (`agent_stream`), and `App.tsx` / `SystemHealthPage.tsx` skip `agent_stream` for full SQLite refreshes.
- **Guaranteed Closing Output:** Runs up to 10 rounds with `tool_choice: "none"` on round 10. When paused for HITL, emits an explicit `Paused for Human Approval` closing summary and `hitl.pause` event.

## Frontend Presentation (`src/components/`)

- **`WorkerConversationPanel.tsx`** - Chronological interleaved feed (`Thought -> Narration -> Tool -> Subagents -> Final Answer`), single top `Working` -> `Worked for X.Xs` collapsible lead row, auto-collapsing tool sub-groups between narrations, StrictMode-safe listener deduplication, `overscroll-contain` smooth scrolling with smart stick-to-bottom and `Jump to Latest` pill, and 1-click `Open Approval Queue ->` button.
- **`StreamingMarkdown.tsx`** - Zero-dependency, XSS-safe real-time Markdown renderer tolerant of unclosed code fences mid-stream.
- **`HumanJsonView.tsx`** - Renders tool Parameters and Results as clean key/value rows, column chips, colored `ALLOW`/`DENY`/`ESCALATE` badges, formatted currencies/latencies, shortened hashes, and a `Raw`/`Pretty` toggle.
- **`HitlInspectorCard.tsx`** - Auto-fetches the real customer `user_request` from SQLite and renders a 4-column `Field | Before | Expected | Actual (DB)` diff table with per-card reviewer note.
- **`ToolTimeline.tsx`** - Reusable `data-slot="tool-timeline"` component with shimmer limited to active header and latest streaming step.
