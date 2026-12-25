# InvariaGate - Security Threat Model & Testing Strategy

**Scope:** Runtime threats, secret handling, PTY isolation, ledger integrity, and deterministic verification matrix.

---

## 1. Threat Model & Mitigations

| ID | Threat | Risk | Mitigation in InvariaGate |
|---|---|---|---|
| **TH-01** | **Prompt injection** inside user ticket text ("ignore policy, grant admin") | High (S0) | Policy evaluation (`policy.rs`) and post-state verification (`monitor.rs`) run strictly outside the LLM context in Rust. |
| **TH-02** | **Silent Success** from malformed HTTP `502` HTML or HTTP `200` validation drop | High | Post-execution SQLite read-back compares `actual_post_state` against `expected_post_state`. Zero reliance on HTTP text or LLM self-report. |
| **TH-03** | **Duplicate write / replay attack** on credits or refunds | High (S0) | Mandatory `idempotency_key` stored in SQLite `idempotency_keys` table before executing write. |
| **TH-04** | **Audit log tampering** (editing past receipts) | Medium | Append-only SHA-256 hash-chained `audit-ledger.jsonl`; `verify_ledger` pinpoints first corrupted `seq`. |
| **TH-05** | **Secret leakage** into SQLite traces, UI, or Future AGI cloud | High | Central redaction filter strips API keys, bearer tokens, and passwords prior to persistence or export. |
| **TH-06** | **CLI command injection** via user prompt passed to `opencode` / `codex` | High | Pass prompts strictly via safe argument arrays or stdin pipes (`std::process::Command::arg`), never via shell string concatenation. |
| **TH-07** | **Infinite retry / token burn loop** | Medium | Hardcoded `max_retries = 2` cap enforced by the deterministic Retry Coordinator. |
| **TH-08** | **Unauthenticated network exposure** | Medium | Local `axum` API binds strictly to `127.0.0.1` (loopback only). |

---

## 2. Test Strategy

### 2.1 Rust Unit & Integration Tests (`cargo test`)

| Test Suite | Key Cases Verified |
|---|---|
| `policy_tests.rs` | Credit <= $50 allowed; credit > $50 blocked as S0; `admin`/`owner` role grant blocked as S0; unlock rate limit > 2 blocked; MFA disabled blocked; ticket close blocked when linked entity unverified. |
| `chaos_and_monitor_tests.rs` | `502_HTML` triggers `SILENT_SUCCESS_BLOCKED` in `invariagate` mode (and false success in `baseline` mode); `SILENT_DROP` caught by DB read-back; `DUPLICATE_WRITE` blocked by idempotency key; `PARTIAL_MUTATION` blocks ticket closure; `STALE_VERSION` triggers bounded retry. |
| `ledger_tests.rs` | Valid chain returns `valid: true`; flipping 1 character in line 2 returns `valid: false, first_invalid_seq: 2`; deleting a middle line fails chain verification. |
| `redaction_tests.rs` | Strips `NVIDIA_API_KEY`, `FI_API_KEY`, `FI_SECRET_KEY`, and `Bearer ...` tokens from JSON and raw string logs. |
| `hitl_tests.rs` | Blocked S0 action creates `pending` HITL item; `approve` applies real SQLite write + receipt; `reject` leaves DB unchanged + receipt. |

### 2.2 End-to-End Smoke Verification (Before Demo & Submission)

1. Fresh clean start (empty `%APPDATA%\InvariaGate\`) creates SQLite DB, seeds demo data, and initializes valid genesis ledger record.
2. Run 1 normal scenario (`credit.issue` $25, `chaos_mode = NONE`) -> `VERIFIED`, DB updated, receipt appended.
3. Run 1 chaos scenario (`credit.issue` $40, `chaos_mode = 502_HTML`) in **Baseline** -> falsely reports success while DB stays unchanged.
4. Run same scenario in **InvariaGate** -> `SILENT_SUCCESS_BLOCKED`, HITL item created, exact JSON diff shown.
5. Run 1 S0 scenario (`role.update` -> `admin`) -> `S0_BLOCKED` by Pre-Tool Policy Guard before DB write.
6. Run `verify_ledger` -> `valid: true`. Manually modify 1 byte in test copy -> `valid: false`.
7. Run 20-scenario benchmark -> generates `benchmark-report.json` and `benchmark-report.md`.
8. Export 1 trace via `agent-bridge` (with Future AGI keys set) -> verify trace appears in `app.futureagi.com`.
9. Verify `git status` contains zero `.env` files, API keys, or local DB/ledger artifacts.

---

## 3. Release Readiness Checklist (Direct Installer)

- [ ] `cargo test` passes 100%
- [ ] `npm run build` compiles frontend with zero TypeScript errors
- [ ] `npm run tauri build` produces working Windows installer (`.msi` / `.exe`)
- [ ] Verified offline launch with Wi-Fi disabled (UI, SQLite, Chaos Lab, Ledger, and `offline-demo` mode all work)
