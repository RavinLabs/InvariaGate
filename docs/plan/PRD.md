# InvariaGate - Product Requirements Document (PRD)

**Version:** 1.0  
**Status:** Approved for Build  
**Target Event:** Future AGI Hacks (Geek Room x Future AGI, Track 04: Customer Support and Experience)  
**Submission Deadline:** 07 Jan 2027, 07:29 PM GMT+1 (11:59 PM IST)  
**Product Type:** Offline-first, Docker-less desktop and local console application  

---

## 1. Executive Summary

Modern LLM models are strong at text generation and reading comprehension, yet autonomous AI agents still fail frequently when executing multi-step, state-changing operations against real backends. Industry benchmarks from 2025 and 2026 show two critical production failure modes:

1. **Outcome Hallucination ("Silent Success"):** An agent calls an external API or tool, receives a malformed error (for example an HTTP 502 HTML payload or a silent validation drop returning HTTP 200), misinterprets it as success, and tells the operator or customer "Done" while the actual database state never changed.
2. **Escalation Deficit (S0 Unauthorized Actions):** Agents fail to recognize policy boundaries and execute irreversible or high-risk mutations instead of escalating to a human reviewer.

**InvariaGate** is an offline-first, Docker-less runtime verification console and reference monitor for autonomous operations agents. It decouples the untrusted LLM agent from backend execution using an out-of-context Rust Reference Monitor, Policy-as-Code invariants, deterministic post-execution database read-back verification, a tamper-evident SHA-256 audit ledger, built-in trajectory and context tracing, and native Future AGI observability and evaluation integration.

---

## 2. Target Users

| User Persona | Core Pain Today | How InvariaGate Helps |
|---|---|---|
| **Support & Ops Engineering Teams** | Support agents hallucinate refunds, account unlocks, or ticket closures during transient API failures. | Enforces hard policy limits and verifies actual DB state before reporting resolution. |
| **AI Platform / Reliability Engineers** | Debugging multi-step agent runs requires stitching logs across LLM APIs, tool payloads, and DB mutations. | Unifies full LLM trajectories, prompt contexts, API payloads, state diffs, and Future AGI trace IDs in one offline console. |
| **Security & Compliance Reviewers** | Standard LLM chat logs are mutable and cannot prove what an agent actually modified. | Provides append-only SHA-256 hash-chained audit receipts with one-click integrity verification. |
| **Hackathon Judges & Evaluators** | Most demos rely on brittle cloud setups, API keys, or faked happy-path recordings. | Runs locally with zero Docker, ships with an offline Chaos Lab, and supports live CLI or API providers. |

---

## 3. Product Principles

1. **Zero LLM Self-Grading:** The acting LLM never certifies its own success. Verification is always performed by deterministic code inspecting the real target state.
2. **Offline-First, Zero Docker:** Direct desktop installation via Tauri v2 with bundled SQLite. No container runtime, external database, or cloud dependency required to run core workflows.
3. **Provider-Agnostic Execution:** Supports local on-device CLIs (`opencode`, `codex`), hosted OpenAI-compatible APIs (`NVIDIA NIM API`), and a deterministic offline demo provider.
4. **Full Internal Observability:** Every prompt, context slice, tool call, raw API response, latency metric, and policy decision is stored locally and optionally exported to Future AGI.
5. **Real Failure Testing:** Ships with an explicit Chaos Injector so operators can reproduce HTTP 502 HTML errors, silent drops, duplicate writes, partial mutations, and stale version conflicts on demand.

---

## 4. Scope & Requirements

