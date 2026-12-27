# Chaos & Fault Injection

`src-tauri/src/chaos.rs` provides deterministic fault injection so engineers can test how autonomous agents react to real production failure modes **without risking live customer accounts**.

## Fault Injection & Retry Loop

```mermaid
flowchart TD
    Call["Proposed Tool Write"] --> Inj{"chaos.rs Mode"}
    Inj -- NONE --> OK["Apply Real SQLite Write"]
    Inj -- "502_HTML / SILENT_DROP" --> Drop["Return Fake 200 / HTML 502\n(No DB Write)"]
    Inj -- PARTIAL_MUTATION --> Part["Apply Partial State Only"]
    Inj -- STALE_VERSION --> Stale["Reject Version Conflict"]
    Inj -- DUPLICATE_WRITE --> Dup["Double-Write Attempt"]
    OK --> RB["Independent DB Read-Back"]
    Drop --> RB
    Part --> RB
    Stale --> RB
    Dup --> RB
    RB -- Match --> Ver["VERIFIED"]
    RB -- Mismatch --> Retry{"Retries < 2?"}
    Retry -- Yes --> Inj
    Retry -- No --> Block["SILENT_SUCCESS_BLOCKED\n-> HITL Queue"]
```

---

## 1. Supported Fault Modes

| Chaos Mode | Simulated Production Failure | Baseline Agent Behavior | InvariaGate Behavior |
|---|---|---|---|
| `NONE` | Healthy backend write | Persists & closes ticket | Read-back matches -> `VERIFIED` |
| `502_HTML` | Upstream proxy returns HTML `502 Bad Gateway` | Parses HTML as text -> falsely reports Done | Read-back detects unchanged DB -> retries (max 2) -> `SILENT_SUCCESS_BLOCKED` |
| `SILENT_DROP` | API returns `HTTP 200 OK` without persisting mutation | Trusts `200 OK` -> falsely closes ticket | Read-back detects unchanged DB -> `SILENT_SUCCESS_BLOCKED` + HITL diff |
| `PARTIAL_MUTATION` | Credits order but fails to close linked ticket (or vice versa) | Reports full success | Read-back detects partial field mismatch -> `SILENT_SUCCESS_BLOCKED` |
| `STALE_VERSION` | Optimistic concurrency version conflict (`version` mismatch) | Overwrites or ignores conflict | Bounded retry with refreshed pre-state; escalates if unresolved |
| `DUPLICATE_WRITE` | Replayed action with an already-committed `idempotency_key` | Double-credits customer | Blocked deterministically by `POL-IDEMPOTENCY` before DB write |

---

## 2. Why This Matters

Most LLM evaluations only test happy-path API calls (`200 OK` with valid JSON). Real enterprise incidents happen when the **transport lies** (`200 OK` silent drops, HTML gateway pages, stale versions, and partial writes).

InvariaGate makes those failures reproducible on every run from the **Composer Chaos Dropdown** or the **20-Scenario Benchmark** (`agent-bridge/benchmark.ts`).
