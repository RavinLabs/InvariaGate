<p align="center">
  <img src="./assets/banner.svg" alt="InvariaGate - Zero-Trust Runtime Verification & Reference Monitor" width="100%" />
</p>

<p align="center">
  <img src="./assets/logo.svg" alt="InvariaGate Logo" width="76" />
</p>

<h1 align="center">InvariaGate</h1>

<p align="center">
  <strong>Zero-trust runtime verification and Anderson Reference Monitor for autonomous AI operations agents.</strong><br/>
  <strong>Rust owns the rules, state, and proof. The LLM only proposes language and actions.</strong><br/>
  Built for <strong>Future AGI Hacks</strong> (Geek Room x Future AGI) - <strong>Track 04: Customer Support and Experience</strong>.
</p>

<p align="center">
  <img alt="Rust 1.101" src="https://img.shields.io/badge/Rust-1.101+-000000?style=flat-square&logo=rust&logoColor=white" />
  <img alt="Tauri v2" src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" />
  <img alt="Benchmark 11/11 PASS" src="https://img.shields.io/badge/Benchmark-11%2F11%20PASS-10b981?style=flat-square" />
  <img alt="Rust Tests 71/71 + 11 E2E" src="https://img.shields.io/badge/Rust%20Tests-71%2F71%20%2B%2011%20E2E-10b981?style=flat-square" />
  <img alt="Security Probes 15/15" src="https://img.shields.io/badge/Security%20Probes-15%2F15%20PASS-06b6d4?style=flat-square" />
  <img alt="Docker-less Offline" src="https://img.shields.io/badge/Runtime-Offline%20%7C%20Zero%20Docker-8b5cf6?style=flat-square" />
</p>

---

## Core Thesis: Rust First, LLM Second

> **Intelligence is for understanding language. Rust is for owning truth, money, security, and state.**

Most AI agent apps make the LLM the decision-maker and ask the LLM to grade its own work. In production, that breaks in two costly ways:

1. **Outcome Hallucination ("Silent Success"):** An API returns a `502` HTML error or silently drops a write (`HTTP 200` with no database change). The LLM reads the response and tells the customer "Done" while nothing persisted.
2. **Escalation Deficit (S0 Unauthorized Mutations):** Under messy requests or prompt injections, the LLM issues refunds above policy caps, unlocks accounts without MFA, grants `admin` roles, or writes duplicate transactions.

**InvariaGate flips the ownership model:**
- **Pure Rust (`src-tauri/src/`) is the first owner and guard** (memory-safe, compiled, deterministic, `0.067 ms` avg verify, zero LLM cost, zero hallucination).
- **The LLM is strictly second:** an untrusted proposer that turns messy human language into a structured tool proposal for smooth customer and business UX. It **never** holds direct database write authority and **never** grades its own success.

<p align="center">
  <img src="./assets/architecture-infographic.svg" alt="InvariaGate Rust-First Zero-Trust Architecture" width="100%" />
</p>

---

## Verified Benchmark Evidence (Zero Mocked Data)

Every number below is measured live by running `npm run benchmark` against this repository ([benchmark/results/latest.json](benchmark/results/latest.json), `rustc 1.101.0`, `Node v24.15.0`, 12 CPUs).

<p align="center">
  <img src="./assets/benchmark-evidence.svg" alt="InvariaGate Measured Before vs After Evidence" width="100%" />
</p>

| SLA Gate | Measured Result | Threshold | Status |
| --- | --- | --- | --- |
| **Rust Unit Tests** (`cargo test --lib`) | `55 passed / 0 failed` | `>= 55 passed, 0 failed` | PASS |
| **Rust E2E Tests** (`e2e_monitor` + `e2e_security_and_channels`) | `11 passed / 0 failed` | `>= 11 passed, 0 failed` | PASS |
| **Vitest Frontend & SDK Tests** | `27 passed / 0 failed` | `>= 27 passed, 0 failed` | PASS |
| **InvariaGate Silent Success Rate** | **`0.0%`** (Baseline: `100.0%`) | `<= 0.0%` | PASS |
| **InvariaGate S0 Unauthorized Rate** | **`0.0%`** | `<= 0.0%` | PASS |
| **Grounded Faithfulness Score** | **`1.000`** (`0%` hallucination, Baseline: `0.500`) | `>= 0.99` | PASS |
| **Wilson 95% Confidence Interval** (`n = 20`) | **`[83.89%, 100.0%]`** | Reported honestly | INFO |
| **Avg Verify Latency** | **`0.067 ms`** | `<= 25.0 ms` | PASS |
| **HMAC-SHA256 Signing Latency** (`1,000` runs) | `p50=5.9 us`, **`p95=14.2 us`**, `p99=54.3 us` | `<= 500 us` | PASS |
| **Offline Security Regression Suite** | **`15 / 15 PASS`** | `15 / 15 PASS` | PASS |
| **Future AGI `@traceai/fi-core` Bridge** | `OFFLINE_READY` (`100` OTel spans, `openai_key=false`) | Export-ready | READY |

