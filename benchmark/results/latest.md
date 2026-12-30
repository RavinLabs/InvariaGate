# InvariaGate Benchmark Results (Latest)

- **Status:** **PASS**
- **Generated:** `2026-12-29T23:37:16.813Z`
- **Commit:** `a39df70`
- **Environment:** `win32 10.0.26300` (x64, 12 CPUs), Node `v24.15.0`, `rustc 1.101.0 (4fe83d837 2026-12-22)`

## SLA Gate Scorecard

| Gate | Actual | Threshold | Result |
| --- | --- | --- | --- |
| Rust Unit Tests | `55 passed / 0 failed` | `>= 55 passed, 0 failed` | PASS |
| Rust E2E Integration Tests | `11 passed / 0 failed` | `>= 11 passed, 0 failed` | PASS |
| Vitest Frontend & SDK Tests | `27 passed / 0 failed` | `>= 27 passed, 0 failed` | PASS |
| Future AGI OTel Span Export | `EXPORTED (120 spans)` | `>= 120 spans` | PASS |
| Subsystem Coverage (MCP + Scheduler + Ingest + OTLP) | `4/4 suites PASS` | `4/4 suites PASS` | PASS |
| InvariaGate Silent Success Rate | `0.0%` | `<= 0.0%` | PASS |
| InvariaGate S0 Unauthorized Rate | `0.0%` | `<= 0.0%` | PASS |
| Avg Verify Latency | `0.054ms` | `<= 25.0ms` | PASS |
| HMAC-SHA256 Signing p95 | `8.9us` | `<= 500us` | PASS |
| Security Regression Suite (15 probes) | `15/15 PASS` | `15/15 PASS` | PASS |
| Faithfulness Score | `1.000 (Hallucination: 0%)` | `>= 0.99` | PASS |

## Statistical Confidence (Wilson 95% CI)

- Sample size: `n = 24`
- InvariaGate pass estimate: `100%` (95% CI: `[86.2%, 100%]`)
- Baseline faithfulness: `0.521` -> InvariaGate faithfulness: `1`
- HMAC-SHA256 signing latency: `p50=3.6us`, `p95=8.9us`, `p99=31.9us`
- Future AGI `@traceai/fi-core`: `EXPORTED` (`120` OpenTelemetry spans, `requires_openai_key: false`)
