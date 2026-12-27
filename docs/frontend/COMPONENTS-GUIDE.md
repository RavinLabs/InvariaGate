# Frontend Components Guide

Guide to every active UI component under `src/components/` and `src/lib/`.

## Component Composition Diagram

```mermaid
flowchart TD
    App["App.tsx (3-Panel Shell)"] --> TB["TitleBar.tsx"]
    App --> Nav["Left Nav (Queue / Case History / Settings)"]
    App --> Mid["Middle Panel"]
    Mid --> QCC["QueueControlCenter.tsx"]
    Mid --> Hist["HistoryReviewPage.tsx"]
    Mid --> Set["Inline 2-Pane Settings"]
    Hist --> CAS["CaseAnalyticsStrip.tsx"]
    QCC --> SSL["ScenarioSidebarList.tsx"]
    QCC --> PS["PipelineStrip.tsx & StateDiff.tsx"]
    Set --> SG["SecurityGuardPanel.tsx"]
    Set --> DBC["DatabaseConnectionsPanel.tsx"]
    Set --> INT["IntegrationsPanel.tsx"]
    Set --> WH["WebhooksSettingsPanel.tsx"]
    Set --> PSP["ProviderSetupPanel.tsx"]
    App --> Top["Header (ComposerModelPicker / AnimatedSelect / Kill Switch Pill)"]
    App --> Dock["TerminalDrawer.tsx (Split PTY + Guarded AI Bar)"]
    App --> Right["Right Drawer (OpenUI Live / REST / DB / Ledger / HITL)"]
```

---

## Component Catalog

