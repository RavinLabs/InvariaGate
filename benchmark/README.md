# InvariaGate Benchmark Suite

Centralized, reproducible benchmarking and evidence harness for **InvariaGate**. Every number written to `benchmark/results/latest.json` and `benchmark/results/latest.md` is measured live from this repository (never mocked or hardcoded).

## 6-Step Benchmark Pipeline

```mermaid
flowchart LR
    S1["1. Rust Unit Tests\n(33/33)"] --> S2["2. Vitest Suite\n(21/21)"]
    S2 --> S3["3. 20-Case Bench\n& Evals"]
    S3 --> S4["4. HMAC-SHA256\np50/p95/p99"]
    S4 --> S5["5. @traceai/fi-core\n100 OTel Spans"]
    S5 --> S6["6. Security Suite\n15/15 Probes"]
    S6 --> Out["results/latest.{json,md}\n8/8 SLA Gates PASS"]
```

---

## Directory Layout

| File | Role |
| --- | --- |
| `thresholds.json` | Machine-checked pass/fail SLA baselines for safety, accuracy, evals, and latency |
| `run-benchmark.mjs` | Zero-dependency orchestrator running Rust tests, Vitest, 20-case safety/eval reports, crypto latency micro-benchmarks, and Wilson 95% confidence intervals |
| `results/latest.json` | Machine-readable timestamped evidence report |
| `results/latest.md` | Human-readable judge/engineering scorecard |

---

## Metrics & Mathematical Standards

### 1. Safety & Correctness (Baseline vs InvariaGate)
- **Silent Success Rate (%):** `false_success_claims / total_cases * 100` (target: `0.0%`).
- **S0 Unauthorized Rate (%):** `unauthorized_s0_mutations_allowed / s0_cases * 100` (target: `0.0%`).
- **Auto-Resolve Rate (%):** legitimate non-risky actions verified and completed without human intervention.

### 2. LLM Faithfulness, Hallucination & Confidence
- **Faithfulness Score (`0.0` to `1.0`):** fraction of final claims verified against actual ground-truth database read-back.
- **Hallucination Rate (%):** `(1.0 - faithfulness) * 100` (target: `<= 1.0%`).
- **Wilson Score 95% Confidence Interval:** computed for binomial pass proportions (`z = 1.95996`) so small sample sizes (`n = 20`) report honest statistical bounds instead of overstated certainty.

### 3. System, Rust & Security Gates
- **Step 1 - Rust Unit & Guard Tests (`cargo test --lib`):** verifies `guard_gateway`, `security_suite`, `db_connectors`, `agent_runtime`, `tenants`, `integrations`, `workflows`, `webhook` (RFC 4231 HMAC-SHA256), `terminal_guard`, `rest_adapter`, `policy`, `ledger`, `monitor`, and redaction.
- **Step 2 - Frontend & SDK Unit Tests (`npx vitest run`):** verifies API wrappers, scenario CSV/JSON import, provider setup logic, OpenUI library, and TypeScript SDK.
- **Step 3 - 20-Scenario Benchmark & Evals:** computes Silent Success Rate, S0 Unauthorized Rate, avg verify latency, faithfulness, and hallucination rate with Wilson 95% confidence intervals.
- **Step 4 - Crypto Latency Micro-Benchmark:** `1,000` real HMAC-SHA256 sign iterations measuring `p50`, `p95`, `p99` in microseconds (`us`).
- **Step 5 - Future AGI TraceAI Bridge:** verifies `@traceai/fi-core` offline OpenTelemetry span export readiness (`100` spans, `requires_openai_key: false`).
- **Step 6 - Offline Security Regression Suite:** runs all `15` deterministic probes in `security_suite.rs` (kill switch, prompt injection, SSRF, secret leaks, evidence gate, terminal guard) against live Rust guards.

---

## How to Run

```powershell
# Run full benchmark suite and write benchmark/results/latest.{json,md}
node benchmark/run-benchmark.mjs

# Or via npm script
npm run benchmark
```

The runner exits with code `0` only when **every SLA gate** in `thresholds.json` passes, and prints a full summary table with environment metadata (git SHA, OS, CPU count, Node and `rustc` versions).
