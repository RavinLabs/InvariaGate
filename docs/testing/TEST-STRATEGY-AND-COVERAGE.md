# Test Strategy & Coverage

InvariaGate validates every trust boundary with a multi-layer automated test suite spanning **Rust unit tests**, **Rust E2E integration tests**, **Vitest frontend unit tests**, **Playwright UI smoke tests**, **prompt-injection fixtures**, and **benchmark/eval harnesses**.

---

## 1. Test Pyramid

```mermaid
flowchart TB
  E2EUI["Playwright Smoke Specs\n(e2e/smoke.spec.ts)"] --> E2ERUST["Rust E2E Monitor Suite\n(src-tauri/tests/e2e_monitor.rs + fixtures)"]
  E2ERUST --> BENCH["20-Scenario Benchmark & Evals\n(agent-bridge/)"]
  BENCH --> UNIT["Unit Tests\n(Rust lib.rs + Vitest src/*.test.ts)"]
```

---

## 2. Suite Inventory

| Layer | Location | What It Verifies | Command |
|---|---|---|---|
| **Rust Unit Tests** | `src-tauri/src/lib.rs` | S0 credit cap, admin role block, idempotency, unlock limits, MFA check, ticket-close gate, SHA-256 tamper detection, secret redaction, `rig-core` tool definitions & JSON parsing | `cargo test --manifest-path src-tauri/Cargo.toml` |
| **Rust E2E Suite** | `src-tauri/tests/e2e_monitor.rs` | Full 20-scenario corpus, `502_HTML` interception, HITL approval execution, `tests/fixtures/injection_payloads.json`, router health | `cargo test --manifest-path src-tauri/Cargo.toml --test e2e_monitor` |
| **Vitest Unit Tests** | `src/api.test.ts`, `src/components/ProviderSetupPanel.test.ts`, `src/lib/openui-invariagate.test.ts` | Tauri IPC wrapper contracts, Inventory `localStorage` error resilience & parsing, OpenUI Lang custom component library (13 tests) | `npx vitest run` |
| **Playwright Smoke Specs** | `e2e/smoke.spec.ts`, `playwright.config.ts` | App shell render, Scenarios explorer filter, Dark/Light theme toggle, Settings modal tab checks (confirms `API Keys & Region` removed) | `npx playwright test` |
| **Benchmark & Evals** | `agent-bridge/benchmark.ts`, `evals.ts` | Baseline vs InvariaGate across 20 scenarios, faithfulness, hallucination, precision/recall | `npm --prefix agent-bridge run benchmark && npm --prefix agent-bridge run evals` |
| **Trace Bridge Readiness** | `agent-bridge/export-traces.ts` | `@traceai/fi-core` registration, PII redaction, 100 planned OpenTelemetry spans | `npm --prefix agent-bridge run export-trace` |
| **Full Gate Script** | `scripts/verify-all.mjs` | Runs unit tests, build, Rust tests, benchmark, evals, trace check, and license notice generator | `npm run verify` |

---

## 3. Running Locally (Windows PowerShell)

```powershell
npx vitest run
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
npm --prefix agent-bridge run benchmark; npm --prefix agent-bridge run evals; npm --prefix agent-bridge run export-trace
```
