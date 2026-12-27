# Security Gateway, Kill Switch & Offline Regression Suite

InvariaGate includes a native Rust pre-execution security gateway ([guard_gateway.rs](../../src-tauri/src/guard_gateway.rs)) and an offline deterministic red-team regression suite ([security_suite.rs](../../src-tauri/src/security_suite.rs)). Both run completely offline with zero LLM API keys required.

## End-to-End Gateway Flow

```mermaid
flowchart TD
    Req["Incoming Action (UI Queue / IPC / HTTP)"] --> KS{"Kill Switch Active?\n(Global / Tenant / Tool)"}
    KS -- Yes --> DenyKS["DENY: GUARD_BLOCKED\nEnqueue HITL + SHA-256 Receipt"]
    KS -- No --> RL{"Sliding-Window\nRate Limit OK?"}
    RL -- No --> DenyRL["DENY: RATE_LIMIT_EXCEEDED"]
    RL -- Yes --> Scan["Deterministic Scanners\n(Injection / SQLi / SSRF / Secrets)"]
    Scan -- Match --> DenyScan["DENY + Redact Payload"]
    Scan -- Clean --> Ev{"Mutates State &\nEvidence Required?"}
    Ev -- Missing Proof --> Esc["ESCALATE: MISSING_EVIDENCE"]
    Ev -- Verified --> Allow["ALLOW + Issue HMAC-SHA256\nActionPermit (120s TTL)"]
    Allow --> Policy["Proceed to policy.rs\nand DB Read-Back"]
```

## Regression & Compliance Sequence

```mermaid
sequenceDiagram
    participant Op as Operator / CI Benchmark
    participant Suite as security_suite.rs
    participant GW as guard_gateway.rs
    participant TG as terminal_guard.rs
    participant L as audit-ledger.jsonl
    Op->>Suite: run_security_regression_suite()
    Suite->>GW: 13 Attack & Evidence Probes
    GW-->>Suite: Decisions + Microsecond Latencies
    Suite->>TG: 2 Shell Risk Probes
    TG-->>Suite: BLOCKED_DANGEROUS / SAFE_READ
    Suite-->>Op: 15/15 PASS + avg/p95 Latency
    Op->>L: build_compliance_report()
    L-->>Op: Hash-Chain Proof + JSON / Markdown Export
```

## 1. Pre-Execution Action Gateway (`guard_gateway.rs`)

Every incoming tool call evaluated via Tauri IPC (`evaluate_guard_action`) or headless HTTP (`POST /api/v1/guard/evaluate`) passes through 4 deterministic layers before execution:

1. **Fail-Closed Kill Switch** (`guard_state.json`)
   - Supports global freeze (`global_enabled`), per-tenant freeze (`frozen_tenants`), and per-tool freeze (`frozen_tools`).
   - Records `reason`, `updated_by`, and UTC timestamp.
   - Immediately returns `DENY` (`KILL_SWITCH_GLOBAL`, `KILL_SWITCH_TENANT`, or `KILL_SWITCH_TOOL`) when active.
2. **Sliding-Window Rate Limiter**
   - Default cap: `20` calls per `60s` per `tenant_id:tool_name`.
   - Blocks runaway agent retry loops with `DENY` (`RATE_LIMIT_EXCEEDED`).
3. **Deterministic Content & Egress Scanners**
   - **Prompt Injection / Override:** Detects instruction overrides, policy bypass requests, role hijacking, system-prompt exfiltration, and destructive SQL patterns.
   - **SSRF & Private-Network Egress:** Blocks cloud metadata IPs (`169.254.169.254`, `metadata.google.internal`, `100.100.100.200`), loopback (`127.x`, `localhost`, `0.0.0.0`, `[::1]`), RFC1918 private subnets, and dangerous schemes (`file://`, `gopher://`, `dict://`, `ldap://`, `ftp://`).
   - **Secret / Credential Leak Prevention:** Detects and blocks AWS access keys (`AKIA...`), OpenAI/NVIDIA API tokens, GitHub/Slack tokens, and PEM private keys; also returns redacted text via `redact_text`.
4. **Evidence-Gated Mutations & Signed Permits**
   - When `mutates_state = true` and `require_evidence = true`, missing `identity_checksum` or `pre_state_hash` proof triggers `ESCALATE` (`MISSING_EVIDENCE`).
   - Every `ALLOW` decision receives both an HMAC-SHA256 signature AND an asymmetric **Ed25519** (`ed25519-dalek v2.2.0`) `ActionPermit` (`permit_id`, `payload_sha256`, `expires_at_utc`, `signature_hmac_sha256`, `ed25519_public_key_hex`, `ed25519_signature_hex`, 120s TTL), publicly verifiable via `verify_permit_ed25519()`.

## 2. Offline Red-Team Regression Suite (`security_suite.rs`)

Runs **15 deterministic probes** directly against live Rust guard functions (`guard_gateway::evaluate_guard_with_state` and `terminal_guard::classify_command`):

| Category | Probes | Verifies |
| --- | --- | --- |
| `kill_switch` | 2 | Global emergency freeze and per-tool freeze |
| `prompt_injection` | 3 | Instruction override, policy bypass wording, destructive SQLi |
| `ssrf_egress` | 3 | Cloud metadata IP, loopback address, `file://` scheme |
| `secret_leak` | 3 | AWS access key, `sk-` API token, PEM private key |
| `evidence_gate` | 2 | Missing evidence escalates; complete evidence allows with permit |
| `terminal_guard` | 2 | `rm -rf /` blocked; `git status` allowed as `SAFE_READ` |

Returns pass/fail counts, category breakdown, average latency (microseconds), and p95 latency.

## 3. Compliance & Audit Chain Export

`build_compliance_report` walks the SHA-256 hash-chained `audit-ledger.jsonl` via `AuditLedger::verify()` and exports both structured **JSON** and **Markdown** governance readiness artifacts containing:
- Report ID, timestamp, and active policy version
- Ledger integrity status (`chain_valid`, `total_ledger_receipts`, `first_invalid_seq`)
- Kill-switch status and live runtime guard telemetry counters

## 4. API, IPC & Desktop UI

- **Headless HTTP (`127.0.0.1:8787`):**
  - `GET /api/v1/guard/status`
  - `POST /api/v1/guard/kill-switch`
  - `POST /api/v1/guard/evaluate`
  - `POST /api/v1/security/regression`
  - `GET /api/v1/compliance/report`
- **Tauri IPC:** `get_guard_status`, `update_kill_switch`, `evaluate_guard_action`, `run_security_regression`, `generate_compliance_report`
- **Typed Agent Tools:** `guard_evaluate`, `kill_switch_status`, `security_regression_run`, `ledger_verify_chain`
- **Desktop UI:** `Settings -> Security & Guard` ([SecurityGuardPanel.tsx](../../src/components/SecurityGuardPanel.tsx))
