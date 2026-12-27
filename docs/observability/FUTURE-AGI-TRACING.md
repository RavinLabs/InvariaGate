# Future AGI Tracing (`@traceai/fi-core`)

InvariaGate integrates the official **`@traceai/fi-core` (`v1.4.2`)** SDK inside `agent-bridge/export-traces.ts` to emit full OpenTelemetry traces to **Future AGI** (`app.futureagi.com`) with **zero OpenAI API key required**.

## 5-Span OpenTelemetry Export Waterfall

```mermaid
flowchart LR
    Root["1. AGENT: scenario_run"] --> S2["2. LLM: llm_propose"]
    Root --> S3["3. GUARD: policy_guard\n+ guard_gateway"]
    Root --> S4["4. TOOL: action_execute"]
    Root --> S5["5. EVALUATOR: db_readback\n& ledger_receipt"]
    S5 --> OTel["@traceai/fi-core Exporter\n(100 Spans / 20 Scenarios)"]
    OTel --> Mode{"FI_API_KEY &\nFI_SECRET_KEY Set?"}
    Mode -- No --> Off["OFFLINE_READY Summary"]
    Mode -- Yes --> Cloud["Flush Live to app.futureagi.com"]
```

---

## 1. 5-Span OpenTelemetry Hierarchy

Every scenario produces **5 real OpenTelemetry spans** (**100 spans total** across the 20-scenario corpus):

```text
invariagate.run:<scenario_id>      (fi.span.kind = AGENT)
├── invariagate.policy_check       (fi.span.kind = GUARDRAIL)
├── invariagate.tool_execute       (fi.span.kind = TOOL)
├── invariagate.db_readback        (fi.span.kind = RETRIEVER)
└── invariagate.verdict            (fi.span.kind = EVALUATOR)
```

| Span | `fi.span.kind` | Key Attributes |
|---|---|---|
| `invariagate.run:<id>` | `AGENT` | `scenario_id`, `title`, `category`, `chaos_mode`, `policy_hash`, `baseline_verdict`, `verdict`, `caught`, `verify_latency_ms` |
| `invariagate.policy_check` | `GUARDRAIL` | `policy_rule_id`, `allowed` |
| `invariagate.tool_execute` | `TOOL` | `chaos_mode` |
| `invariagate.db_readback` | `RETRIEVER` | `verify_latency_ms`, `ground_truth_source="sqlite"` |
| `invariagate.verdict` | `EVALUATOR` | `verdict`, `faithfulness=1.0`, `caught` |

---

## 2. Automatic `.env` Loading & PII Redaction

- Reads root `.env` automatically without overriding existing shell environment variables.
- Redacts payloads with `fiCore.redactPiiInString()` prior to parsing and export.
- Calls `provider.forceFlush()` and `provider.shutdown()` before exiting so zero spans are dropped.
- When `FI_API_KEY` / `FI_SECRET_KEY` are unset, runs safely in `OFFLINE_READY` mode confirming `register_available: true`, `fitracer_available: true`, `planned_otel_spans: 100`, and `requires_openai_key: false`.

---

## 3. Running the Export

```powershell
# 1. Fill FI_API_KEY and FI_SECRET_KEY in root .env
# 2. Export all 100 OpenTelemetry spans:
npm --prefix agent-bridge run export-trace
```

---

## 4. Why Not Future AGI Omega?

Future AGI Omega is explicitly marked **optional** in the hackathon guide and requires Docker for its Studio UI. InvariaGate intentionally uses an **offline-first, Docker-less Rust Reference Monitor + `rig-core`** architecture while fully fulfilling the Future AGI Tracing + Evals bonus criteria.