### 4.1 Functional Requirements (Must-Have for v1.0)

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| **FR-01** | **Multi-Provider Adapter** | User can select `opencode` CLI, `codex` CLI, `NVIDIA NIM API`, or `offline-demo` inside Settings with runtime availability detection. |
| **FR-02** | **Stateful Operations Backend** | Bundled SQLite database storing realistic entities: `accounts`, `roles`, `subscriptions`, `orders`, and `tickets`. |
| **FR-03** | **Pre-Tool Policy Guard** | Evaluates every proposed action against `policies/invariants.json` outside the LLM context window. Blocks S0 violations before execution. |
| **FR-04** | **Chaos Injection Engine** | Per-request toggles for `502_HTML`, `SILENT_DROP`, `DUPLICATE_WRITE`, `PARTIAL_MUTATION`, and `STALE_VERSION`. |
| **FR-05** | **Post-Tool State Verifier** | Independently reads back the target SQLite row after execution and compares `actual_state` against `expected_state`. Blocks false completion claims. |
| **FR-06** | **Human-in-the-Loop (HITL) Queue** | Policy blocks and state mismatches enter a persistent approval queue supporting `Approve`, `Reject`, and `Retry` with exact JSON diffs. |
| **FR-07** | **Tamper-Evident Audit Ledger** | Every run appends a SHA-256 hash-chained JSONL receipt. `Verify Chain` action detects any single-byte modification. |
| **FR-08** | **Built-In Terminal & CLI Panel** | Embedded terminal panel streams live `opencode`/`codex` commands, monitor logs, and benchmark output inside the desktop app. |
| **FR-09** | **Trajectory & Context Inspector** | Displays full step-by-step trace: system prompt, context window snapshot, tool inputs, raw API responses, token/latency counts, and verifier diffs. |
| **FR-10** | **20-Scenario Benchmark & Evals** | One-click runner compares `Baseline (Unverified)` vs `InvariaGate (Verified)` across 20 scenarios and outputs structured metrics plus Future AGI trace links. |
| **FR-11** | **Future AGI Integration** | Sends OpenTelemetry spans via `@traceai/fi-core` (when `FI_API_KEY` and `FI_SECRET_KEY` are configured) and supports faithfulness/outcome evaluation scoring. |

### 4.2 Non-Functional Requirements

| Category | Target |
|---|---|
| **Deployment** | Direct installer / local binary (Tauri v2). Zero Docker dependency. |
| **Offline Capability** | Full UI, SQLite state, Chaos Lab, Audit Ledger, and Trajectory Inspector work offline. |
| **Security** | API keys stored in local OS keyring or gitignored `.env`. No secrets logged in audit ledger or traces. |
| **Monitor Overhead** | Under 5 ms deterministic policy + DB read-back verification latency (excluding LLM inference time). |
| **Reliability** | Bounded retry limit (max 2 retries) and explicit circuit breaker to prevent infinite agent loops. |

### 4.3 Explicit Non-Goals (Out of Scope for v1.0)

- Multi-user cloud SaaS authentication, billing, or tenant isolation.
- Docker Compose or Kubernetes deployment manifests.
- Generic PDF/RAG document chatbot features.
- Rebuilding existing repositories (`SynEvid`, `Corridor-Audit`, or `AverQel`).
- Large unverified multi-agent swarms (more than the minimal role-separated topology in `docs/AGENT-TOPOLOGY.md`).

---

## 5. Hackathon Judging Rubric Alignment (100 + 10 Bonus)

| Criterion | Weight | Concrete Evidence Delivered by InvariaGate |
|---|---|---|
| **Real problem, real value** | 25% | Targets documented 2025-2026 production agent failure modes (Silent Success and S0 unauthorized mutations). |
| **Works live** | 25% | Offline desktop console executes real SQLite writes, live Chaos fault injection, real CLI/API providers, and live HITL approvals. |
| **Doesn't hallucinate** | 25% | Deterministic read-back compares `LLM Claimed State` vs `Actual DB Ground Truth`; blocks false "Done" responses with zero LLM self-grading. |
| **Agent design** | 25% | Clean separation: untrusted Proposer Agent, out-of-context Rust Reference Monitor, bounded Retry Coordinator, HITL queue, and SHA-256 ledger. |
| **Bonus: Future AGI** | +10 | Delivers (1) full step-by-step `traceAI` trace, (2) 20-scenario eval scores, and (3) one documented Before -> After fix driven by trace/eval evidence. |

---

## 6. Related Documentation

- `docs/TECH-STACK.md`: Complete backend, frontend, desktop shell, CLI, and observability stack.
- `docs/ARCHITECTURE.md`: System architecture, data flows, and security boundaries.
- `docs/DATABASE-AND-SCHEMAS.md`: SQLite DDL, policy schema, trace span schema, and audit receipt schema.
- `docs/FRONTEND-DESIGN.md`: UI layout, screens, built-in terminal design, and component specifications.
- `docs/TRACING-AND-EVALS.md`: Internal trajectory tracking, API tracking, context tracking, and Future AGI +10 bonus plan.
- `docs/AGENT-TOPOLOGY.md`: Agent and sub-agent design decisions and role boundaries.
- `docs/IMPLEMENTATION-PLAN.md`: Phased build schedule from Dec 25, 2026 to Jan 7, 2027.
