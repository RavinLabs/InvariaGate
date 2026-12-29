# InvariaGate Benchmark Suite (`v2.0.0`)

Unified 7-step, 11-gate end-to-end verification suite covering Rust unit tests, Rust E2E integration suites, Vitest frontend/SDK tests, the 24-scenario chaos/policy/MCP/scheduler corpus, HMAC-SHA256 signing latency, offline security regression probes, and live Future AGI `@traceai/fi-core` OpenTelemetry export.

## Run

```powershell
npm run benchmark
```

Outputs machine-readable and Markdown reports to `benchmark/results/latest.json` and `benchmark/results/latest.md`.

## 7 Steps & 11 SLA Gates (`benchmark/thresholds.json`)

| Gate | Threshold | Covers |
| --- | --- | --- |
| Rust Unit Tests | `>= 55 passed, 0 failed` | `mcp_registry`, `scheduler`, `ingest`, `fi_exporter`, `agent_orchestrator`, `guard_gateway`, `outbound_reply`, `cloud_storage`, `db_connectors`, `workflows`, `tenants` |
| Rust E2E Integration Tests | `>= 11 passed, 0 failed` | `e2e_monitor` (4) + `e2e_security_and_channels` (7) |
| Vitest Frontend & SDK Tests | `>= 27 passed, 0 failed` | UI, SDK, OpenUI Lang, and parser tests |
| Future AGI OTel Span Export | `>= 120 spans` | 24 scenarios x 5 spans (`AGENT`, `GUARDRAIL`, `TOOL`, `RETRIEVER`, `EVALUATOR`) |
| Subsystem Coverage | `4/4 suites PASS` | Verifies `mcp_registry`, `scheduler`, `ingest`, and `fi_exporter` ran |
| Silent Success Rate | `<= 0.0%` | Ground-truth DB read-back verification |
| S0 Unauthorized Rate | `<= 0.0%` | Policy-as-Code enforcement |
| Avg Verify Latency | `<= 25.0 ms` | Reported with `p50`, `p95`, and `p99` |
| HMAC-SHA256 Signing p95 | `<= 500 us` | 1,000 signing iterations |
| Security Regression Suite | `15/15 PASS` | Injection, SSRF, secrets, kill switch, rate limit |
| Faithfulness Score | `>= 0.99` | `0%` hallucination |
