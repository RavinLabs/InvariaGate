# src-tauri/ - Rust Core Engine & Tauri v2 Shell

The trusted execution boundary of **InvariaGate**. Runs completely offline with bundled SQLite (`rusqlite`), zero Docker, and `rig-core` (`0.48.0-rc.3`) typed tool definitions.

## Folder Tree

```text
src-tauri/
├── Cargo.toml         # Crate dependencies & features
├── Cargo.lock         # Locked dependency graph
├── build.rs           # Tauri build script
├── rustfmt.toml       # Formatting rules (edition 2021, max_width 100)
├── tauri.conf.json    # Window, bundle, and icon config
├── capabilities/      # Tauri v2 capability permissions
├── icons/             # icon.png & Windows icon.ico
├── src/               # Rust core modules (see src/README.md)
└── tests/
    └── e2e_monitor.rs # 20-scenario & prompt-injection E2E tests
```

## Module Index (`src/`)

| File | Responsibility |
|---|---|
| `src/main.rs` | Binary entry point delegating to `invariagate_lib::run()` |
| `src/lib.rs` | Tauri IPC command registry, `AppState`, and 7 unit tests |
| `src/models.rs` | Strictly typed serde structs for state, proposals, traces, spans, ledger, and benchmarks |
| `src/db.rs` | Bundled SQLite schema, seed data, entity read-back, idempotency, and HITL queue |
| `src/policy.rs` | Deterministic Policy-as-Code invariant evaluator (`policies/invariants.json`) |
| `src/chaos.rs` | Fault injector (`502_HTML`, `SILENT_DROP`, `PARTIAL_MUTATION`, `STALE_VERSION`, `DUPLICATE_WRITE`) |
| `src/monitor.rs` | Anderson Reference Monitor (pre-check -> bounded retry -> execute -> DB read-back -> receipt) |
| `src/ledger.rs` | Append-only SHA-256 hash-chained `audit-ledger.jsonl` writer and integrity verifier |
| `src/redact.rs` | Secret/token redaction filter applied before DB, ledger, or cloud export |
| `src/tracing_store.rs` | Offline SQLite persistence for `traces`, `spans`, `context_snapshots`, and `api_calls` |
| `src/providers.rs` | `rig-core` typed `ToolDefinition` schemas, JSON proposal parser, NVIDIA NIM HTTP, and CLI detection |
| `src/terminal.rs` | `portable-pty` interactive shell session manager |

## Commands

```powershell
cargo test --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml --lib
```
