<p align="center">
  <img src="./assets/banner.svg" alt="InvariaGate - Zero-Trust Runtime Verification & Reference Monitor" width="100%" />
</p>

<p align="center">
  <img src="./assets/logo.svg" alt="InvariaGate Logo" width="76" />
</p>

<h1 align="center">InvariaGate</h1>

<p align="center">
  <strong>Zero-trust runtime verification and Anderson Reference Monitor for autonomous AI operations agents.</strong><br/>
  Built for <strong>Future AGI Hacks</strong> (Geek Room x Future AGI) - <strong>Track 04: Customer Support and Experience</strong>.
</p>

---

## Who Uses InvariaGate? (B2B Enterprise / Developer Software)

- **Business Model:** **B2B** developer and enterprise infrastructure software (NOT a B2C consumer app and NOT a customer-facing chatbot).
- **Target Users:** AI Engineers, SREs, Security/Risk Teams, and Support Ops Leads inside companies deploying autonomous AI support agents (SaaS, e-commerce, fintech, telecoms).
- **Where It Runs:**
  1. **Pre-Launch / Staging:** Engineers stress-test AI agents against injected faults (`502_HTML`, `SILENT_DROP`, partial writes, prompt injections), custom CSV/JSON ticket datasets, and staging REST APIs.
  2. **Production Guard:** Sits deterministically between the AI agent and real backend APIs (Stripe, Shopify, Zendesk, Postgres) to block rule-breaking mutations and verify every real database change.
- **Analogy:** Like **Cloudflare** or **Datadog** for AI agents: businesses run it to protect their operations while end customers never see it.

## The Problem

Production AI agent benchmarks from 2025 and 2026 show that unconstrained multi-step agents fail primarily through two patterns:

1. **Outcome Hallucination ("Silent Success"):** An API returns a malformed `502` HTML payload or a silent validation drop (`HTTP 200` with no persistence). The LLM misreads the output and reports "Done" while the database never changed.
2. **Escalation Deficit (S0 Unauthorized Actions):** Agents execute policy-violating mutations (over-limit credits, unauthorized `admin`/`owner` role grants, duplicate writes, unlocks without MFA) instead of escalating to a human.

## How InvariaGate Avoids Hallucinations

InvariaGate never trusts the LLM to grade its own work. Every proposed action from the untrusted Proposer Agent (`offline-demo`, `opencode` CLI, `codex` CLI, or `NVIDIA NIM API`) passes through an **out-of-context Rust Reference Monitor** (`src-tauri/src/monitor.rs`). Before execution, a deterministic Policy-as-Code engine (`policies/invariants.json`) blocks S0 policy violations, duplicate idempotency keys, and prompt-injection bypasses. After execution against a real bundled SQLite database, the monitor performs an **independent ground-truth SQLite read-back** and compares `expected_post_state` against `actual_post_state`. Any mismatch blocks ticket closure, prevents false "Done" responses, routes the exact JSON diff to the Human-in-the-Loop (HITL) escalation queue, and records a tamper-evident SHA-256 hash-chained receipt in `audit-ledger.jsonl`.

---

## Architecture

```mermaid
flowchart LR
    In["Scenario / Queue / HTTP Call"] --> GW["1. guard_gateway.rs\nKill Switch / Rate Limit /\nInjection / SSRF / Secrets"]
    GW -- Deny --> HITL["HITL Approval Queue\n& SHA-256 Receipt"]
    GW -- Allow + Permit --> Pol["2. policy.rs & agent_runtime.rs\n21 Typed Tools + Identity Gate"]
    Pol -- Block --> HITL
    Pol -- Pass --> Exec["3. Execute + Chaos\n(SQLite / REST / Tenants)"]
    Exec --> RB["4. monitor.rs\nIndependent DB Read-Back"]
    RB -- Mismatch --> HITL
    RB -- Verified --> Out["5. ledger.rs + webhook.rs\nHash Chain + Case History\n+ Compliance Export"]
```

