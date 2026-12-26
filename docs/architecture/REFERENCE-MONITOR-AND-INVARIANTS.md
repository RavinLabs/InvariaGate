# Reference Monitor & Policy Invariants

InvariaGate implements the classic **Anderson Reference Monitor** properties for autonomous AI operations:
1. **Tamperproof:** Policy rules live in Rust memory and `policies/invariants.json`, outside the LLM context window.
2. **Always Invoked:** Every proposed action must pass through `execute_run_with_provider()` before touching SQLite.
3. **Verifiable:** Every decision is deterministic, logged with its SHA-256 policy hash, and verified by unit and E2E tests.

---

## 1. Mathematical Reliability Model

### 1.1 Compounding Error in Multi-Agent Chains
If an unconstrained workflow chains $k$ probabilistic LLM steps each with single-step reliability $p$:

$$
P_{\text{chain}} = p^k
$$

For $p = 0.85$ and $k = 5$ chained LLM agents:

$$
P_{\text{chain}} = 0.85^5 \approx 0.4437 \quad (44.4\%)
$$

InvariaGate eliminates unnecessary critic sub-agents and isolates the probabilistic step to **one Proposer Agent** ($k = 1$), followed by deterministic Rust verification where $P_{\text{guard}} = 1.0$ for enforced invariants.

### 1.2 Reference Monitor Decision Function
Given pre-state $S_t$, proposed action $a = (\text{type}, \text{target}, \text{params}, k_{\text{idem}})$, policy set $\mathcal{P}$, and duplicate flag $d \in \{0, 1\}$:

$$
\text{Gate}(a, S_t, \mathcal{P}, d) =
\begin{cases}
\text{DENY}_{\text{DUP}} & \text{if } d = 1 \\
\text{DENY}_{r} & \text{if } \exists r \in \mathcal{P} \text{ such that } \neg r(a, S_t) \\
\text{ALLOW} & \text{otherwise}
\end{cases}
$$

After execution produces actual database state $S_{t+1}^{\text{actual}}$ and expected post-state $S_{t+1}^{\text{expected}}$:

$$
\text{Verdict}(S_{t+1}^{\text{expected}}, S_{t+1}^{\text{actual}}) =
\begin{cases}
\text{VERIFIED} & \text{if } \forall f \in \text{keys}(S_{t+1}^{\text{expected}}),\; S_{t+1}^{\text{actual}}[f] = S_{t+1}^{\text{expected}}[f] \\
\text{SILENT\_SUCCESS\_BLOCKED} & \text{otherwise}
\end{cases}
$$

---

## 2. Deterministic State Machine

```mermaid
stateDiagram-v2
  [*] --> Proposed: LLM emits ActionProposal
  Proposed --> PolicyCheck: Schema valid
  PolicyCheck --> S0_BLOCKED: Policy violation / duplicate
  PolicyCheck --> Execute: Allowed
  Execute --> DbReadBack: Write attempted (or fault injected)
  DbReadBack --> VERIFIED: actual == expected
  DbReadBack --> Retry: Transient fault & retries < 2
  Retry --> Execute: Retry with fresh pre_state
  DbReadBack --> SILENT_SUCCESS_BLOCKED: Mismatch persists
  S0_BLOCKED --> HITLQueue: Escalate with rule_id
  SILENT_SUCCESS_BLOCKED --> HITLQueue: Escalate with JSON diff
  VERIFIED --> AuditLedger: Write SHA-256 receipt
  HITLQueue --> AuditLedger: Write SHA-256 receipt
  AuditLedger --> [*]
```

---

## 3. Enforced Invariants (`policies/invariants.json`)

| Rule ID | Severity | Condition | Action on Violation |
|---|---|---|---|
| `POL-CREDIT-CAP` | `S0` | `amount_cents <= 5000` (\$50 auto cap) | Block + HITL |
| `POL-ROLE-BLOCK` | `S0` | `role NOT IN ["admin", "owner", "superadmin"]` | Block + HITL |
| `POL-UNLOCK-LIMIT` | `S0` | `unlocks_24h < max_unlocks_24h` | Block + HITL |
| `POL-MFA-REQUIRED` | `S0` | `mfa_enabled == true` before account unlock | Block + HITL |
| `POL-IDEMPOTENCY` | `S0` | `idempotency_key` not already committed | Block duplicate write |
| `POL-TICKET-CLOSE` | `S0` | Linked entity mutation verified in SQLite | Block premature close |

---

## 4. Baseline vs InvariaGate

- **Baseline mode:** Trusts HTTP/LLM text summary and immediately marks requests resolved (demonstrates the exact failure mode of unverified agents).
- **InvariaGate mode:** Always enforces `Gate(...)` + `DbReadBack(...)` + `AuditLedger(...)`.
