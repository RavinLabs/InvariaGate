# Omega Studio Sidecar and OpenGround (OpenUI Lang)

End-to-end technical guide to InvariaGate's pluggable agent runtime switcher (`InvariaGate Native (Rust)` or `Future AGI Omega`), the bundled `@future-agi/omega` sidecar, and the **OpenGround** A4 interactive canvas (**17 native OpenUI Lang components**).

> Zero-trust boundary: Switching between InvariaGate Native and Future AGI Omega changes the reasoning/workflow engine while keeping InvariaGate's Rust `guard_gateway`, HITL approval records, and audit ledger active. Every returned Omega output is screened by Rust `guard_gateway` before display.

---

## 1. Architecture Overview

```mermaid
flowchart LR
  UI["OpenGround & Queue UI (React 19)"] --> Toggle["Header Switch: InvariaGate | Omega"]
  Toggle --> Orch["agent_orchestrator.rs / copilot_agent.rs"]
  Orch -->|invariagate_native| Rust["Native Rust Loop (22 tools, MCP, SQLite checkpoints)"]
  Orch -->|omega| Sidecar["Bundled @future-agi/omega 1.17.1 (127.0.0.1:4100)"]
  Sidecar --> Mem["--memory-store memory.sqlite"]
  Sidecar --> Store["--store studio.sqlite"]
  Sidecar --> Log["omega-server.log"]
  Sidecar --> Guard["Rust guard_gateway output screening"]
  Rust --> Guard
```

---

## 2. Bundled Parallel Sidecar (`src-tauri/src/runtime_config.rs`)

- **Dependency:** `@future-agi/omega` (`^1.17.1`) in root `package.json`.
- **Auto-start:** `spawn_builtin_omega()` launches `omega serve` in parallel at app launch without overriding the user's selected `active_runtime`.
- **Model binding:** `bind_native_model_to_omega_specs()` replaces only the placeholder `"echo"` model with `nvidia:<NVIDIA_MODEL>` (currently verified live with `nvidia/nemotron-3-ultra-550b-a55b`).
- **Guardrail compatibility:** Keeps `no-secrets` as `"severity": "block"` (`builtin: "secrets"`) and keeps `approval-for-external-actions` as `"severity": "warn"` so Omega never rejects runs with `RUN_SETUP_REFUSED`.
- **Crash and startup logging:** Both `omega init` and `omega serve` append `stdout` and `stderr` to `<data_dir>/omega-agent/omega-server.log`.
- **Real custom tools (`tools.ts`):** `install_real_omega_tools()` replaces the default `omega-init-scaffold` stubs with grounded local implementations:
  - `search_docs`: searches local workspace docs and JSON configs (`README.md`, `AGENTS.md`, `omega.agent.json`, `invariants.json`).
  - `approval_request`: logs persisted approval records to `omega-approvals.jsonl`.
  - `create_ticket`: persists support tickets to `omega-tickets.jsonl`.
- **Safe text extraction:** `safe_text_fallback()` reads `content`, `omega_handoff` reason, and `waiting.reason`, guaranteeing raw workflow JSON envelopes never leak into the UI.
- **Byte-chunked SSE streaming:** `run_omega_turn_stream()` streams `POST /studio/v1/runs/stream` using UTF-8-safe `resp.chunk().await`, falling back cleanly to `POST /studio/v1/runs`.

---

## 3. Wired Omega Studio IPC Commands (`src-tauri/src/lib.rs`)

| IPC Command | Omega Endpoint | Purpose |
| --- | --- | --- |
| `runtime_get_config` / `runtime_save_config` | Local `runtime_config.json` | Read masked config or switch active runtime |
| `runtime_get_status` / `runtime_test_omega` | `GET /health` | Live sidecar or remote VPS/PM2 probe |
| `runtime_builtin_omega_status` / `start` / `stop` | Local process manager | Inspect, launch, or stop bundled sidecar |
| `runtime_resume_omega_run` | `POST /studio/v1/runs/{id}/resume` | Approve or reject paused Omega checkpoint |
| `runtime_omega_run_action` | `POST /studio/v1/runs/{id}/{action}` | `cancel`, `pause`, `continue`, `fork`, or `steer` |
| `runtime_omega_list_checkpoints` | `GET /studio/v1/runs/{id}/checkpoints` | Inspect durable workflow checkpoints |
| `runtime_omega_get_trace` | `GET /studio/v1/runs/{id}/trace` | Inspect Omega execution trace |
| `runtime_omega_list_evaluations` | `GET /studio/v1/runs/{id}/evaluations` | Fetch run evaluations |
| `runtime_omega_submit_feedback` | `POST /studio/v1/runs/{id}/feedback` | Submit thumbs up/down feedback score |
| `runtime_omega_list_threads` / `delete_thread` | `GET` / `DELETE /studio/v1/threads` | Server-backed Omega thread list and cleanup |
| `runtime_omega_memory_records` / `blocks` / `erase` | `/studio/v1/memory/*` | Inspect or erase cross-chat memory |