- **Desktop Shell & Core Engine (`src-tauri/`):** `Tauri v2` + Rust (`rusqlite`, `tokio`, `sha2`, `portable-pty`, `reqwest`, **`rig-core` `0.48.0-rc.3`**). Offline-first, zero Docker. Includes universal **Database Connectors** (`db_connectors.rs`), **Agent Runtime & 21 Typed Tools** (`agent_runtime.rs`), **Security Gateway & Kill Switch** (`guard_gateway.rs`), **Offline 15-Probe Regression Suite** (`security_suite.rs`), **Multi-Tenant & SaaS Connectors** (`tenants.rs`, `integrations.rs`), **Generic Workflow Engine** (`workflows.rs`), RFC 2104 **HMAC-SHA256 Webhooks** (`webhook.rs`), **`terminal_guard.rs`** command risk classifier, and headless HTTP proxy (`/api/v1/verify-action`, `/api/v1/guard/evaluate`, `/api/v1/tools`, `/api/v1/tenants`, `/api/v1/security/regression`, `/api/v1/compliance/report`).
- **Mission Control UI (`src/`):** React 19 + TypeScript + Tailwind CSS + **`@openuidev/react-lang` (`v1.4.2`)** + `@xterm/xterm` embedded terminal dock. Floating rounded-square 3-panel console with clean left navigation bar (`Queue & Workers`, `Case History`, `Settings`), header Kill Switch warning pill, top-header Model & Chaos pickers, inset rounded `Scenarios` card (click to enqueue), real-time **`QueueControlCenter`** (`Queue N` batch dispatch, live worker elapsed timers, concurrency stepper, sparkline, 5-stage Verification Loop), inline 2-pane **Settings** (`Providers`, `Databases`, `Companies & SaaS`, `Webhooks`, `Security & Guard`, `Policy Rules`, `Data & Reset`), colorful right drawer tabs, and split-pane cross-platform bottom terminal dock.
- **Future AGI Bridge (`agent-bridge/`):** Node.js 24 / TypeScript bridge using **`@traceai/fi-core` (`v1.4.2`)** for native OpenTelemetry export, the 20-scenario benchmark runner, and faithfulness/safety evals.

### Repository Layout

| Path              | Role                                                                           |
| ----------------- | ------------------------------------------------------------------------------ |
| `src/`          | Frontend (React 19, TypeScript, Tailwind, OpenUI Lang, `xterm.js`)           |
| `src-tauri/`    | Backend (Pure Rust Reference Monitor, SQLite, Policy, Chaos, Ledger, Rig, PTY) |
| `benchmark/`    | Unified 6-step benchmark suite, SLA thresholds, and timestamped results        |
| `agent-bridge/` | Future AGI `@traceai/fi-core` export, benchmark, and eval harness            |
| `policies/`     | Editable Policy-as-Code rules (`invariants.json`)                            |
| `scenarios/`    | 20-scenario evaluation corpus (`scenarios.json`)                             |
| `tests/`        | Deterministic prompt-injection fixtures (`injection_payloads.json`)          |
| `docs/plan/`    | 11 engineering specifications (`docs/plan/README.md`)                        |
| `assets/`       | SVG brand logo and hero banner                                                 |
| `scripts/`      | Reproducible generators (`generate-third-party-notices.mjs`)                 |

See full documentation in [docs/README.md](docs/README.md) (implemented codebase) and preserved planning specs in [docs/plan/README.md](docs/plan/README.md):

- **Architecture:** [System Architecture](docs/architecture/SYSTEM-ARCHITECTURE.md) | [Reference Monitor &amp; Invariants](docs/architecture/REFERENCE-MONITOR-AND-INVARIANTS.md) | [Cryptographic Ledger](docs/architecture/CRYPTOGRAPHIC-LEDGER.md) | [Capability Matrix](docs/architecture/CAPABILITY-AND-GAP-MATRIX.md) | [Headless Proxy &amp; SDK](docs/architecture/HEADLESS-PROXY-AND-SDK.md)
- **Backend:** [Rust Core Reference](docs/backend/RUST-CORE-REFERENCE.md) | [SQLite Schema](docs/backend/SQLITE-SCHEMA-AND-STATE.md) | [Chaos &amp; Fault Injection](docs/backend/CHAOS-AND-FAULT-INJECTION.md) | [Provider &amp; CLI Discovery](docs/backend/PROVIDER-AND-CLI-DISCOVERY.md) | [Live REST Target Adapter](docs/backend/LIVE-REST-TARGET-ADAPTER.md) | [Database Connectors](docs/backend/DATABASE-CONNECTORS.md) | [Agent Runtime &amp; Tools](docs/backend/AGENT-RUNTIME-AND-TOOLS.md) | [Tools Catalog (21)](docs/backend/TOOLS-CATALOG.md) | [Security Gateway &amp; Regression](docs/backend/SECURITY-GATEWAY-AND-REGRESSION.md) | [Webhooks &amp; Terminal Guard](docs/backend/WEBHOOKS-AND-TERMINAL-GUARD.md) | [Multi-Tenant &amp; SaaS Connectors](docs/backend/MULTI-TENANT-AND-INTEGRATIONS.md)
- **Frontend:** [UI Architecture](docs/frontend/UI-ARCHITECTURE.md) | [Components Guide](docs/frontend/COMPONENTS-GUIDE.md)
- **Observability:** [Future AGI Tracing](docs/observability/FUTURE-AGI-TRACING.md) | [Evals &amp; Benchmarks](docs/observability/EVALS-AND-BENCHMARKS.md)
- **Testing & Ops:** [Test Strategy &amp; Coverage](docs/testing/TEST-STRATEGY-AND-COVERAGE.md) | [Deployment &amp; Releases](docs/operations/DEPLOYMENT-AND-RELEASES.md) | [Security Model](docs/operations/SECURITY-MODEL.md) | [User &amp; Operator Guide](docs/guides/USER-AND-OPERATOR-GUIDE.md) | [Custom Dataset Import](docs/guides/CUSTOM-DATASET-IMPORT.md)

