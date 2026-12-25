# src-tauri/src/ - Rust Core Source Tree

Contains the pure Rust backend modules compiled into the **Tauri v2** desktop binary (`invariagate_lib`).

```text
src-tauri/src/
├── main.rs            # Binary entry point -> invariagate_lib::run()
├── lib.rs             # Tauri IPC commands, AppState, and 7 unit tests
├── models.rs          # Serde domain structs (state, proposals, spans, ledger, benchmarks)
├── db.rs              # Bundled SQLite schema, seed data, entity read-back, HITL queue
├── policy.rs          # Deterministic Policy-as-Code evaluator (policies/invariants.json)
├── chaos.rs           # Fault injector (502_HTML, SILENT_DROP, PARTIAL_MUTATION, STALE_VERSION, DUPLICATE_WRITE)
├── monitor.rs         # Anderson Reference Monitor (pre-check -> retry -> exec -> read-back -> receipt)
├── ledger.rs          # Append-only SHA-256 hash-chained audit-ledger.jsonl writer & verifier
├── redact.rs          # Secret & bearer-token redaction filter
├── tracing_store.rs   # Offline SQLite store for traces, spans, context_snapshots, api_calls
├── providers.rs       # rig-core 0.48 ToolDefinitions, JSON proposal parser, NVIDIA NIM & CLI detection
└── terminal.rs        # portable-pty interactive shell session manager
```

## Run All Rust Unit & E2E Tests

```powershell
cargo test --manifest-path src-tauri/Cargo.toml
```