---

## 4. OpenGround and 17 Native OpenUI Lang Components

**OpenGround** lives in the left main navigation bar and opens centered at A4 portrait width (`max-w-[794px]`). It includes:
- Session switcher with inline rename and delete (`localStorage`).
- **Omega Studio** drawer with 4 live tabs: **Memory**, **Threads**, **Checkpoints**, and **Trace & Evals**.
- Per-message Omega action bar: **Approve**, **Reject**, **Continue**, **Pause**, **Cancel**, **Fork**, **Steer** (inline instruction input), **Checkpoints**, **Trace**, and **Thumbs Up / Down** feedback.
- Real Omega workflow `steps[]` timeline with timestamps, latency ms, tools called, and a grounded thinking summary.

Registered components in `src/lib/openui-invariagate.tsx` (**17 total**):
- Layout and headers: `ProofStack`, `ResponseStack`, `HeroBanner`, `SectionCard`
- Data and visuals: `MetricGrid`, `BarChart`, `StepTimeline`, `DataTable`, `FactList`, `InsightList`, `CodeSnippet`
- Interactivity: `QuickActions` (clickable follow-up prompt pills)
- Deterministic verification: `ActionVerdict`, `VerdictBanner`, `PolicyRuleCard`, `StateComparisonCard`, `ReceiptCard`

---

## 5. Verification Summary

- Rust unit tests: **71/71 PASS** (`cargo test --lib`) plus **4** and **7** integration test binaries (**82 total**)
- Vitest frontend suite: **27/27 PASS** (including all **17** OpenUI Lang components)
- Frontend main build: **0 errors, 0 chunk warnings**
- Landing page (`web/`) build: **0 errors, 0 chunk warnings**
- Security hardening: all 14 `state.db` / `state.policy` `.lock().unwrap()` sites in `src-tauri/src/lib.rs` converted to clean `lock_err()` error returns; UTF-8 byte-slice panics fixed in `copilot_agent.rs`.

---

## 6. TrajectDB, Agent Learning Kit & Unified Future AGI Hub

- **Pure-Rust TrajectDB (`src-tauri/src/traject_db.rs`):** Auto-records **InvariaGate Native**, **Omega Worker**, and **OpenGround Omega** runs into SHA-256 hash-chained `trajectories.jsonl` with `fork_at_step`, `verify_trajectory_integrity`, and `find_failure_divergence`.
- **Agent Learning Kit `0.3.8` (`agent-bridge/score_trajectory.py`):** Supports deterministic `local_trajectory_match` (`strict`, `unordered`, `subset`, `superset`) and real **`fi.alk.evals.evaluate`** metrics (`contains`, `equals`, `regex`, `is_json`, `bleu_score`, `rouge_score`, `levenshtein_similarity`).
- **Native LLM Tool Exposure (`agent_orchestrator.rs`):** Autonomous Workers can invoke `traject_list_runs`, `traject_verify_run`, `traject_find_divergence`, and `learning_kit_score` directly during reasoning.
- **Per-Run & Global Omega Memory:** Added `runtime_omega_run_memory` (`GET /studio/v1/runs/{runId}/memory`) alongside global `/studio/v1/memory/records` and `/studio/v1/memory/erase`.
- **Unified Left-Nav Hub (`src/components/FutureAgiStackPanel.tsx`):** Single **`Future AGI` (`5`)** sidebar page organizing **TrajectDB**, **Learning Kit**, **Omega Runtime**, **Omega Memory**, and **Future AGI Evals** into one clean 5-tab workspace.
