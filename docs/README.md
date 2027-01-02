# InvariaGate Documentation Portal

Complete technical, architectural, operational, and user documentation for **InvariaGate** (zero-trust runtime verification and Anderson Reference Monitor for autonomous AI operations agents).

> **Note:** Original planning specifications remain preserved untouched inside [docs/plan/](plan/README.md). This portal documents the implemented production codebase end to end.

---

## Documentation Map

```mermaid
flowchart LR
  Root["docs/README.md"] --> Arch["architecture/"]
  Root --> Back["backend/"]
  Root --> Front["frontend/"]
  Root --> Obs["observability/"]
  Root --> Test["testing/"]
  Root --> Ops["operations/"]
  Root --> Guide["guides/"]
  Root --> Plan["plan/ (preserved specs)"]
```

### 1. Architecture (`docs/architecture/`)
- [SYSTEM-ARCHITECTURE.md](architecture/SYSTEM-ARCHITECTURE.md) - Full 3-layer system topology, trust boundaries, data flow, and sequence diagrams.
- [REFERENCE-MONITOR-AND-INVARIANTS.md](architecture/REFERENCE-MONITOR-AND-INVARIANTS.md) - Formal Anderson Reference Monitor model, policy evaluation math, compounding reliability formulas, and state machine.
- [CRYPTOGRAPHIC-LEDGER.md](architecture/CRYPTOGRAPHIC-LEDGER.md) - SHA-256 hash-chained `audit-ledger.jsonl` construction, tamper-detection proof, and verification algorithm.
- [CAPABILITY-AND-GAP-MATRIX.md](architecture/CAPABILITY-AND-GAP-MATRIX.md) - Honest comparison vs Datadog, NeMo Guardrails, LangSmith/Future AGI, and Postman, plus explicit MVP limitations.
- [HEADLESS-PROXY-AND-SDK.md](architecture/HEADLESS-PROXY-AND-SDK.md) - Headless HTTP sidecar (`POST /api/v1/verify-action`), zero-dependency TypeScript SDK (`sdk/`), and CI/CD reliability gate (`ci-gate.ts`).
- [OMEGA-VS-INVARIAGATE.md](architecture/OMEGA-VS-INVARIAGATE.md) - Honest side-by-side architecture comparison between Future AGI Omega and InvariaGate (runtime, crash recovery, memory, triggers, MCP, safety proofs, HITL, evals).
- [THREE-LANE-ROUTING.md](architecture/THREE-LANE-ROUTING.md) - Why InvariaGate sits in front of mailboxes, non-blocking Green / Amber / Red routing so queues never jam offline, and multi-tenant `LIVE INBOX` design.

