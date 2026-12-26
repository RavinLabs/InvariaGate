# agent-bridge/ - Future AGI Tracing & Evaluation Bridge

Lightweight **Node.js 24 / TypeScript** bridge providing official **`@traceai/fi-core` (`v1.4.2`)** OpenTelemetry integration, the 20-scenario reliability benchmark, and the faithfulness/safety evaluation harness.

## File Index

| File | Responsibility |
|---|---|
| `benchmark.ts` | Runs all 20 scenarios (`Baseline` vs `InvariaGate`) and writes `../benchmark-report.json` + `.md` |
| `evals.ts` | Computes Claim-to-State Faithfulness, Pass Rate, Hallucination Rate, HITL Precision & Recall -> `../eval-report.json` + `.md` |
| `export-traces.ts` | Redacts payloads via `redactPiiInString()`, registers `@traceai/fi-core` (`ProjectType.OBSERVE`), emits **5 real OpenTelemetry spans per scenario** (100 spans total across 20 scenarios), calls `forceFlush()` + `shutdown()` when `FI_API_KEY` and `FI_SECRET_KEY` are set (safe `OFFLINE_READY` mode otherwise). **No OpenAI API key required.** |

## OpenTelemetry Span Hierarchy (5 Spans per Scenario)

```text
invariagate.run:<scenario_id>      (fi.span.kind = AGENT)
├── invariagate.policy_check       (fi.span.kind = GUARDRAIL)
├── invariagate.tool_execute       (fi.span.kind = TOOL)
├── invariagate.db_readback        (fi.span.kind = RETRIEVER)
└── invariagate.verdict            (fi.span.kind = EVALUATOR)
```

## Commands

```powershell
cd agent-bridge
npm install
npm run benchmark
npm run evals
npm run export-trace
```

To export live to Future AGI (`app.futureagi.com`):

```powershell
$env:FI_API_KEY="your_fi_api_key"
$env:FI_SECRET_KEY="your_fi_secret_key"
$env:FI_PROJECT_NAME="invariagate-hackathon"
npm run export-trace
```
