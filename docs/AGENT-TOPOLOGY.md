# InvariaGate - Agent & Sub-Agent Topology Decision

**Core Question:** Do we need multiple agents and sub-agents for InvariaGate?  
**Engineering Answer:** **No large agent swarm.** Use **one untrusted Proposer Agent**, **one optional Read-Only Triage Sub-Agent**, and keep **all security, policy, verification, and audit components strictly deterministic (zero LLM).**

---

## 1. Why Fewer Agents Win Here

Multi-step compounding error math explains why unnecessary sub-agents hurt reliability:
- If each LLM step has 85% accuracy, a 5-agent chain drops to `0.85^5 = 44%` end-to-end reliability.
- Adding extra LLM "critic" agents to check security still relies on probabilistic text generation and remains vulnerable to prompt injection and shared blind spots.

For a **verification-first** product judged on **Works Live (25%)**, **Doesn't Hallucinate (25%)**, and **Agent Design (25%)**, every component must justify whether it should be probabilistic (LLM) or deterministic (Rust).

---

## 2. Final Topology (Lean, Defensible, Production-Grade)

| Component | Type | Responsibility | Why This Type? |
|---|---|---|---|
| **Proposer Agent** (`opencode` / `codex` / `NVIDIA NIM`) | **LLM Agent** | Reads user request + pre-state snapshot and proposes a structured tool call JSON + draft explanation. | Natural language understanding of messy support requests requires an LLM. |
| **Retry Coordinator** | **Deterministic State Machine** (Rust) | On transient failures (`502_HTML`, `STALE_VERSION`), triggers bounded retries (max 2) with fresh DB pre-state passed back to the Proposer Agent. | Prevents infinite loops and token burn; predictable behavior. |
| **Anderson Reference Monitor** | **Deterministic Code** (Rust, zero LLM) | Validates JSON schema, checks `policies/invariants.json`, executes backend write, performs ground-truth SQLite read-back, computes diff. | Security and correctness must never depend on LLM compliance. |
| **Escalation Router** | **Deterministic Code** (Rust, zero LLM) | Sends S0 violations and unresolved mismatches to `hitl_queue` with complete context, diff, and suggested reviewer action. | Guarantees 100% policy enforcement on boundary cases. |
| **Audit Ledger Writer** | **Deterministic Code** (Rust, zero LLM) | Appends SHA-256 hash-chained receipt to `audit-ledger.jsonl`. | Immutable, verifiable evidence trail. |
| **Optional: Triage / Diff Explainer Sub-Agent** *(Phase 2 stretch only)* | **Read-Only LLM Sub-Agent** | Summarizes why a blocked HITL ticket escalated for a human operator in plain language (never executes tools, never approves actions). | Saves human reviewer time without introducing any write risk. |

---

## 3. Hard Boundary Rules

1. **No LLM can call SQLite directly.** Every mutation passes through the Rust Reference Monitor.
2. **No LLM can modify `policies/invariants.json`.** Policy changes are human-only.
3. **No LLM can mark a ticket `resolved` or `closed`.** The monitor only permits closure after `db_readback` returns `VERIFIED`.
4. **No LLM can delete or edit `audit-ledger.jsonl`.** Ledger integrity is enforced by SHA-256 chaining.
5. **No hidden autonomous loops.** Maximum retries are hardcoded to `2` in `policies/invariants.json`.

---

## 4. How to Explain This to Judges (20-Second Answer)

> "We intentionally avoided an over-engineered multi-agent swarm because compounding LLM errors kill production reliability. InvariaGate uses one untrusted Proposer Agent to interpret requests, bounded deterministic retries for transient faults, and a zero-LLM Rust Reference Monitor outside the context window for policy enforcement, ground-truth state verification, and SHA-256 audit logging."
