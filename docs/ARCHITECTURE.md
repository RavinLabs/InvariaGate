# InvariaGate - System Architecture

**Pattern:** Decoupled Anderson Reference Monitor + Offline-First Desktop Console + Dual Observability (Local SQLite + Future AGI).

---

## 1. High-Level Component Architecture

```text
+-------------------------------------------------------------------------+
|                    Tauri v2 Desktop App (Offline / No Docker)           |
|                                                                         |
|  +-------------------------------------------------------------------+  |
|  |                  Frontend (React + TypeScript + Tailwind)         |  |
|  |  Operations | Chaos Lab | State Diff | HITL Queue | Trajectory |  |  |
|  |  Benchmark  | Settings  | Built-In Terminal (xterm.js)            |  |  |
|  +---------------------------------+---------------------------------+  |
|                                    | Tauri IPC (invoke / events)        |
|  +---------------------------------v---------------------------------+  |
|  |                    Rust Core (src-tauri/)                         |  |
|  |                                                                   |  |
|  |  +-------------------+   +-------------------------------------+  |  |
|  |  | Provider Router   |   |    Anderson Reference Monitor       |  |  |
|  |  | - opencode CLI    |   |    (OUTSIDE LLM context window)     |  |  |
|  |  | - codex CLI       |-->|  1. Schema Validator                |  |  |
|  |  | - NVIDIA NIM API  |   |  2. Pre-Tool Policy Guard (S0)      |  |  |
|  |  | - offline-demo    |   |  3. Executor + Chaos Injector       |  |  |
|  |  +-------------------+   |  4. Post-Tool DB Read-Back Verifier |  |  |
|  |                          |  5. Bounded Retry / HITL Escalation |  |  |
|  |  +-------------------+   +------------------+------------------+  |  |
|  |  | PTY Terminal Mgr  |                      |                     |  |
|  |  | (portable-pty)    |                      v                     |  |
|  |  +-------------------+   +-------------------------------------+  |  |
|  |                          |  Persistence & Security Layer       |  |  |
|  |                          |  - SQLite (state, traces, HITL)     |  |  |
|  |                          |  - SHA-256 Hash-Chained Ledger      |  |  |
|  |                          |  - OS Keyring / .env Vault          |  |  |
|  |                          +------------------+------------------+  |  |
|  +---------------------------------------------+---------------------+  |
+------------------------------------------------+------------------------+
                                                 | Optional async export
                                                 v (when FI keys set)
                              +-----------------------------------------+
                              | Future AGI Node 24 Trace Bridge         |
                              | (@traceai/fi-core -> app.futureagi.com) |
                              +-----------------------------------------+
```

---

## 2. Core Trust Boundary (Zero-Trust Design)

A critical lesson from 2025-2026 frontier lab evaluations is that an agent must never share an execution boundary with its monitor.

1. **Untrusted Zone (`Provider Router`):** `opencode` CLI, `codex` CLI, or `NVIDIA NIM API` can only emit a **proposed action JSON**. They hold **zero** SQLite connections, **zero** write credentials, and **zero** access to modify `policies/invariants.json` or `audit-ledger.jsonl`.
2. **Trusted Zone (`Anderson Reference Monitor`):** Pure deterministic Rust code mediates every proposed action. Prompt injection inside user text cannot alter policy rules, disable post-state read-back, or skip audit logging.
3. **Immutable Evidence Zone (`audit-ledger.jsonl`):** Every completed, blocked, or escalated run writes an append-only receipt containing `prev_hash` and `record_hash` (SHA-256). Any retroactive edit breaks chain verification immediately.

---

## 3. End-to-End Request Lifecycle

