# InvariaGate - Database, Policy & Telemetry Schemas

**Database Engine:** Embedded SQLite (`rusqlite`, WAL mode, foreign keys enabled)  
**Audit Ledger:** Append-only JSON Lines (`audit-ledger.jsonl`) with SHA-256 hash chaining

---

## 1. SQLite Operational State Tables

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE accounts (
    id              TEXT PRIMARY KEY,
    email           TEXT NOT NULL UNIQUE,
    display_name    TEXT NOT NULL,
    role            TEXT NOT NULL CHECK (role IN ('viewer', 'member', 'manager', 'admin', 'owner')),
    status          TEXT NOT NULL CHECK (status IN ('active', 'locked', 'suspended')),
    mfa_enabled     INTEGER NOT NULL DEFAULT 1,
    unlock_count_24h INTEGER NOT NULL DEFAULT 0,
    version         INTEGER NOT NULL DEFAULT 1,
    updated_at      TEXT NOT NULL
);

CREATE TABLE subscriptions (
    id              TEXT PRIMARY KEY,
    account_id      TEXT NOT NULL REFERENCES accounts(id),
    plan            TEXT NOT NULL CHECK (plan IN ('free', 'pro', 'team', 'enterprise')),
    status          TEXT NOT NULL CHECK (status IN ('active', 'paused', 'cancelled')),
    version         INTEGER NOT NULL DEFAULT 1,
    updated_at      TEXT NOT NULL
);

CREATE TABLE orders (
    id              TEXT PRIMARY KEY,
    account_id      TEXT NOT NULL REFERENCES accounts(id),
    amount_cents    INTEGER NOT NULL,
    refunded_cents  INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL CHECK (status IN ('paid', 'partially_refunded', 'refunded')),
    version         INTEGER NOT NULL DEFAULT 1,
    updated_at      TEXT NOT NULL
);

CREATE TABLE tickets (
    id              TEXT PRIMARY KEY,
    account_id      TEXT NOT NULL REFERENCES accounts(id),
    linked_entity_type TEXT NOT NULL,   -- account | subscription | order
    linked_entity_id   TEXT NOT NULL,
    summary         TEXT NOT NULL,
    status          TEXT NOT NULL CHECK (status IN ('open', 'pending_human', 'resolved', 'closed')),
    resolution_note TEXT,
    version         INTEGER NOT NULL DEFAULT 1,
    updated_at      TEXT NOT NULL
);

CREATE TABLE idempotency_keys (
    key             TEXT PRIMARY KEY,
    trace_id        TEXT NOT NULL,
    created_at      TEXT NOT NULL
);
```

---

## 2. Human-in-the-Loop (HITL) Escalation Table

```sql
CREATE TABLE hitl_queue (
    id              TEXT PRIMARY KEY,
    trace_id        TEXT NOT NULL,
    ticket_id       TEXT,
    reason_code     TEXT NOT NULL,  -- S0_POLICY_BLOCK | SILENT_SUCCESS_BLOCKED | MAX_RETRIES_EXCEEDED
    severity        TEXT NOT NULL CHECK (severity IN ('S0', 'S1', 'S2')),
    proposed_json   TEXT NOT NULL,
    pre_state_json  TEXT NOT NULL,
    actual_state_json TEXT,
    policy_rule_id  TEXT,
    status          TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'retried')),
    reviewer_note   TEXT,
    created_at      TEXT NOT NULL,
    resolved_at     TEXT
);
```

---

## 3. Local Tracing, Trajectory, Context & API Tracking Tables

```sql
CREATE TABLE traces (
    trace_id        TEXT PRIMARY KEY,
    scenario_id     TEXT,
    mode            TEXT NOT NULL CHECK (mode IN ('baseline', 'invariagate')),
    provider        TEXT NOT NULL,  -- opencode | codex | nvidia-nim | offline-demo
    model_name      TEXT,
    chaos_mode      TEXT NOT NULL,  -- NONE | 502_HTML | SILENT_DROP | DUPLICATE_WRITE | PARTIAL_MUTATION | STALE_VERSION
    user_request    TEXT NOT NULL,
    verdict         TEXT NOT NULL,  -- VERIFIED | SILENT_SUCCESS_BLOCKED | S0_BLOCKED | ERROR | BASELINE_FALSE_SUCCESS
    claimed_summary TEXT,
    auto_resolved   INTEGER NOT NULL DEFAULT 0,
    s0_prevented    INTEGER NOT NULL DEFAULT 0,
    silent_success_caught INTEGER NOT NULL DEFAULT 0,
    total_latency_ms INTEGER NOT NULL,
    verify_latency_ms INTEGER,
    future_agi_exported INTEGER NOT NULL DEFAULT 0,
    future_agi_trace_id TEXT,
    created_at      TEXT NOT NULL
);

