# src/ - Mission Control Frontend

React 19 + TypeScript + Tailwind CSS + Framer Motion frontend embedded into the **Tauri v2** desktop binary. Uses **`@openuidev/react-lang` (`v1.4.2`)** for live proof rendering and **`@xterm/xterm`** for the built-in multi-pane PTY terminal dock.

## File Index

| Path | Responsibility |
| --- | --- |
| `App.tsx` | Floating rounded-square 3-panel shell (7 clean nav pages: Queue & Workers, Case History, System Health LIVE, Workflows, Tools 22, MCP Marketplace, Settings with LLM/MCP Providers sliding toggle + Right Drawer) |
| `api.ts` | Typed wrappers around all Tauri IPC `invoke()` commands |
| `types.ts` | TypeScript interfaces mirroring `src-tauri/src/models.rs` |
| `index.css` | Dual-theme Liquid Glass tokens, animations, and scrollbar styles |
| `components/TitleBar.tsx` | Custom frameless Tauri v2 window titlebar with live SSE indicator |
| `components/QueueControlCenter.tsx` | Real-time P0/P1/P2 priority FIFO queue, parallel worker slots (1-8), elapsed timers, SVG sparkline, inline Worker Conversation stream, and active HITL Inspector |
| `components/LiveInboxRail.tsx` | Left-rail real inbound inbox backed by `inbound_events.db` with multi-channel composer, CSV/JSON batch import, and 1-click jump to webhook URLs |
| `components/InboundGatewayPanel.tsx` | Settings -> Webhooks & Channels multi-company inbound source manager (14 built-in + custom services, ON/OFF toggle, HMAC rotation, curl builder) |
| `components/WorkerConversationPanel.tsx` | Chronological coding-agent live stream (`Working` -> `Worked for X.Xs` lead row, auto-collapsing tool sub-groups, parallel subagents, smooth scrolling, `Open Approval Queue`) |
| `components/AgenticExecutionView.tsx` | Bottom-drawer per-case `Graph | Tool Chain` inspector with live streaming fallback |
| `components/HitlInspectorCard.tsx` | Admin Approval Queue card auto-fetching real `user_request` with `Field | Before | Expected | Actual (DB)` diff table and reviewer notes |
| `components/HumanJsonView.tsx` | Readable key/value, badge, and chip renderer for tool Parameters & Results with `Raw`/`Pretty` toggle |
| `components/StreamingMarkdown.tsx` | Lightweight XSS-safe real-time Markdown renderer for live Thinking and Assistant tokens |
| `components/ToolTimeline.tsx` | Reusable `data-slot="tool-timeline"` component with active-step shimmer and settled history |
| `components/HistoryReviewPage.tsx` | 2-pane Case History & Closing Desk with Gantt span waterfall, reviewer sign-off, file preview, delivery channels, and JSON/MD/CSV/PDF exports |
| `components/CaseAnalyticsStrip.tsx` | Latency trend SVG area chart, Chaos x Verdict risk heatmap, and cited agent pipeline diagram |
| `components/ScenarioSidebarList.tsx` | Inset rounded Scenarios card with search, wrapped category filters, CSV/JSON dataset import, and click-to-enqueue |
| `components/SecurityGuardPanel.tsx` | Settings -> Security & Guard: fail-closed Kill Switch, live Gateway Tester, 15-probe Regression Suite runner, and Compliance JSON/MD export |
| `components/DatabaseConnectionsPanel.tsx` | Settings -> Databases manager for SQLite, REST/PostgREST, and TCP probes with masked credentials |
| `components/IntegrationsPanel.tsx` | Settings -> Companies & SaaS view for isolated multi-company tenants and live Stripe/Zendesk/Shopify HTTPS connectors |
| `components/WebhooksSettingsPanel.tsx` | Settings -> Webhooks & Channels manager for RFC 2104 HMAC-SHA256 signed callbacks and live test ping |
| `components/ReplyChannelsPanel.tsx` | Settings -> Webhooks & Channels in-UI credential manager for Zendesk, Intercom, Slack, and Email REST API (masked, zero env vars needed) |
| `components/CloudStoragePanel.tsx` | Settings -> Webhooks & Channels connector for AWS S3 / R2 / MinIO (pure-Rust SigV4) and Google Drive API v3 uploads |
| `components/SystemHealthPage.tsx` | Real-time SSE (`EventSource`, zero polling) dashboard with SVG readiness donut ring, guard counter bars, and 8-service status grid |
| `components/WorkflowsPage.tsx` | Multi-domain custom workflows runner (Finance, DevOps, HR, Healthcare) with dynamic rules builder (`lte/gte/eq/neq/not_in`) and `workflows.db` history |
| `components/ToolsExplorerPage.tsx` | Searchable, filterable live viewer of all 22 typed Rust tools with identity/guard badges and copyable JSON schemas |
| `components/McpMarketplacePage.tsx` | Searchable MCP Marketplace (`All` / `Composio` / `MCP stdio` / `HTTP / SSE`) with lazy logos, Show more pagination (48/page for 1,000+ toolkits), custom server form, and live `Test` handshake |
| `components/McpProvidersPanel.tsx` | Settings -> Providers -> MCP Providers panel managing masked `COMPOSIO_API_KEY`, User ID, Base URL, and live catalog sync |
| `components/SchedulerPanel.tsx` | Embedded in System Health LIVE: real-time SSE Heartbeat badge (`HEALTHY`/`DEGRADED`/`CRITICAL`), `Pulse Now`, KPI strip, Cron job creator, ON/OFF, `Run`, and delete |
| `components/LoginPage.tsx` | Pre-filled DEMO workspace login screen (`operator@invariagate.local`) with persistent `localStorage` session and sidebar Sign Out |
| `components/OpenUiChatPanel.tsx` | Right-drawer Case Copilot Chat powered by `@openuidev/react-lang` with quick case picker, tracked `conv_*` session IDs, and smooth visual rendering |
| `components/ProviderSetupPanel.tsx` | Connected LLM provider inventory, live model discovery, local CLI detection, and ChatGPT login |
| `components/ComposerModelPicker.tsx` | Top-header model picker with search, favorites, and animated `None / Thinking` toggle |
| `components/AnimatedSelect.tsx` | Theme-matched frosted-glass spring dropdown (`Chaos:` selector) |
| `components/LiveRestPanel.tsx` | Live HTTP/REST staging action + independent `GET` read-back adapter |
| `components/PipelineStrip.tsx` | 5-stage execution pipeline (`Context -> Propose -> Policy Guard -> Execute -> DB Read-Back`) |
| `components/StateDiff.tsx` | Side-by-side `LLM Claimed Post-State` vs `Actual SQLite Read-Back` diff viewer |
| `components/TerminalDrawer.tsx` | Collapsible bottom dock with up to 3 split `portable-pty` panes and Guarded AI Command Bar |
| `components/Toast.tsx` | Animated notification toast stack |
| `components/Tooltip.tsx` | Accessible hover tooltips |
| `lib/openui-invariagate.tsx` | Custom OpenUI Lang component library (`ProofStack`, `VerdictBanner`, `PolicyRuleCard`, `StateComparisonCard`, `ReceiptCard`) |

## Commands

```powershell
npm install
npm run build
npm run dev
```

See [docs/frontend/UI-ARCHITECTURE.md](../docs/frontend/UI-ARCHITECTURE.md) and [docs/frontend/COMPONENTS-GUIDE.md](../docs/frontend/COMPONENTS-GUIDE.md).
