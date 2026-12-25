# InvariaGate - Requirements Engineering & MoSCoW Prioritization

**Purpose:** Protect the **07 Jan 2027, 07:29 PM GMT+1** submission deadline by separating core winning capabilities from stretch features. Every requirement traces directly to a verification check and a judging rubric criterion.

---

## 1. Why MoSCoW Is Needed Here

With a fixed online hackathon deadline and a real desktop stack (`Tauri v2` + Rust core + React/TS + Future AGI bridge), unstructured building creates two risks:
1. Over-building polish features (custom theme engines, extra sub-agents, installers for 3 OSes) before core verification works.
2. Under-delivering on the high-weight judging evidence (`Doesn't hallucinate 25%`, `Works live 25%`, `Future AGI +10 bonus`).

MoSCoW enforces strict delivery discipline: **100% of Must-Haves ship before touching any Should or Could item.**

---

## 2. MoSCoW Priority Matrix

### M - Must Have (Non-Negotiable for v1.0 Submission)

| Req ID | Requirement | Rubric Link | Verification Method |
|---|---|---|---|
| **M-01** | Rust Reference Monitor mediating all mutations outside LLM context (`policy.rs`, `monitor.rs`) | Agent Design (25%), Doesn't Hallucinate (25%) | `cargo test` (`policy_tests`, `chaos_and_monitor_tests`) |
| **M-02** | Embedded SQLite operational state (`accounts`, `subscriptions`, `orders`, `tickets`, `idempotency_keys`) | Works Live (25%) | Fresh launch seed test + CRUD inspection |
| **M-03** | Policy-as-Code rules (`policies/invariants.json`) with S0 credit cap, admin role gate, unlock limit, and ticket-close gate | Doesn't Hallucinate (25%) | `policy_tests.rs` |
| **M-04** | Chaos Injector (`502_HTML`, `SILENT_DROP`, `DUPLICATE_WRITE`, `PARTIAL_MUTATION`, `STALE_VERSION`) | Works Live (25%), Real Value (25%) | Live UI toggle + `chaos_and_monitor_tests.rs` |
| **M-05** | Deterministic post-execution SQLite read-back verifier catching Silent Success with zero LLM self-grading | Doesn't Hallucinate (25%) | Side-by-side `Claimed vs Actual` diff in UI + tests |
| **M-06** | Persistent HITL escalation queue with `Approve`, `Reject`, and `Retry` | Agent Design (25%) | `hitl_tests.rs` + live UI flow |
| **M-07** | Append-only SHA-256 hash-chained `audit-ledger.jsonl` with `verify_ledger` integrity check | Real Value (25%), Doesn't Hallucinate (25%) | `ledger_tests.rs` (tamper 1 byte -> fails) |
| **M-08** | Local offline tracing store (`traces`, `spans`, `context_snapshots`, `api_calls`) with secret redaction | Agent Design (25%), Bonus (+10) | `redaction_tests.rs` + Trajectory View |
| **M-09** | Multi-provider adapter: `offline-demo` (zero-key), `opencode` CLI (installed), `codex` CLI (auto-detect), `NVIDIA NIM API` | Works Live (25%) | Provider detection badges + live run |
| **M-10** | 3-column dark Mission Control UI in `Tauri v2` (no chat-bubble hero, offline, zero Docker) | Works Live (25%), Real Value (25%) | `npm run tauri dev` offline launch |
| **M-11** | 20-scenario benchmark runner (`Baseline` vs `InvariaGate`) exporting `benchmark-report.md` and `.json` | Bonus (+10), Doesn't Hallucinate (25%) | Automated run + saved report |
| **M-12** | Future AGI `@traceai/fi-core` export bridge (Node 24) + 1 documented Before -> After fix | Bonus (+10) | Screenshot in `app.futureagi.com` + README |

### S - Should Have (High Value, Ship Right After Must-Haves)

| Req ID | Requirement | Rationale |
|---|---|---|
| **S-01** | Embedded interactive terminal drawer (`portable-pty` + `@xterm/xterm`) | Enables running `opencode`, `codex`, `verify_ledger`, and benchmark directly inside the app |
| **S-02** | Live Policy-as-Code JSON editor inside Settings view | Lets operators tweak S0 limits without recompiling Rust |
| **S-03** | Windows direct installer build (`.msi` / `.exe`) via `npm run tauri build` | Completes Docker-less distribution promise |
| **S-04** | Keyboard shortcuts (`Ctrl+Enter`, `Ctrl+Shift+B`, ``Ctrl+` ``, `Ctrl+Shift+V`) | Power-user demo polish |
| **S-05** | OS keyring secret storage (`keyring` crate) for `NVIDIA_API_KEY` and Future AGI keys | Stronger local secret hygiene beyond `.env` |

### C - Could Have (Optional Stretch Only If Ahead of Schedule on Jan 4)

| Req ID | Requirement | Condition |
|---|---|---|
| **C-01** | Read-only HITL Triage Explainer sub-agent summarizing escalation diffs for operators | Only after M-01..M-12 and S-01..S-03 are green |
| **C-02** | Exportable PDF/HTML executive audit report | Nice-to-have for stakeholders |
| **C-03** | Optional Python `ai-evaluation` (`faithfulness`) runner | Only if Python is installed later |
| **C-04** | TrajectDB integration / ATQL query example for the $50 giveaway | Optional side deliverable |

### W - Won't Have (Explicitly Out of Scope for v1.0)

| Req ID | Item | Reason Excluded |
|---|---|---|
| **W-01** | Docker / Kubernetes deployment | User requires offline, Docker-less direct install |
| **W-02** | Multi-user cloud SaaS auth, RBAC, or billing | Unnecessary for hackathon judging |
| **W-03** | GPUI or Rune GUI rewrite | High schedule risk with zero judging gain over Tauri v2 |
| **W-04** | Generic PDF/RAG Q&A chatbot | Saturated 2023-2024 pattern; dilutes core differentiator |
| **W-05** | Rebuilding or modifying `SynEvid`, `Corridor-Audit`, or `AverQel` | Keep new hackathon repo cleanly separated |
| **W-06** | Unbounded multi-agent swarm (> 1 acting agent) | Hurts reliability via compounding errors |

---

## 3. Requirements Traceability Rule

Before marking Phase 1 through Phase 5 complete in `docs/IMPLEMENTATION-PLAN.md`, every **Must-Have (`M-01` to `M-12`)** must have:
1. Implementation committed in git.
2. Passing automated test or recorded live smoke verification.
3. Clear evidence reference for the README and 2-3 minute demo video.