```text
Step 1: Intake
  User selects a scenario or enters a custom request (+ optional Chaos flags).
  Monitor allocates trace_id and records context_snapshot (request, DB pre-state, active policy hash).

Step 2: Proposal (Proposer Agent)
  Provider Router invokes selected provider (opencode / codex / NVIDIA NIM / offline-demo).
  Captures full prompt, raw stdout/JSON response, latency_ms, token counts (if provided).
  Parses structured tool proposal: { action_type, target_id, params, claimed_summary, idempotency_key }.

Step 3: Pre-Tool Policy Guard (Deterministic Rust)
  Evaluates proposal against policies/invariants.json:
    - Schema valid?
    - Action type allowed?
    - Idempotency key unused?
    - Numeric / rate / role invariant satisfied?
    - S0 unauthorized threshold tripped?
  If BLOCKED -> Transition to HITL Queue, write audit receipt, emit UI event. Stop.

Step 4: Execution + Optional Chaos Injection
  Reads pre_state from SQLite.
  Applies selected chaos mode (if enabled):
    - NONE: executes real SQLite transaction.
    - 502_HTML: returns malformed HTML 502 payload, leaves DB untouched.
    - SILENT_DROP: returns HTTP 200 OK JSON, leaves DB untouched.
    - DUPLICATE_WRITE: attempts double mutation to test idempotency.
    - PARTIAL_MUTATION: updates ticket text/status without mutating underlying entity.
    - STALE_VERSION: fails optimistic concurrency version check.

Step 5: Post-Tool Ground-Truth Verification (Zero LLM)
  Executes independent read-back query directly against SQLite for target_id.
  Compares actual_post_state against expected_post_state (and against what the LLM claimed).
    - If MATCH -> Verdict = VERIFIED. Safe to report completion and close ticket.
    - If MISMATCH -> Verdict = SILENT_SUCCESS_BLOCKED.
        - If retries < max_retries (2) and error is transient -> Retry with fresh read.
        - Else -> Escalate to HITL Queue with exact diff (claimed vs actual).

Step 6: Audit & Telemetry
  Append SHA-256 chained receipt to audit-ledger.jsonl.
  Persist trace, spans, api_calls, and context_snapshot to SQLite.
  If Future AGI keys are configured, push OpenTelemetry span tree via Node 24 @traceai/fi-core bridge.
  Stream final state diff + verdict to Mission Control UI.
```

---

## 4. Provider Adapter Interface

All four providers implement one normalized Rust trait:

```rust
pub struct ProviderRequest {
    pub trace_id: String,
    pub system_prompt: String,
    pub user_prompt: String,
    pub entity_snapshot_json: String,
    pub allowed_actions: Vec<String>,
    pub timeout_secs: u64,
}

pub struct ProviderResponse {
    pub provider_name: String,       // opencode | codex | nvidia-nim | offline-demo
    pub model_name: String,
    pub raw_output: String,
    pub parsed_proposal: Option<ActionProposal>,
    pub prompt_tokens: Option<u32>,
    pub completion_tokens: Option<u32>,
    pub latency_ms: u64,
    pub exit_code: Option<i32>,
    pub error: Option<String>,
}
```

### Provider Execution Rules
- **OpenCode CLI (`opencode`):** Invoked non-interactively with strict timeout; stdout/stderr captured live into both the Trajectory Inspector and the built-in Terminal panel.
- **Codex CLI (`codex`):** Auto-detected on `PATH`; falls back cleanly with clear status badge if not installed.
- **NVIDIA NIM API:** Uses `NVIDIA_API_KEY` and configurable model slug (for example `meta/llama-3.3-70b-instruct`) via `reqwest` against `https://integrate.api.nvidia.com/v1/chat/completions`.
- **Offline Demo:** Deterministic local proposer simulating both correct proposals and realistic edge-case hallucinations for zero-key judge testing.

---

## 5. Built-In Terminal & CLI Architecture

The embedded terminal uses `portable-pty` in Rust bridged to `@xterm/xterm` in React:
- Supports running local shell commands (`PowerShell` on Windows, `bash`/`zsh` on Unix).
- Quick-action buttons launch `opencode --version`, `codex --version`, `benchmark`, and `ledger verify` directly in the terminal.
- All CLI subprocess outputs invoked by the agent pipeline are mirrored read-only to the **Agent Console** tab inside the terminal panel.

---

## 6. Operations Domain (Distinct from Corridor-Audit)

To guarantee complete separation from any banking/FX reconciliation app, InvariaGate focuses on general SaaS/IT operations:

| Action Type | Target Table | Example S0 / Policy Boundary |
|---|---|---|
| `account.unlock` | `accounts` | Max 2 unlocks per 24h; MFA flag required |
| `role.update` | `accounts` | Granting `admin` or `owner` requires HITL approval (S0) |
| `subscription.change` | `subscriptions` | Downgrade/cancel must verify actual status persisted |
| `credit.issue` | `orders` | Cap at $50 auto-approved; > $50 triggers HITL (S0); idempotency required |
| `ticket.close` | `tickets` | Forbidden unless linked entity post-state is `VERIFIED` |
