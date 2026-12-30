# Future AGI Omega vs InvariaGate

Honest, end-to-end architectural comparison between **Future AGI Omega** (`future-agi/omega`, Apache 2.0 TypeScript framework) and **InvariaGate** (pure Rust + Tauri v2 zero-trust runtime verification console).

> **Summary:** Omega and InvariaGate solve complementary layers. Omega excels at durable multi-day crash recovery and long-horizon memory. InvariaGate focuses on deterministic Rust verification, zero-trust security gates, ground-truth DB read-back proof, visual HITL approval diffs, and cryptographic audit receipts, integrated live into Future AGI Cloud (`Track 3: Beat our agent`).

---

## Side-by-Side Architecture Matrix

| Layer | Future AGI Omega (`future-agi/omega`) | InvariaGate (`src-tauri/src/` + `src/`) | Strength |
| --- | --- | --- | --- |
| **Core Runtime** | TypeScript (Node.js) server framework + Python client | Pure Rust native offline-first desktop binary + Axum HTTP/SSE sidecar (0 Docker) | InvariaGate (`0.059 ms`) |
| **Primary Mission** | Long-running proactive agent teams (hours/days/weeks) | Zero-trust runtime verification & Anderson Reference Monitor | Complementary |
| **Crash Recovery** | Full durable workflow crash recovery across server restarts | SQLite checkpoints (`worker_control.rs`), HITL pause/auto-resume & MCP replay on approve (not mid-token OS kill recovery) | Omega |
| **Long-Horizon Memory** | Native Omega Memory layer (pluggable stores, 10M+ tokens, update/forget) | SQLite trace/inbound/workflow history + optional MCP `stdio-memory` server | Omega |
| **Proactive Triggers** | Webhooks, schedules, Slack & WhatsApp events | `ingest.rs` (14 webhook normalizers + custom slugs) + `scheduler.rs` (`scheduler.db` Cron & 15s Heartbeat) | Tie (Both live) |
| **Multi-Agent Orchestration** | Lead agents, task trees, parallel crews, shared spend budgets | `agent_orchestrator.rs` (10-round streaming loop + `tokio::join!` subagents + P0/P1/P2 Workers) | Complementary |
| **MCP Ecosystem** | Virtual MCP router with prompt-token optimization | `@composio/core` (1,000+ paginated toolkits) + `stdio` JSON-RPC (60s `tools/list` cache) + HITL replay | InvariaGate (GUI + HITL) |
| **Safety, Guardrails & Proof** | Verified execution checks + spend ledger | Zero-LLM `guard_gateway.rs`, `policy.rs`, DB read-back (`0.0%` silent success), HMAC/Ed25519 permits, 15/15 red-team suite, SHA-256 ledger | InvariaGate |
| **Human-in-the-Loop (HITL)** | Code-level workflow controls | Visual Approval Queue with `Before / Expected / Actual (DB)` diff table, reviewer note, auto-resume & MCP replay | InvariaGate |
| **Future AGI Evals & Tracing** | Native ecosystem integration | `@traceai/fi-core` (120 live batched spans) + `agent-learning-kit==0.3.8` (`trajectory_match: 100.0`) + `fi_exporter.rs` OTLP + `Turing Large` `PASS` evals | Both strong |
| **Operator UI** | Developer SDK / server framework | Dual-theme Tauri v2 Mission Control (7 live pages, PTY dock, OpenUI Copilot, demo login) + `web/` docs site | InvariaGate |

---

## Verified InvariaGate Production Metrics (`7ca0988`)

- **Benchmark `v2.0.0`:** `11 / 11` SLA gates PASS (`benchmark/results/latest.json`)
- **Automated Tests:** `93 / 93` passing (`55` Rust unit + `11` Rust E2E + `27` Vitest)
- **Safety:** `0.0%` silent success, `0.0%` S0 unauthorized rate, `1.000` faithfulness, `15 / 15` security probes
- **Performance:** `0.059 ms` avg verify, HMAC-SHA256 `p95 = 8.9 us`
- **Future AGI Cloud (`invariagate-hackathon`):** `120 / 120` live redacted spans + `trajectory_match: 100.0` (`e4f30ee4-a673-49d2-94b0-2ea569c948b2`)