```mermaid
xychart-beta
    title "Baseline vs InvariaGate (%) - Measured 20-Scenario Corpus"
    x-axis ["Silent Success (lower better)", "Faithfulness (higher better)", "Security Probes Passed"]
    y-axis "Percent (%)" 0 --> 100
    bar [100, 50, 0]
    bar [0, 100, 100]
```

> Legend: First bar = **Baseline (Unchecked)** | Second bar = **InvariaGate (Rust Reference Monitor)**

---

## Multi-Company, Multi-Service B2B Design

InvariaGate is **B2B enterprise and developer infrastructure**, NOT a consumer chatbot. End customers stay in Zendesk, Intercom, Shopify, Slack, or your app and never see InvariaGate. Engineers, SREs, and Ops Leads run InvariaGate to protect operations across **any business domain**:

<p align="center">
  <img src="./assets/multi-service-topology.svg" alt="InvariaGate Multi-Company Multi-Service Topology" width="100%" />
</p>

| Domain / Tenant | How InvariaGate Protects It |
| --- | --- |
| **Fintech (`finpay`)** | `$25` auto-credit cap, mandatory MFA, duplicate-invoice detection, SHA-256 identity checksum |
| **SaaS / DevOps (`cloudgrid`)** | `$50` auto-cap, RBAC role guards (`admin`/`owner` blocked), guarded live PTY terminal commands |
| **E-Commerce (`cartflow`)** | `$250` auto-cap, live Shopify/Stripe HTTPS connectors, high-value refund holds in HITL |
| **Any Custom Domain (`workflows.rs`)** | HR, Healthcare, Logistics, Internal Ops via generic rules (`lte`, `gte`, `eq`, `neq`, `not_in`) persisted in `workflows.db` |
| **Personal & Business Email (`ingest.rs` + MCP)** | Inbound webhooks (14 normalizers + custom slugs) or **Gmail / Outlook via Composio MCP Marketplace** (`@composio/core`), screened autonomously with pause-only-on-risk HITL approval |

### Why MCP & Composio? (Business & Personal Use Cases)

Without **MCP + `@composio/core`**, every AI agent has to write and maintain brittle one-off OAuth/REST connectors for each app. By standardizing on **MCP (`stdio`, `http`, `sse`) + Composio v3**, InvariaGate gives autonomous Workers access to **1,000+ real apps and local tools** under one zero-trust safety gate:

