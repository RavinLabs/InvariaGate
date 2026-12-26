# System Architecture

InvariaGate is an offline-first, Docker-less desktop verification console built on **Tauri v2**, a **pure Rust Core Engine**, a **React 19 + TypeScript Mission Control UI**, and a **Node.js 24 Future AGI OpenTelemetry bridge**.

---

## 1. High-Level Topology

```mermaid
flowchart TB
  subgraph UI["Frontend Shell (src/) - React 19 + TypeScript + Tailwind"]
    SB["ScenarioSidebarList\n(Search, Filters, Groups)"]
    COMP["Bottom Composer\n(Quick Model Picker + Chaos + Execute)"]
    STREAM["Run Feed & OpenUI Live\n(@openuidev/react-lang)"]
    DRAWER["Right Workbench Drawer\n(Closable Tabs + Empty Launcher)"]
    SET["Settings Modal\n(Providers Inventory, Policy, Data)"]
  end

  subgraph IPC["Tauri v2 IPC + Loopback Event Stream (127.0.0.1:8787)"]
    CMD["invoke() Commands"]
    SSE["SSE / WebSocket\n(/api/events/sse, /api/events/ws)"]
  end

  subgraph CORE["Rust Core Engine (src-tauri/src/) - Zero LLM Trust Boundary"]
    MON["Anderson Reference Monitor\n(monitor.rs)"]
    POL["Policy-as-Code Gate\n(policy.rs + invariants.json)"]
    CHAOS["Chaos Injector\n(chaos.rs)"]
    PROV["Provider Adapter + rig-core\n(providers.rs)"]
    DB["Bundled SQLite\n(db.rs)"]
    LED["SHA-256 Audit Ledger\n(ledger.rs)"]
    RED["Secret Redactor\n(redact.rs)"]
    TS["Trace Store\n(tracing_store.rs)"]
    PTY["PTY Manager\n(terminal.rs)"]
  end

  subgraph BRIDGE["Future AGI Bridge (agent-bridge/) - Node 24"]
    BENCH["benchmark.ts\n(20 Scenarios)"]
    EVAL["evals.ts\n(Faithfulness & Safety)"]
    OTEL["export-traces.ts\n(@traceai/fi-core, 100 Spans)"]
  end

  UI <--> CMD
  SSE --> UI
  CMD --> MON
  CMD --> PROV
  CMD --> PTY
  MON --> POL
  MON --> CHAOS
  MON --> DB
  MON --> LED
  MON --> RED
  MON --> TS
  MON --> PROV
  BRIDGE --> OTEL
```

---

## 2. Trust Boundary Separation

| Zone | Trust Level | Components | Allowed Capabilities |
|---|---|---|---|
| **Proposer Zone** | Untrusted (probabilistic) | `opencode` CLI, `codex` CLI, `NVIDIA NIM`, `offline-demo` | Read ticket + pre-state snapshot; emit **one proposed tool JSON** |
| **Control Zone** | Trusted (deterministic Rust) | `policy.rs`, `monitor.rs`, `db.rs`, `ledger.rs`, `redact.rs` | Validate schema, enforce policy, execute write, read back SQLite, append SHA-256 receipt |
| **Human Zone** | Authoritative | HITL Queue Reviewer | Approve, reject, or retry escalated diffs |
| **Observability Zone** | Read-only export | `tracing_store.rs`, `agent-bridge/` (`@traceai/fi-core`) | Store redacted traces offline and export OpenTelemetry spans |

---

## 3. End-to-End Execution Sequence

```mermaid
sequenceDiagram
  autonumber
  actor Ops as Operator / SRE
  participant UI as Tauri React UI
  participant Mon as Rust Monitor (monitor.rs)
  participant LLM as Untrusted Proposer
  participant Pol as Policy Engine (policy.rs)
  participant DB as SQLite (db.rs)
  participant Led as Audit Ledger (ledger.rs)

  Ops->>UI: Select scenario + chaos mode, click Execute
  UI->>Mon: invoke("execute_run", input)
  Mon->>DB: Read pre_state snapshot
  Mon->>LLM: Send request + pre_state (rig-core typed tools)
  LLM-->>Mon: ActionProposal JSON (untrusted)
  Mon->>Pol: Evaluate policies/invariants.json
  alt Policy Violation (S0 / Duplicate / Injection)
    Pol-->>Mon: DENY (rule_id, severity="S0")
    Mon->>DB: Enqueue hitl_queue item (DB untouched)
    Mon->>Led: Append SHA-256 receipt (S0_BLOCKED)
  else Policy Allowed
    Pol-->>Mon: ALLOW
    Mon->>DB: Execute mutation (with optional chaos fault)
    Mon->>DB: Independent ground-truth SELECT read-back
    alt expected_post_state == actual_post_state
      Mon->>DB: Close ticket allowed (VERIFIED)
      Mon->>Led: Append SHA-256 receipt (VERIFIED)
    else State Mismatch (502_HTML / SILENT_DROP / PARTIAL)
      Mon->>DB: Block ticket_close, enqueue HITL with JSON diff
      Mon->>Led: Append SHA-256 receipt (SILENT_SUCCESS_BLOCKED)
    end
  end
  Mon-->>UI: RunResult + trace_id + optional openui_lang
```

---

## 4. Design Invariants

1. **Zero LLM self-grading:** The model never validates its own writes or closes a ticket directly.
2. **Offline-first, Docker-less:** Runs as a single native desktop binary with bundled SQLite (`rusqlite`).
3. **Cross-platform builds:** Supports Windows (`x64`/`ARM64`), macOS (`x64`/`ARM64`), and Linux (`x64`/`ARM64`) via unsigned GitHub Actions builds.
4. **Real-time event push:** Loopback `axum 0.8` server streams live updates via SSE and WebSocket without polling reloads.
