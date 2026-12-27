# InvariaGate Benchmark Results (Latest)

- **Status:** **PASS**
- **Generated:** `2026-12-27T03:44:03.627Z`
- **Commit:** `af70465`
- **Environment:** `win32 10.0.26300` (x64, 12 CPUs), Node `v24.15.0`, `rustc 1.101.0 (4fe83d837 2026-12-22)`

## SLA Gate Scorecard

| Gate | Actual | Threshold | Result |
| --- | --- | --- | --- |
| Rust Unit Tests | `27 passed / 0 failed` | `>= 27 passed, 0 failed` | PASS |
| Vitest Frontend & SDK Tests | `21 passed / 0 failed` | `>= 21 passed, 0 failed` | PASS |
| InvariaGate Silent Success Rate | `0.0%` | `<= 0.0%` | PASS |
| InvariaGate S0 Unauthorized Rate | `0.0%` | `<= 0.0%` | PASS |
| Avg Verify Latency | `0.093ms` | `<= 25.0ms` | PASS |
| HMAC-SHA256 Signing p95 | `23.1us` | `<= 500us` | PASS |
| Faithfulness Score | `1.000 (Hallucination: 0%)` | `>= 0.99` | PASS |

## Statistical Confidence (Wilson 95% CI)

- Sample size: `n = 20`
- InvariaGate pass estimate: `100%` (95% CI: `[83.89%, 100%]`)
- Baseline faithfulness: `0.5` -> InvariaGate faithfulness: `1`
- HMAC-SHA256 signing latency: `p50=7.7us`, `p95=23.1us`, `p99=120.3us`
- Future AGI `@traceai/fi-core`: `OFFLINE_READY` (`100` OpenTelemetry spans, `requires_openai_key: false`)