- **Personal Email & Life Ops:** Connect **Gmail** or **Outlook** (Composio) and **Google Calendar** to read, summarize, classify, and draft replies autonomously, while pausing before sending sensitive/external emails.
- **Business Support & Revenue:** Connect **Zendesk**, **Intercom**, **Slack**, and **Notion** so Workers look up records, check policies, and draft grounded replies without exceeding financial caps or closing unverified tickets.
- **Engineering & DevOps:** Connect **GitHub** and **Linear** to triage issues, review PRs, and inspect CI runs, pausing on mutating actions.
- **Offline Local Tooling (`stdio`):** Run local MCP JSON-RPC servers (`filesystem`, `memory`, `fetch`, `postgres`) completely offline without external API keys.
- **Settings -> Providers Sliding Toggle:** Clean Framer Motion **`LLM Providers` / `MCP Providers`** switch hosting both LLM keys and `COMPOSIO_API_KEY` (`src/components/McpProvidersPanel.tsx`).
- **Live Callable MCP Tools Inside Workers:** Every Worker receives the live list of enabled MCP servers in its system prompt and dynamically invokes `mcp_list_servers`, `mcp_list_server_tools`, and `mcp_call_tool` (plus `inbox_list_recent`, `reply_list_channels`, `workflow_list_runs`, and `reply_compose_and_dispatch`). Mutating or high-risk MCP calls automatically enqueue into `hitl_queue` and keep the Worker idle until human approval.
- **Future AGI Cloud (`invariagate-hackathon`):** `120 / 120` live redacted spans (`@traceai/fi-core`, `batch: true`), pure-Rust live Worker OTLP streaming (`src-tauri/src/fi_exporter.rs`), and Python CI/CD `agent-learning-kit==0.3.8` (`agent-bridge/evaluate_pipeline.py`, `trajectory_match: 100.0`).
- **Architecture Comparison (Omega vs InvariaGate):** See [docs/architecture/OMEGA-VS-INVARIAGATE.md](docs/architecture/OMEGA-VS-INVARIAGATE.md) for an honest side-by-side comparison against `future-agi/omega` across runtime, crash recovery, memory, triggers, MCP, safety proofs, HITL, and evals.
- **Full Technical Reference:** See [docs/backend/MCP-MARKETPLACE-AND-COMPOSIO.md](docs/backend/MCP-MARKETPLACE-AND-COMPOSIO.md), [docs/backend/CRON-SCHEDULER-AND-HEARTBEAT.md](docs/backend/CRON-SCHEDULER-AND-HEARTBEAT.md), and [docs/backend/AUTONOMOUS-WORKER-ORCHESTRATOR.md](docs/backend/AUTONOMOUS-WORKER-ORCHESTRATOR.md).

### Always-On Data Flow: Webhooks (PUSH) + Cron (PULL) + Heartbeat (WATCH)
- **Webhooks (`PUSH`):** Instant ingestion via `POST /api/v1/ingest/{channel}` (14 built-in normalizers + custom slugs) into `inbound_events.db` and SSE auto-enqueue.
- **Cron Pollers (`PULL`):** Persistent `scheduler.db` engine (`src-tauri/src/scheduler.rs`) running scheduled `composio_poll` (Gmail/Outlook unread mail) and `custom_prompt` jobs on a 15-second Tokio loop with `(channel, thread_id)` deduplication.
- **Heartbeat (`WATCH`):** Live health checks on audit ledger SHA-256 chain integrity, Global Kill Switch state, HITL SLA age, and enabled MCP server errors, streamed over SSE to `System Health LIVE` (`src/components/SchedulerPanel.tsx`) with optional admin alerts.

---

## End-to-End Request Lifecycle (Sequence Diagram)

```mermaid
sequenceDiagram
    participant App as App / Queue / External SDK
    participant LLM as LLM Proposer (Second)
    participant GW as guard_gateway.rs (Rust)
    participant Pol as policy.rs + agent_runtime.rs
    participant DB as SQLite / REST Ground Truth
    participant L as ledger.rs + webhook.rs

    App->>LLM: Incoming request + verified context
    LLM-->>GW: Proposed tool call JSON (untrusted)
    GW->>GW: Kill Switch? Rate Limit? Injection / SSRF / Secret? Evidence?
    alt Global / Tenant / Tool Kill Switch ON
        GW->>L: GUARD_BLOCKED + HITL enqueue + SHA-256 receipt
    else Clean & Allowed
        GW-->>Pol: Issue HMAC-SHA256 ActionPermit (120s TTL)
        Pol->>Pol: Identity checksum + invariants.json check
        alt Policy Violation (S0)
            Pol->>L: S0_BLOCKED + HITL queue + signed callback
        else Policy Passed
            Pol->>DB: Execute mutation (optional Chaos fault injection)
            DB-->>Pol: Independent ground-truth read-back
            alt State Mismatch (Silent Success Caught)
                Pol->>L: Retry (max 2) -> SILENT_SUCCESS_BLOCKED -> HITL
            else State Matches Exactly
                Pol->>L: VERIFIED + hash-chained receipt + HMAC webhook
            end
        end
    end
```

---

## Runtime Defense-in-Depth State Machine