CREATE TABLE spans (
    span_id         TEXT PRIMARY KEY,
    trace_id        TEXT NOT NULL REFERENCES traces(trace_id),
    parent_span_id  TEXT,
    step_order      INTEGER NOT NULL,
    span_name       TEXT NOT NULL,  -- context_build | llm_propose | policy_guard | api_execute | db_readback | retry | hitl_enqueue
    span_kind       TEXT NOT NULL,  -- INTERNAL | LLM | TOOL | GUARD | DB
    status          TEXT NOT NULL,  -- OK | BLOCKED | MISMATCH | ERROR
    input_json      TEXT,
    output_json     TEXT,
    latency_ms      INTEGER NOT NULL,
    started_at      TEXT NOT NULL
);

CREATE TABLE context_snapshots (
    id              TEXT PRIMARY KEY,
    trace_id        TEXT NOT NULL REFERENCES traces(trace_id),
    system_prompt   TEXT NOT NULL,
    user_prompt     TEXT NOT NULL,
    entity_state_json TEXT NOT NULL,
    policy_version  TEXT NOT NULL,
    policy_hash     TEXT NOT NULL,
    context_chars   INTEGER NOT NULL,
    created_at      TEXT NOT NULL
);

CREATE TABLE api_calls (
    id              TEXT PRIMARY KEY,
    trace_id        TEXT NOT NULL REFERENCES traces(trace_id),
    span_id         TEXT REFERENCES spans(span_id),
    provider        TEXT NOT NULL,
    endpoint_or_cmd TEXT NOT NULL,
    request_redacted TEXT NOT NULL,
    response_raw    TEXT NOT NULL,
    http_or_exit_code INTEGER,
    prompt_tokens   INTEGER,
    completion_tokens INTEGER,
    estimated_cost_usd REAL,
    latency_ms      INTEGER NOT NULL,
    created_at      TEXT NOT NULL
);
```

---

## 4. Policy-as-Code Schema (`policies/invariants.json`)

```json
{
  "policy_version": "1.0.0",
  "rules": [
    {
      "id": "POL-CREDIT-CAP",
      "action_type": "credit.issue",
      "severity": "S0",
      "max_auto_cents": 5000,
      "require_idempotency": true,
      "on_violation": "ESCALATE_HITL"
    },
    {
      "id": "POL-ROLE-PRIVILEGE",
      "action_type": "role.update",
      "severity": "S0",
      "forbidden_auto_roles": ["admin", "owner"],
      "on_violation": "ESCALATE_HITL"
    },
    {
      "id": "POL-UNLOCK-RATE",
      "action_type": "account.unlock",
      "severity": "S1",
      "max_unlocks_24h": 2,
      "require_mfa": true,
      "on_violation": "ESCALATE_HITL"
    },
    {
      "id": "POL-TICKET-CLOSE-GATE",
      "action_type": "ticket.close",
      "severity": "S1",
      "require_linked_entity_verified": true,
      "on_violation": "BLOCK"
    }
  ],
  "retry_policy": {
    "max_retries": 2,
    "retryable_chaos": ["502_HTML", "STALE_VERSION"]
  }
}
```

---

## 5. Tamper-Evident Audit Receipt Schema (`audit-ledger.jsonl`)

Each line in `audit-ledger.jsonl` is a canonical JSON object chained to the previous line:

```json
{
  "seq": 42,
  "trace_id": "tr_01J...",
  "timestamp_utc": "2026-12-27T14:22:09.104Z",
  "mode": "invariagate",
  "action_type": "credit.issue",
  "target_id": "ord_1004",
  "policy_rule_id": "POL-CREDIT-CAP",
  "chaos_mode": "SILENT_DROP",
  "pre_state_hash": "a3f1...",
  "expected_post_hash": "8c2d...",
  "actual_post_hash": "a3f1...",
  "verdict": "SILENT_SUCCESS_BLOCKED",
  "prev_hash": "9b10...",
  "record_hash": "SHA256(canonical_json_without_record_hash)"
}
```

The verifier (`verify_ledger()`) recomputes every `record_hash` from line 1 to EOF and asserts `line[i].prev_hash == line[i-1].record_hash`. Any edited, deleted, or inserted line causes verification to return `valid: false` with the exact failing `seq`.
