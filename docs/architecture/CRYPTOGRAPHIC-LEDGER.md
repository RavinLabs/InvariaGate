# Cryptographic Audit Ledger

InvariaGate records every verification verdict in an append-only, **SHA-256 hash-chained** JSON Lines file (`audit-ledger.jsonl`) managed by [src-tauri/src/ledger.rs](../../src-tauri/src/ledger.rs).

---

## 1. Hash Chain Construction

For sequence entry $i \ge 0$, let $H_i$ be the SHA-256 hex digest of the canonical entry payload containing `prev_hash`:

$$
H_0 = \text{SHA256}(\text{"GENESIS"} \parallel \text{payload}_0)
$$

$$
H_i = \text{SHA256}(H_{i-1} \parallel \text{payload}_i) \quad \forall i \ge 1
$$

Each receipt stores:
- `index` (monotonic integer)
- `timestamp` (UTC RFC 3339)
- `trace_id` (links to SQLite `traces.trace_id`)
- `scenario_id`
- `verdict` (`VERIFIED`, `SILENT_SUCCESS_BLOCKED`, `S0_BLOCKED`)
- `pre_state_hash`, `expected_state_hash`, `actual_state_hash`
- `prev_hash` (equals previous record's `record_hash`, or `"GENESIS"` for index 0)
- `record_hash` (SHA-256 digest of the canonical entry)

---

## 2. Tamper Detection Proof

```mermaid
flowchart LR
  G["GENESIS"] --> R0["Receipt #0\nhash: H0"]
  R0 --> R1["Receipt #1\nprev: H0\nhash: H1"]
  R1 --> R2["Receipt #2\nprev: H1\nhash: H2"]
  R2 --> R3["Receipt #3\nprev: H2\nhash: H3"]
```

If an attacker alters even a single byte in Receipt #1:
1. Recomputing `SHA256(content_1)` produces $H_1' \ne H_1$.
2. Receipt #2 still declares `prev_hash = H1`, breaking linkage.
3. `ledger.verify()` immediately returns `{ valid: false, broken_index: 1, reason: ... }`.

---

## 3. Verification Algorithm

1. Initialize `expected_prev = "GENESIS"`.
2. For each line `(idx, entry)` in `audit-ledger.jsonl`:
   - Check `entry.prev_hash == expected_prev`.
   - Recompute `computed = sha256(canonical_json(entry_without_record_hash))`.
   - Check `entry.record_hash == computed`.
   - Update `expected_prev = entry.record_hash`.
3. Return `{ valid: true, count: N }` if all lines pass; otherwise pinpoint the exact `broken_index`.

Verified automatically by unit test in `src-tauri/src/lib.rs` (single-byte tamper detection).
