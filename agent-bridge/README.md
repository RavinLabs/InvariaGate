# agent-bridge/ - Future AGI Tracing & Evaluation Bridge

Lightweight **Node.js 24 / TypeScript** bridge providing official **`@traceai/fi-core` (`v1.4.2`)** OpenTelemetry integration, the 20-scenario reliability benchmark, and the faithfulness/safety evaluation harness.

## File Index

| File | Responsibility |
|---|---|
| `benchmark.ts` | Runs all 20 scenarios (`Baseline` vs `InvariaGate`) and writes `../benchmark-report.json` + `.md` |
| `evals.ts` | Computes Claim-to-State Faithfulness, Pass Rate, Hallucination Rate, HITL Precision & Recall -> `../eval-report.json` + `.md` |
| `export-traces.ts` | Redacts payloads via `redactPiiInString()` and exports traces via `@traceai/fi-core` `register()` when `FI_API_KEY` and `FI_SECRET_KEY` are set (safe `OFFLINE_READY` mode otherwise) |

## Commands

```powershell
cd agent-bridge
npm install
npm run benchmark
npm run evals
npm run export-trace
```
