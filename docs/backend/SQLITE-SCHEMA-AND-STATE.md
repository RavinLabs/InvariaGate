# SQLite Schema & Ground-Truth State

InvariaGate bundles SQLite via `rusqlite` (zero external database server, zero Docker). The database stores both **operations domain tables** and **offline observability tables**.

---

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
  ACCOUNTS ||--o{ SUBSCRIPTIONS : owns
  ACCOUNTS ||--o{ ORDERS : places
  ACCOUNTS ||--o{ TICKETS : opens
  TRACES ||--o{ SPANS : contains
  TRACES ||--o{ CONTEXT_SNAPSHOTS : captures
  SPANS ||--o{ API_CALLS : logs
  TRACES ||--o{ HITL_QUEUE : escalates

  ACCOUNTS {
    text id PK
    text email
    text role
    int mfa_enabled
    int locked
    int unlocks_24h
    int version
  }
  SUBSCRIPTIONS {
    text id PK
    text account_id FK
    text plan
    text status
    int version
  }
  ORDERS {
    text id PK
    text account_id FK
    int total_cents
    int refunded_cents
    text status
    int version
  }
  TICKETS {
    text id PK
    text account_id FK
    text linked_entity_id
    text status
  }
  IDEMPOTENCY_KEYS {
    text key PK
    text action_type
    text created_at
  }
  HITL_QUEUE {
    text id PK
    text trace_id FK
    text status
    text rule_id
    text diff_json
  }
  TRACES {
    text trace_id PK
    text mode
    text provider
    text verdict
    text created_at
  }
  SPANS {
    text span_id PK
    text trace_id FK
    text parent_span_id
    text name
    text status
    int latency_ms
  }
  CONTEXT_SNAPSHOTS {
    text id PK
    text trace_id FK
    text policy_hash
    int context_chars
  }
  API_CALLS {
    text id PK
    text span_id FK
    text provider
    int status_code
    int latency_ms
  }
```

---

## 2. Foreign-Key Ordering Guarantee

During live runs in `monitor.rs`:
1. The root `traces` row is inserted **first**.
2. The `llm_span` row is persisted via `record_span()` (`INSERT OR REPLACE`) **before** `record_api_call()`.
3. This guarantees `api_calls.span_id -> spans.span_id` foreign-key integrity under SQLite `PRAGMA foreign_keys = ON`.

---

## 3. Reset & Hygiene

- **`reset_seed_state()`:** Restores all operations tables (`accounts`, `subscriptions`, `orders`, `tickets`, `idempotency_keys`, `hitl_queue`) to deterministic starting values.
- **`clear_traces()`:** Clears `api_calls`, `context_snapshots`, `spans`, and `traces` without affecting domain seed state.