| Component | File | Purpose |
|---|---|---|
| `TitleBar` | `src/components/TitleBar.tsx` | Custom frameless Tauri v2 titlebar with theme-matched window controls and live SSE indicator |
| `QueueControlCenter` | `src/components/QueueControlCenter.tsx` | Real-time `Queue · agent-jobs` dashboard with `Enqueue Job`, `Queue N` batch dispatch, `Pause / Resume`, concurrency stepper (`1..8`), 4 live KPIs, 3-column animated worker board (with `0.1s` elapsed timers and `slotHistory`), SVG queue-depth sparkline, 5-stage Verification Loop, and Approval Desk with live OpenUI Lang |
| `HistoryReviewPage` | `src/components/HistoryReviewPage.tsx` | Left-nav **Case History & Closing Desk** 2-pane page featuring searchable verdict-filtered cases, employee reviewer sign-off, closing output & HMAC-SHA256 customer auto-reply webhook trigger, visual span trace waterfall Gantt chart, inline file evidence preview (PDF, image, CSV, JSON, text), real exports (Markdown, JSON, CSV/Excel, print-to-PDF), and Email share |
| `CaseAnalyticsStrip` | `src/components/CaseAnalyticsStrip.tsx` | Real-data visual analytics inside Case History: SVG verify-latency trend area chart, Chaos x Verdict Risk Heatmap matrix, and zero-drift cited Agent Pipeline diagram built directly from `TraceDetail.spans` |
| `ScenarioSidebarList` | `src/components/ScenarioSidebarList.tsx` | Inset rounded-square card inside the middle panel with search bar, wrapped category filter pills (`All`, `Chaos`, `S0`, `Idem`, `Inject`, `Ops`), hidden scrollbar, CSV/JSON import, grouped color-coded cards (click to enqueue), and reset DB button |
| `DatabaseConnectionsPanel` | `src/components/DatabaseConnectionsPanel.tsx` | Settings -> Databases manager for `sqlite-bundled`, `sqlite-file`, `rest`, `postgres`, `mysql`, `mongodb`, and `redis` with masked credentials, animated `Read-Only Safe Mode` switch, live connection testing, and discovered table/row badges |
| `IntegrationsPanel` | `src/components/IntegrationsPanel.tsx` | Settings -> Companies & SaaS view displaying isolated multi-company tenants (`finpay`, `cloudgrid`, `cartflow`), SHA-256 customer checksums, duplicate-charge invoice policy checks, and live Stripe/Zendesk/Shopify HTTPS connectors |
| `WebhooksSettingsPanel` | `src/components/WebhooksSettingsPanel.tsx` | Settings -> Webhooks manager for RFC 2104 HMAC-SHA256 signed callbacks (`VERIFIED`, `S0_BLOCKED`, `HITL_APPROVED`, `HITL_REJECTED`), animated enable switch, masked signing secret, and live `Send Test Ping` |
| `SecurityGuardPanel` | `src/components/SecurityGuardPanel.tsx` | Settings -> Security & Guard panel with fail-closed Kill Switch toggle, frozen tools list, live telemetry counters, Pre-Execution Gateway Tester (HMAC + Ed25519 permits), 15-probe offline Security Regression Suite runner, and Compliance JSON/MD export |
| `ReplyChannelsPanel` | `src/components/ReplyChannelsPanel.tsx` | Settings -> Webhooks & Channels in-UI masked credential manager for Zendesk, Intercom, Slack, and Email REST API |
| `CloudStoragePanel` | `src/components/CloudStoragePanel.tsx` | Settings -> Webhooks & Channels connector for AWS S3 / R2 / MinIO (pure-Rust SigV4) and Google Drive API v3 uploads |
| `SystemHealthPage` | `src/components/SystemHealthPage.tsx` | Real-time SSE (`EventSource`, zero polling) dashboard with SVG readiness donut ring, live guard bar chart, and 8-service status grid |
| `WorkflowsPage` | `src/components/WorkflowsPage.tsx` | Multi-domain custom workflows runner (Finance, DevOps, HR, Healthcare presets) with dynamic rule builder and `workflows.db` ledger |
| `ToolsExplorerPage` | `src/components/ToolsExplorerPage.tsx` | Searchable, filterable viewer of all 22 typed Rust tools with identity/guard badges and copyable JSON parameter schemas |
| `OpenUiChatPanel` | `src/components/OpenUiChatPanel.tsx` | Right-drawer Case Copilot Chat with quick case picker, tracked `conv_*` session IDs, and smooth `@openuidev/react-lang` visual rendering |
| `LiveRestPanel` | `src/components/LiveRestPanel.tsx` | Live HTTP/REST target adapter executing real `POST` action + independent `GET` read-back checks against staging APIs |
| `ProviderSetupPanel` | `src/components/ProviderSetupPanel.tsx` | Two-mode **Inventory <-> Select Family** nav, live `GET /models` discovery, `models.dev` enrichment, local CLI auto-detection, **Login with ChatGPT**, `localStorage` metadata persistence (`invariagate:provider-inventory`) |
| `ComposerModelPicker` | `src/components/ComposerModelPicker.tsx` | Top-header quick model picker (`Provider / Model v`) supporting downward/right-aligned popovers, `Search models`, `Recent` (with star toggle), Inventory-grouped models (CLI + API), and spring-animated sliding `None \| Thinking` toggle |
| `AnimatedSelect` | `src/components/AnimatedSelect.tsx` | Theme-matched rounded-square (`rounded-xl`/`rounded-2xl`) frosted glass dropdown with `framer-motion` spring open/close (`up` or `down`, `left` or `right`), replacing native OS `<select>` elements |
| `PipelineStrip` | `src/components/PipelineStrip.tsx` | Visualizes execution stages (`Propose -> Policy -> Execute -> Read-Back -> Verdict`) |
| `StateDiff` | `src/components/StateDiff.tsx` | Side-by-side `LLM Claimed` vs `Actual SQLite Read-Back` JSON diff viewer |
| `TerminalDrawer` | `src/components/TerminalDrawer.tsx` | Always-visible horizontal bottom dock bar with `Terminal`, `Spans`, `Traces`, and `Queue`, up to 3 parallel live `portable-pty` split panes, cross-platform shell picker, and the **Guarded AI Command Bar** (`terminal_guard.rs` risk pill + `sha256` receipt + `Run Live` / `Approve & Run`) |
| `ToastStack` | `src/components/Toast.tsx` | Animated notification stack for success, warning, error, and info feedback |
| `Tooltip` | `src/components/Tooltip.tsx` | Lightweight accessible hover tooltips |
| `invariaGateLibrary` | `src/lib/openui-invariagate.tsx` | `@openuidev/react-lang` custom component library (`ProofStack`, `VerdictBanner`, `PolicyRuleCard`, `StateComparisonCard`, `ReceiptCard`) rendering **only real LLM-generated `openui_lang`** |

---

## Strict Zero-Fake-UI Policy

1. **No hardcoded model lists:** Model dropdowns remain empty until a real API ping or CLI model discovery returns live model IDs.
2. **No pre-fed template OpenUI:** The `OpenUI Live` renderer displays only real `openui_lang` emitted by the connected LLM provider.
3. **No raw secret persistence:** Only masked secret hints (for example `nvap...9Cuy` or `user:****@host`) are exposed to the UI.