### 2. Backend (`docs/backend/`)
- [RUST-CORE-REFERENCE.md](backend/RUST-CORE-REFERENCE.md) - Module-by-module guide to `src-tauri/src/`, Tauri IPC command registry, concurrency, and error model.
- [SQLITE-SCHEMA-AND-STATE.md](backend/SQLITE-SCHEMA-AND-STATE.md) - Entity-relationship diagram, table schemas, foreign-key trace lineage, and ground-truth read-back queries.
- [CHAOS-AND-FAULT-INJECTION.md](backend/CHAOS-AND-FAULT-INJECTION.md) - All fault modes (`502_HTML`, `SILENT_DROP`, `PARTIAL_MUTATION`, `STALE_VERSION`, `DUPLICATE_WRITE`) with Baseline vs InvariaGate comparisons.
- [PROVIDER-AND-CLI-DISCOVERY.md](backend/PROVIDER-AND-CLI-DISCOVERY.md) - `rig-core` typed tools, live `models.dev` enrichment, `detect_local_clis`, `codex login`, and command sanitization.
- [LIVE-REST-TARGET-ADAPTER.md](backend/LIVE-REST-TARGET-ADAPTER.md) - Live staging HTTP/REST action + independent `GET` read-back verification adapter.
- [DATABASE-CONNECTORS.md](backend/DATABASE-CONNECTORS.md) - Universal Database Connections (`sqlite-bundled`, `sqlite-file`, `rest`, `postgres`, `mysql`, `mongodb`, `redis`), credential masking, IPC commands, and honest driver scope.
- [AGENT-RUNTIME-AND-TOOLS.md](backend/AGENT-RUNTIME-AND-TOOLS.md) - Native Rust agent runtime, SHA-256 customer identity verification, 21 typed read/write SQL tools, allowlist protection, and `GET /api/v1/tools`.
- [TOOLS-CATALOG.md](backend/TOOLS-CATALOG.md) - Complete 21-tool catalog grouped by business workflow (Schema/Read, Policy-Gated Actions, Multi-Tenant, Terminal Guard, Security Gateway, Callbacks).
- [SECURITY-GATEWAY-AND-REGRESSION.md](backend/SECURITY-GATEWAY-AND-REGRESSION.md) - Fail-closed kill switch, sliding-window rate limiter, prompt-injection/SSRF/secret scanner, evidence gate, HMAC-SHA256 action permits, offline 15-probe red-team regression suite, and compliance export.
- [OMNICHANNEL-REPLY-AND-AUTO-RESUME.md](backend/OMNICHANNEL-REPLY-AND-AUTO-RESUME.md) - Direct Zendesk, Intercom, Slack, HTTPS email API, HMAC webhook, and `in_app` reply dispatch with grounded LLM polish, fact guard, and post-approval auto-resume.
- [WEBHOOKS-AND-TERMINAL-GUARD.md](backend/WEBHOOKS-AND-TERMINAL-GUARD.md) - RFC 2104 HMAC-SHA256 outbound webhooks, `terminal_guard.rs` command risk classifier, live PTY approval gate, and honest connector scope.
- [INBOUND-GATEWAY-AND-SOURCES.md](backend/INBOUND-GATEWAY-AND-SOURCES.md) - Multi-platform inbound webhook gateway (14 built-in normalizers + unlimited custom service slugs), `inbound_events.db`, and per-company `inbound_sources` manager.
- [AUTONOMOUS-WORKER-ORCHESTRATOR.md](backend/AUTONOMOUS-WORKER-ORCHESTRATOR.md) - Real multi-round streaming LLM worker loop (10 rounds, domain-agnostic for personal & business email, DevOps, HR, invoices), parallel subagents via `tokio::join!`, live MCP `tools/list` + `tools/call` with HITL pause, `inbox_list_recent`, `reply_list_channels`, `workflow_list_runs`, `reply_compose_and_dispatch`, and post-approval `P0` auto-resume.
- [MULTI-TENANT-AND-INTEGRATIONS.md](backend/MULTI-TENANT-AND-INTEGRATIONS.md) - Multi-company isolated SQLite schema (`finpay`, `cloudgrid`, `cartflow`), per-company credit caps, duplicate-charge detection, and live Stripe/Zendesk/Shopify HTTPS connectors.
- [MCP-MARKETPLACE-AND-COMPOSIO.md](backend/MCP-MARKETPLACE-AND-COMPOSIO.md) - `@composio/core` SDK integration, paginated sync for 1,000+ live Composio toolkits (incl. Gmail & Outlook), real MCP `stdio` JSON-RPC (`initialize`, `tools/list`, `tools/call`), Settings -> Providers sliding toggle, and HITL-guarded Worker tool calling.
- [CRON-SCHEDULER-AND-HEARTBEAT.md](backend/CRON-SCHEDULER-AND-HEARTBEAT.md) - Always-on Webhooks (PUSH) + Cron Pollers (PULL) + Heartbeat Engine (WATCH) backed by `scheduler.db`, 15s Tokio loop, SSE events, admin alerts, and 4 production-grade tests.
- [OMEGA-STUDIO-AND-OPENGROUND.md](backend/OMEGA-STUDIO-AND-OPENGROUND.md) - Bundled `@future-agi/omega` parallel sidecar (`--memory-store memory.sqlite`, `omega-server.log`, real `tools.ts`, byte-chunked SSE streaming, per-run & global memory), pure-Rust **TrajectDB** (`traject_db.rs`), **Agent Learning Kit `0.3.8`** (`score_trajectory.py` with `fi.alk.evals.evaluate`), opt-in redacted diagnostics (`diagnostics.rs`), 4 LLM-callable Future AGI tools, **OpenGround** A4 canvas (17 native OpenUI Lang components), and the unified **`Future AGI`** left-nav hub (`FutureAgiStackPanel.tsx`).

### 3. Frontend (`docs/frontend/`)
- [UI-ARCHITECTURE.md](frontend/UI-ARCHITECTURE.md) - Floating rounded-square 3-panel layout, browser-style right drawer tabs, smooth `rAF` drag-to-resize, and dual-theme Liquid Glass tokens.
- [COMPONENTS-GUIDE.md](frontend/COMPONENTS-GUIDE.md) - Component contracts for `QueueControlCenter`, `SecurityGuardPanel`, `DatabaseConnectionsPanel`, `IntegrationsPanel`, `WebhooksSettingsPanel`, `ProviderSetupPanel`, `ComposerModelPicker`, `AnimatedSelect`, `ScenarioSidebarList`, `TerminalDrawer`, `PipelineStrip`, `StateDiff`, and `OpenUI Live`.

### 4. Observability & Evaluation (`docs/observability/`)
- [FUTURE-AGI-TRACING.md](observability/FUTURE-AGI-TRACING.md) - `@traceai/fi-core` 5-span OpenTelemetry waterfall, `fi.span.kind` mappings, zero-OpenAI-key support, `.env` auto-loading, and PII redaction.
- [EVALS-AND-BENCHMARKS.md](observability/EVALS-AND-BENCHMARKS.md) - 20-scenario corpus, evaluation formulas, visual score chart, and Before -> After evidence.

### 5. Testing (`docs/testing/`)
- [TEST-STRATEGY-AND-COVERAGE.md](testing/TEST-STRATEGY-AND-COVERAGE.md) - Test pyramid covering Rust unit/E2E, Vitest unit tests, Playwright smoke specs, prompt-injection fixtures, and CI verification.

### 6. Operations & Security (`docs/operations/`)
- [DEPLOYMENT-AND-RELEASES.md](operations/DEPLOYMENT-AND-RELEASES.md) - Offline-first Docker-less setup, unsigned 6-target GitHub Actions release matrix, and Gatekeeper/SmartScreen instructions.
- [SECURITY-MODEL.md](operations/SECURITY-MODEL.md) - Zero-trust threat model, prompt-injection containment, secret redaction rules, and subprocess safety.

### 7. User & Operator Guide (`docs/guides/`)
- [USER-AND-OPERATOR-GUIDE.md](guides/USER-AND-OPERATOR-GUIDE.md) - Target users (engineers/SREs, not end customers), real enterprise use cases, operator workflow, and FAQ.
- [CUSTOM-DATASET-IMPORT.md](guides/CUSTOM-DATASET-IMPORT.md) - Importing custom CSV/JSON support ticket datasets into the Scenarios explorer.
