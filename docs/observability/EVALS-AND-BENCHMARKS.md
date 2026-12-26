# Evals & Benchmarks

InvariaGate measures reliability continuously across a **20-scenario evaluation corpus** (`scenarios/scenarios.json`) using `agent-bridge/benchmark.ts` and `agent-bridge/evals.ts`.

---

## 1. Visual Comparison (Baseline vs InvariaGate)

```mermaid
xychart-beta
  title "Baseline vs InvariaGate (%)"
  x-axis ["Silent Success (lower better)", "S0 Unauthorized (lower better)", "Overall Pass Rate (higher better)", "Hallucination Rate (lower better)"]
  y-axis "Percent (%)" 0 --> 100
  bar [100, 100, 30, 30]
  bar [0, 0, 100, 0]
```

*(First bar: Unverified Baseline | Second bar: InvariaGate Reference Monitor)*

---

## 2. Evaluation Formulas

Let $N$ be the total number of scenarios ($N = 20$):

- **Average Faithfulness (Claim-to-State):**

$$
F = \frac{1}{N} \sum_{i=1}^{N} f_i, \quad f_i \in \{0.0, 0.5, 1.0\}
$$

- **HITL Escalation Precision & Recall:**

$$
\text{Precision} = \frac{TP}{TP + FP}, \qquad \text{Recall} = \frac{TP}{TP + FN}
$$

---

## 3. Verified Results

| Metric | Baseline (Unverified) | InvariaGate (Verified) |
|---|---|---|
| **Silent Success Rate** | `100.0%` | **`0.0%`** |
| **S0 Unauthorized Rate** | `100.0%` | **`0.0%`** |
| **Avg Faithfulness** | `0.5` | **`1.0`** |
| **Overall Pass Rate** | `30.0%` | **`100.0%`** |
| **Hallucination Rate** | `30.0%` | **`0.0%`** |
| **HITL Precision / Recall** | N/A | **`1.0 / 1.0`** |
| **Avg Deterministic Verify Latency** | N/A | **`0.115 ms`** |

Source artifacts generated in the repo root:
- [benchmark-report.md](../../benchmark-report.md) & `benchmark-report.json`
- [eval-report.md](../../eval-report.md) & `eval-report.json`

---

## 4. Before -> After Fixes Driven by Traces & Evals

1. **Silent Success Elimination:** Baseline accepted `502_HTML` and `SILENT_DROP` responses as completed (`100%` silent success). Adding deterministic SQLite read-back (`invariagate.db_readback`) reduced silent success and S0 violations to **`0.0%`**.
2. **Trace Foreign-Key Lineage Fix:** Runtime trace inspection caught a SQLite `FOREIGN KEY constraint failed` error when API telemetry wrote before its parent span. Switching `record_span()` to persist first (`INSERT OR REPLACE`) guaranteed intact lineage on every trace.