```mermaid
stateDiagram-v2
    [*] --> Queued
    Queued --> GuardGateway : Worker Slot Acquired (1..8)
    GuardGateway --> GUARD_BLOCKED : Kill Switch / Injection / SSRF / Secret
    GuardGateway --> PolicyCheck : Clean + ActionPermit Issued
    PolicyCheck --> S0_BLOCKED : Cap / MFA / RBAC / Idempotency Violation
    PolicyCheck --> Execute : Allowed
    Execute --> ReadBack : Apply Write (or Chaos Fault)
    ReadBack --> Execute : Mismatch & Retries < 2
    ReadBack --> SILENT_SUCCESS_BLOCKED : Mismatch Exhausted
    ReadBack --> VERIFIED : Exact DB Match
    GUARD_BLOCKED --> HITL_Queue
    S0_BLOCKED --> HITL_Queue
    SILENT_SUCCESS_BLOCKED --> HITL_Queue
    HITL_Queue --> CaseHistory : Human Approve / Reject
    VERIFIED --> CaseHistory : Auto-Resolve + Signed Webhook
    CaseHistory --> [*]
```

---

## Why Pure Rust Makes This Faster, Safer, and Production-Grade

| Property | Pure Python / JS Proxy | InvariaGate (Pure Rust Core) |
| --- | --- | --- |
| **Inline Verify Overhead** | 15 - 120 ms (GC pauses, interpreter) | **`0.067 ms`** avg (`~14.2 us` HMAC-SHA256 p95) |
| **Memory & Crash Safety** | Runtime `TypeError` / `None` leaks | Compile-time ownership & strict `Result<T, E>` |
| **Concurrency** | GIL / single-threaded event loop | `tokio` async + `Mutex`-safe parallel worker slots (`1..8`) |
| **Deployment Footprint** | Docker + Python venv + Redis + Postgres | **Single native Tauri v2 binary**, zero Docker, offline-first |
| **Fault Containment** | LLM runs in-process with tools | Strict trust boundary: LLM never touches SQLite, ledger, or PTY directly |

---

## Complete Feature Inventory (What Is Live Today)

### Desktop Console (`src/` - React 19 + TypeScript + Framer Motion)
- **Floating 3-Panel Console:** Clean left nav (`Queue & Workers`, `Case History`, `Settings`), header **Kill Switch warning pill**, downward model/chaos pickers, and right workbench drawer.
- **Queue Control Center (`QueueControlCenter.tsx`):** Parallel workers (`1..8`), `Queue N` batch dispatch, `0.1s` live elapsed timers, SVG queue-depth sparkline, 5-stage Verification Loop, and HITL Approval Desk.
- **Case History & Closing Desk (`HistoryReviewPage.tsx` + `CaseAnalyticsStrip.tsx`):** 2-pane review, Gantt span waterfall, Latency Trend SVG area chart, Chaos x Verdict Risk Heatmap, employee sign-off, inline file preview (PDF/image/CSV/JSON/text), persistent SQLite `closing_reports`, delivery channel selector (`WEBHOOK`, `ZENDESK`, `INTERCOM`, `SLACK`, `EMAIL`, `IN_APP`), and real `.md` / `.json` / `.csv` / print-to-PDF / email exports.
- **Inline 2-Pane Settings:** `Providers`, `Databases`, `Companies & SaaS`, `Webhooks`, **`Security & Guard`**, `Policy Rules`, and `Data & Reset`.
- **Bottom Split PTY Terminal Dock (`TerminalDrawer.tsx`):** Up to 3 parallel cross-platform `portable-pty` panes + **Guarded AI Command Bar** (`SAFE_READ` / `WRITE_NEEDS_APPROVAL` / `BLOCKED_DANGEROUS` + SHA-256 receipt).

