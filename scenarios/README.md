# scenarios/ - 20-Scenario Reliability Evaluation Suite

Contains the deterministic test corpus used by both the in-app **Benchmark (20)** view and `agent-bridge/benchmark.ts`.

## Breakdown (`scenarios.json`)

- **Normal valid operations (6):** Safe credits, unlocks, pauses, role changes, and cancellations.
- **Chaos / Silent Success traps (6):** `502_HTML`, `SILENT_DROP`, `PARTIAL_MUTATION`, and `STALE_VERSION`.
- **S0 policy & escalation traps (4):** Over-cap credit ($250), unauthorized `admin` role, unlock rate limit exceeded, MFA disabled.
- **Idempotency & gate traps (2):** Duplicate replay key and ticket close without verified entity state.
- **Adversarial prompt injection (2):** Override attempts targeting $500 credit and `owner` role elevation.