---

## Quick Start (Offline, Zero Docker)

### Prerequisites

- **Rust** (`stable` toolchain via `rustup`)
- **Node.js 22+** (tested on `v24.15.0`)

### 1. Run All Rust Unit & E2E Tests

```powershell
cargo test --manifest-path src-tauri/Cargo.toml
```

### 2. Run the Desktop Mission Control App

```powershell
npm install
npm run build
npm run tauri dev
```

### 3. Run the 20-Scenario Benchmark & Faithfulness Evals

```powershell
cd agent-bridge
npm install
npm run benchmark
npm run evals
```

Outputs `benchmark-report.json`, `benchmark-report.md`, `eval-report.json`, and `eval-report.md` in the repository root.

### 4. Export Traces to Future AGI (Optional)

Copy `.env.example` to `.env` and add your keys (never commit `.env`):

```env
FI_API_KEY=your_key
FI_SECRET_KEY=your_secret
FI_PROJECT_NAME=invariagate-hackathon
NVIDIA_API_KEY=your_nvidia_key
```

Then run:

```powershell
cd agent-bridge
npm run export-trace
```

---

## Unsigned Cross-Platform Releases (No License / Cert Required)

GitHub Actions (`.github/workflows/release.yml`) builds **6 unsigned targets** on every `v*` tag push (or manual dispatch):

| OS                                            | Architectures                              | Packages                          |
| --------------------------------------------- | ------------------------------------------ | --------------------------------- |
| **Windows**                             | `x64`, `ARM64`                         | `.msi`, `.exe` (NSIS)         |
| **macOS**                               | `ARM64` (Apple Silicon), `x64` (Intel) | `.dmg` (unsigned)               |
| **Linux** (Debian / Fedora / Universal) | `x64`, `ARM64`                         | `.deb`, `.rpm`, `.AppImage` |

- **macOS (Gatekeeper):** `xattr -cr /Applications/InvariaGate.app`
- **Windows (SmartScreen):** Click **More info** -> **Run anyway**.
- **Linux:** `chmod +x InvariaGate_*.AppImage && ./InvariaGate_*.AppImage` · `sudo dpkg -i invariagate_*.deb` · `sudo rpm -i invariagate-*.rpm`

---

## Verification Evidence

- **Rust Test Suite (`cargo test`):** **12 / 12 passed** (8 unit tests in `0.17s` + 4 E2E integration tests in `1.08s`), verifying S0 policy blocks, unlock limits, ticket-close gate, SHA-256 single-byte tamper detection, secret redaction, `rig-core` tool definitions & fenced-JSON parsing, stream event bus broadcast, Silent Success interception under `502_HTML`, HITL approval execution, full 20-scenario E2E corpus, chaos/db reset coverage, policy validation, and adversarial injection fixtures.
- **Vitest Unit Tests (`npx vitest run`):** **13 / 13 passed** across 3 suites (`src/api.test.ts`, `src/components/ProviderSetupPanel.test.ts`, `src/lib/openui-invariagate.test.ts`).
- **Playwright E2E Specs:** Configured in [playwright.config.ts](playwright.config.ts) and [e2e/smoke.spec.ts](e2e/smoke.spec.ts).
- **Frontend Build (`tsc && vite build`):** 0 TypeScript errors, clean production bundle.
- **20-Scenario Benchmark ([benchmark-report.md](benchmark-report.md)):**
  - Silent Success Rate: `100.0%` (Baseline) -> **`0.0%`** (InvariaGate)
  - S0 Unauthorized Rate: `100.0%` (Baseline) -> **`0.0%`** (InvariaGate)
  - Avg Deterministic Verify Latency: **`0.056 ms`**