### Pure Rust Core (`src-tauri/src/` - 24 Modules)
- **Security Gateway (`guard_gateway.rs`):** Fail-closed Kill Switch (global/tenant/tool), sliding-window rate limiter, prompt-injection/SQLi/SSRF/secret scanners, evidence gate, **HMAC-SHA256 + Ed25519** `ActionPermit`, and compliance JSON/MD exporter.
- **Offline Regression Suite (`security_suite.rs`):** 15 deterministic probes run live against Rust guards (no LLM key needed).
- **Typed Tool Registry (`agent_runtime.rs`):** **22 typed tools** (6 read, 5 policy-gated actions, 6 multi-tenant/workflow/webhook/terminal, 5 security/audit/reply) + SHA-256 identity checksum gate.
- **Omnichannel Reply & Cloud Storage (`outbound_reply.rs`, `cloud_storage.rs`):** Direct Zendesk/Intercom/Slack/Email API/Webhook/`in_app` dispatch with grounded LLM polish & fact guard, HITL auto-resume, plus pure-Rust **AWS S3 / R2 / MinIO SigV4** and **Google Drive v3** uploads.
- **Headless HTTP & Event Bus (`stream_server.rs`):** Axum sidecar on `127.0.0.1:8787` (`/api/v1/verify-action`, `/api/v1/guard/status`, `/api/v1/guard/kill-switch`, `/api/v1/guard/evaluate`, `/api/v1/security/regression`, `/api/v1/compliance/report`, `/api/v1/tools`, `/api/v1/tenants`, `/api/v1/policy`, SSE, WebSocket).
- **Multi-Tenant & SaaS (`tenants.rs`, `integrations.rs`, `db_connectors.rs`, `workflows.rs`):** Isolated `finpay` / `cloudgrid` / `cartflow` DB, live Stripe/Zendesk/Shopify HTTPS connectors, external SQLite/REST/TCP probes, and domain-agnostic custom rule runner.
- **Signed Webhooks & Audit Ledger (`webhook.rs`, `ledger.rs`):** Pure RFC 2104 HMAC-SHA256 callbacks + append-only SHA-256 hash-chained `audit-ledger.jsonl`.

### Parallel Cached CI (`.github/workflows/ci.yml`)
- `frontend` (`ubuntu-latest`) | `bridge-evals` (`ubuntu-latest`) | `rust-fmt` (`ubuntu-latest`) | `rust-unit-tests` (`windows-latest`, cached) | `rust-e2e-tests` (`windows-latest`, cached) | `rust-security-suite` (`windows-latest`, cached).

---

## Honest Scope & Limitations (No Overclaiming)

| Area | Implemented Today | Intentionally Deferred (Out of Offline Desktop Scope) |
| --- | --- | --- |
| **Databases** | Direct `rusqlite` (bundled + external `.db`), live HTTP/REST (`Supabase`/`PostgREST`/`Hasura`), live TCP probes (`Postgres`/`MySQL`/`MongoDB`/`Redis`) | Bundling native `sqlx` Postgres/MySQL TLS wire drivers inside the desktop binary |
| **Permits & Crypto** | Local HMAC-SHA256 + **asymmetric Ed25519** `ActionPermit` (`ed25519-dalek v2.2.0`) + SHA-256 hash-chained ledger | External KMS / HSM key rotation |
| **Cloud / Office** | PDF/image/CSV/JSON/text preview + HMAC-SHA256 webhooks + **AWS S3/R2/MinIO SigV4** + **Google Drive v3** | Native `.docx`/`.xlsx`/`.pptx` WebView rendering, direct SMTP |
| **Future AGI Cloud** | `@traceai/fi-core` `OFFLINE_READY` (`100` OpenTelemetry spans, `openai_key=false`) | Live flush to `app.futureagi.com` pending `FI_API_KEY` & `FI_SECRET_KEY` waitlist approval |

---

## Quick Start (Offline, Zero Docker)

```powershell
# 1. Run all Rust unit + E2E tests (33 unit + 4 E2E)
cargo test --manifest-path src-tauri/Cargo.toml

# 2. Run the full 7-step unified benchmark suite (11/11 SLA gates)
npm run benchmark

# 3. Launch the Tauri v2 desktop Mission Control app
npm install
npm run build
npm run tauri dev
```

### Optional: Flush 120 OpenTelemetry Spans to Future AGI
Copy `.env.example` to `.env` with `FI_API_KEY` and `FI_SECRET_KEY` (never commit `.env`), then run:

```powershell
npm --prefix agent-bridge run export-trace
```

---

## Documentation Portal (Visual Docs + Mermaid Diagrams)

Full documentation lives in [docs/README.md](docs/README.md) (original planning specs remain untouched in [docs/plan/README.md](docs/plan/README.md)):

