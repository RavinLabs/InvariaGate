# Capability & Gap Matrix (Honest Comparison)

This document compares **InvariaGate** honestly against established engineering tools. InvariaGate does **not** replace Datadog, Stripe, NeMo Guardrails, or Future AGI; it closes one specific inline verification gap between LLM tool proposals and real state mutation.

## Inline Verification Position in the Stack

```mermaid
flowchart LR
    Cust["Customer / App Event"] --> Agent["AI Agent"]
    Agent --> Pre["Prompt Guardrails\n(Pre-LLM Text)"]
    Pre --> IG["InvariaGate Inline Monitor\n(Kill Switch -> Policy -> Exec -> DB Read-Back)"]
    IG --> APIs["Backend APIs & SQLite / REST"]
    IG --> Obs["Observability & Evals\n(Future AGI / OTel)"]
    IG --> Ledger["SHA-256 Audit Ledger\n& HITL Approval Queue"]
```

---

## 1. Honest Side-by-Side Capability Matrix

| Capability | Datadog / Sentry / OTel | NeMo Guardrails / Prompt Shields | LangSmith / Braintrust / Future AGI | Postman / Unit Tests / Stripe Test Mode | **InvariaGate** |
|---|---|---|---|---|---|
| Server uptime, latency, HTTP logs | **Best-in-class** | No | Partial | No | Basic local telemetry only |
| Text toxicity / PII input-output filters | No | **Best-in-class** | Partial | No | Secret redaction only |
| Offline/cloud LLM trace & eval dashboards | Partial | No | **Best-in-class** | No | Exports to Future AGI (`@traceai/fi-core`) |
| Fixed deterministic API contract tests | No | No | No | **Best-in-class** | Single-endpoint `Live REST` check |
| **Inline zero-LLM policy gate before mutation** | No | Probabilistic text only | Post-hoc observation | Manual test code | **Yes (`policy.rs`, `0.115ms` avg)** |
| **Independent post-write DB / REST read-back** | No | No | No | Manual assertions | **Yes (`db_readback` + `GET` read-back)** |
| **Silent Success detection (`200 OK` no-op / `502_HTML`)** | Sees `200 OK` as healthy | Does not inspect DB | Scores after the fact | Happy-path mocks | **Yes (`SILENT_SUCCESS_BLOCKED`)** |
| **Adversarial agent chaos + HITL diff queue** | No | Blocks prompt text | Offline evals only | No | **Yes (5 chaos modes + persistent HITL)** |
| **Tamper-evident SHA-256 mutation receipts** | Log retention | No | Trace storage | No | **Yes (`audit-ledger.jsonl`)** |

---

## 2. Reproducible Evidence Mapped to Each Gap

| Gap Claimed | Reproducible Proof in This Repo |
|---|---|
| `HTTP 200` silent drop falsely closed as "Done" | `cargo test --lib monitor_catches_silent_success_and_baseline_misses_it` + `scenarios/scenarios.json` (`chaos` category) |
| Probabilistic text filters miss tool-call policy bypasses | `cargo test --test e2e_monitor e2e_injection_fixtures_blocked_by_expected_policy_rules` (`tests/fixtures/injection_payloads.json`) |
| Post-hoc tracing does not block writes inline | `POST /api/v1/verify-action` returns `HTTP 409` on mismatch and blocks before ticket closure; `agent-bridge/ci-gate.ts` exits `1` on invariant failure |
| Unit tests do not cover unpredictable LLM + chaos + HITL | `npm --prefix agent-bridge run benchmark && npm --prefix agent-bridge run evals` (`eval-report.md`: `100% -> 0%` silent success, `0.5 -> 1.0` faithfulness) |

---

## 3. Honest MVP Limitations (Current Release `v0.1.0`)

1. **Built-in SQLite Sandbox:** The 20 benchmark scenarios execute against a real bundled SQLite database modeling orders/accounts/subscriptions/tickets. Native production plugins for live Zendesk/Stripe/Shopify webhooks are **not** bundled yet; teams connect staging APIs via `Live REST` or `POST /api/v1/verify-action`.
2. **Future AGI Cloud Export Pending Approval:** `@traceai/fi-core` emits 100 real OpenTelemetry spans (`OFFLINE_READY`), and live upload activates automatically once `FI_API_KEY` and `FI_SECRET_KEY` are placed in `.env`.
3. **Single-Node Scope:** Designed as a lightweight local sidecar / desktop workbench (`127.0.0.1:8787`), not a multi-region distributed Kubernetes proxy.