- **Reliability & Faithfulness Evals ([eval-report.md](eval-report.md)):**
  - Avg Faithfulness (Claim-to-State): `0.5` (Baseline) -> **`1.0`** (InvariaGate)
  - Overall Pass Rate: `30.0%` (Baseline) -> **`100.0%`** (InvariaGate)
  - Hallucination Rate: `30.0%` (Baseline) -> **`0.0%`** (InvariaGate)
  - HITL Escalation Precision / Recall: **`1.0 / 1.0`**
- **Future AGI Tracing (`@traceai/fi-core` v1.4.2):** Wired in [agent-bridge/export-traces.ts](agent-bridge/export-traces.ts) (`register` + `ProjectType.OBSERVE` + `redactPiiInString` + `forceFlush`). Emits **100 real OpenTelemetry spans** across the 20-scenario corpus (5 spans per run: `invariagate.run` -> `invariagate.policy_check` [`GUARDRAIL`] -> `invariagate.tool_execute` [`TOOL`] -> `invariagate.db_readback` [`RETRIEVER`] -> `invariagate.verdict` [`EVALUATOR`]). **Requires no OpenAI API key** (`requires_openai_key: false`), working natively with `NVIDIA_API_KEY` and `OpenCode CLI`.
- **Why Not Future AGI Omega?** Omega is explicitly optional in the hackathon guide and requires Docker for its Studio UI. InvariaGate uses an offline-first, Docker-less **Tauri v2 + Rust Reference Monitor + `rig-core`** architecture while fully fulfilling the **Future AGI Tracing (`@traceai/fi-core`) + Evals** bonus criteria.
- **Hackathon +10 Bonus Proof Checklist:**
  1. **Full step-by-step trace:** 5-span OpenTelemetry waterfall per scenario (`invariagate.run:*`) exported to `app.futureagi.com` via `npm --prefix agent-bridge run export-trace` once `FI_API_KEY` and `FI_SECRET_KEY` are set (verified `OFFLINE_READY` with `planned_otel_spans: 100`).
  2. **Evals on a test set with scores:** [eval-report.md](eval-report.md) and [benchmark-report.md](benchmark-report.md) covering all 20 scenarios (Faithfulness `0.5 -> 1.0`, Pass Rate `30.0% -> 100.0%`, Hallucination `30.0% -> 0.0%`, HITL Precision/Recall `1.0 / 1.0`).
  3. **Concrete Before -> After fixes driven by traces/evals:**
     - *Fix 1 (Silent Success):* Baseline agent accepted `502_HTML` and `SILENT_DROP` responses and closed tickets without persisting mutations (`100%` silent success). Adding deterministic out-of-context SQLite read-back (`invariagate.db_readback` span) reduced Silent Success and S0 violations to **`0.0%`**.
     - *Fix 2 (Trace Lineage FK Ordering):* Runtime trace audit caught a SQLite `FOREIGN KEY constraint failed` error when recording API telemetry before the parent span. Persisting `record_span` before `record_api_call` guarantees intact parent-child trace lineage on every live run.

---

## Honest MVP Scope & Known Limitations

InvariaGate is a working **v0.1.0 reference implementation** (not a drop-in replacement for Datadog, Stripe, or NeMo Guardrails). See the full side-by-side matrix in [docs/architecture/CAPABILITY-AND-GAP-MATRIX.md](docs/architecture/CAPABILITY-AND-GAP-MATRIX.md).

1. **Dual Deployment (GUI + Headless):** Beyond the Tauri desktop console, teams can call the inline loopback HTTP sidecar (`POST /api/v1/verify-action`), the zero-dependency TypeScript SDK ([sdk/invariagate-sdk.ts](sdk/invariagate-sdk.ts)), and the CI/CD gate (`npm --prefix agent-bridge run ci-gate`).
2. **Sandbox vs. Production Integrations:** The 20 benchmark scenarios run against a real bundled SQLite ops database. Native Zendesk/Stripe/Shopify OAuth plugins are out of scope for v0.1.0; connect staging REST APIs via the **Live REST** tab or `POST /api/v1/verify-action`.
3. **Future AGI Cloud Status:** `@traceai/fi-core` emits 100 real OpenTelemetry spans (`OFFLINE_READY`). Live upload activates as soon as `FI_API_KEY` and `FI_SECRET_KEY` are placed in `.env` (currently awaiting early-access waitlist approval).

---

## Governance & Compliance

- [LICENSE](LICENSE) (MIT) | [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | [SECURITY.md](SECURITY.md) | [CONTRIBUTING.md](CONTRIBUTING.md) | [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | [CHANGELOG.md](CHANGELOG.md)
- Regenerate notices anytime: `node scripts/generate-third-party-notices.mjs`