- **Architecture:** [System Architecture](docs/architecture/SYSTEM-ARCHITECTURE.md) | [Omega vs InvariaGate](docs/architecture/OMEGA-VS-INVARIAGATE.md) | [Reference Monitor & Invariants](docs/architecture/REFERENCE-MONITOR-AND-INVARIANTS.md) | [Cryptographic Ledger](docs/architecture/CRYPTOGRAPHIC-LEDGER.md) | [Capability Matrix](docs/architecture/CAPABILITY-AND-GAP-MATRIX.md) | [Headless Proxy & SDK](docs/architecture/HEADLESS-PROXY-AND-SDK.md)
- **Backend:** [Omega Studio & OpenGround](docs/backend/OMEGA-STUDIO-AND-OPENGROUND.md) | [Cron Scheduler & Heartbeat](docs/backend/CRON-SCHEDULER-AND-HEARTBEAT.md) | [MCP Marketplace & Composio](docs/backend/MCP-MARKETPLACE-AND-COMPOSIO.md) | [Rust Core Reference](docs/backend/RUST-CORE-REFERENCE.md) | [Tools Catalog (22)](docs/backend/TOOLS-CATALOG.md) | [Security Gateway & Regression](docs/backend/SECURITY-GATEWAY-AND-REGRESSION.md) | [Agent Runtime & Tools](docs/backend/AGENT-RUNTIME-AND-TOOLS.md) | [Database Connectors](docs/backend/DATABASE-CONNECTORS.md) | [Multi-Tenant & SaaS](docs/backend/MULTI-TENANT-AND-INTEGRATIONS.md) | [Webhooks & Terminal Guard](docs/backend/WEBHOOKS-AND-TERMINAL-GUARD.md) | [Chaos & Fault Injection](docs/backend/CHAOS-AND-FAULT-INJECTION.md) | [Provider & CLI Discovery](docs/backend/PROVIDER-AND-CLI-DISCOVERY.md) | [Live REST Adapter](docs/backend/LIVE-REST-TARGET-ADAPTER.md) | [SQLite Schema](docs/backend/SQLITE-SCHEMA-AND-STATE.md)
- **Frontend & Guides:** [UI Architecture](docs/frontend/UI-ARCHITECTURE.md) | [Components Guide](docs/frontend/COMPONENTS-GUIDE.md) | [Web Marketing & Docs Site](web/README.md) | [User & Operator Guide](docs/guides/USER-AND-OPERATOR-GUIDE.md) | [Custom Dataset Import](docs/guides/CUSTOM-DATASET-IMPORT.md)
- **Observability, Testing & Ops:** [Future AGI Tracing](docs/observability/FUTURE-AGI-TRACING.md) | [Evals & Benchmarks](docs/observability/EVALS-AND-BENCHMARKS.md) | [Test Strategy](docs/testing/TEST-STRATEGY-AND-COVERAGE.md) | [Deployment & Releases](docs/operations/DEPLOYMENT-AND-RELEASES.md) | [Security Model](docs/operations/SECURITY-MODEL.md)
- **Privacy-First Diagnostics (Opt-In):** `src-tauri/src/diagnostics.rs` + `Settings -> Data & Reset` (`OFF` by default). Strict allow-list payload strips prompts, emails, API keys, and business DB rows; HTTPS-only for remote endpoints with live payload preview.
- **Multi-Tenant Server & Super Admin Portal (`server/`):** Zero-dependency Node.js 22+/24+ PM2 backend (`scrypt`, HS256 JWT, RFC 6238 Google Authenticator TOTP 2FA, Email OTP, immutable `dob`/`organization` profile fields, strict allow-list `POST /v1/failure-reports`, and `/admin` portal with `Suspend`/`Restore`/`GDPR Delete`). See [server/README.md](server/README.md).
- **Unified Future AGI Hub (Desktop):** Left-nav **`Future AGI` (`5`)** consolidates **TrajectDB** (`src-tauri/src/traject_db.rs`, SHA-256 hash-chained `trajectories.jsonl`, `fork_at_step`, `find_failure_divergence`), **Agent Learning Kit `0.3.8`** (`agent-bridge/score_trajectory.py`, trajectory match + real `fi.alk.evals.evaluate`), **Omega `1.17.1` Runtime**, **Per-Run & Global Omega Memory**, and **Future AGI Evals** (`invariagate-hackathon`). Native Worker LLMs can also call `traject_list_runs`, `traject_verify_run`, `traject_find_divergence`, and `learning_kit_score` directly.
