# InvariaGate Agent Bridge & Future AGI Export

TypeScript bridge connecting InvariaGate's deterministic Rust Reference Monitor to **Future AGI Cloud (`@traceai/fi-core`)**, CI/CD reliability gating, and the 24-scenario benchmark corpus.

## Scripts

- **`benchmark.ts`** - Evaluates 24 scenarios (`sc_01`..`sc_20` core ops/chaos/policy + `sc_21` MCP mutating HITL pause, `sc_22` inbound email prompt injection, `sc_23` Heartbeat ledger tamper watch, `sc_24` Cron poller deduplication), computes `avg / p50 / p95 / p99` verify latency, and writes `benchmark-report.json` + `benchmark-report.md`.
- **`evals.ts`** - Computes faithfulness, hallucination rate, and Wilson 95% confidence intervals comparing Baseline vs InvariaGate.
- **`export-traces.ts`** - Exports **120 redacted OpenTelemetry spans** (24 x 5 spans) via `@traceai/fi-core` with `batch: true`, `input.value`, `output.value`, `user.id`, `llm.model_name` (`"rust-reference-monitor"`), `tag.tags`, `metadata`, and accurate `OK` / `ERROR` child span statuses. Works offline (`OFFLINE_READY`) when `FI_API_KEY` / `FI_SECRET_KEY` are unset.
- **`ci-gate.ts`** - Fails CI if silent success or S0 violation rates regress.

> **Live Desktop Worker Streaming:** Real autonomous Worker runs in the Tauri desktop app export directly from Rust (`src-tauri/src/fi_exporter.rs`) over OTLP/HTTP whenever `FI_API_KEY` and `FI_SECRET_KEY` are present in `.env`.

## Run

```powershell
npm --prefix agent-bridge run benchmark
npm --prefix agent-bridge run evals
npm --prefix agent-bridge run export-trace
```
