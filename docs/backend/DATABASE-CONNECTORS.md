# Database Connectors (`src-tauri/src/db_connectors.rs`)

InvariaGate supports configurable database profiles managed inside **Settings -> Databases** ([DatabaseConnectionsPanel.tsx](../../src/components/DatabaseConnectionsPanel.tsx)) and persisted locally in `db_connections.json` under the app data directory.

## Connector Probe & Verification Topology

```mermaid
flowchart LR
    UI["Settings -> Databases"] --> IPC["db_connectors.rs"]
    IPC --> Store[("db_connections.json\n(Masked Credentials)")]
    IPC --> SQLite["sqlite-bundled / sqlite-file\n(Direct rusqlite)"]
    IPC --> REST["rest (Supabase / PostgREST / Hasura)\n(HTTP GET 6s Timeout)"]
    IPC --> TCP["postgres / mysql / mongodb / redis\n(TCP Reachability Probe 4s)"]
    SQLite --> Tables["Discover Tables & Row Counts"]
    REST --> Status["HTTP Status + Latency + Preview"]
    TCP --> Reach["Host:Port Up/Down + Latency"]
```

## Supported Engine Kinds

| Kind | Verification Level | What It Actually Does |
| --- | --- | --- |
| `sqlite-bundled` | `sqlite-direct` | Opens the built-in offline `invariagate.db` via `rusqlite` and reports tables and row counts. |
| `sqlite-file` | `sqlite-direct` | Opens any external local `.db` / `.sqlite` file path via `rusqlite`, discovers all non-system tables from `sqlite_master`, and counts rows. |
| `rest` | `http-get` | Sends a real HTTP `GET` request (Supabase, PostgREST, Hasura, or custom REST API) with optional Bearer token, 6s timeout, status code, latency, and response preview. |
| `postgres` | `tcp-probe` | Parses host and port (default `5432`) and executes a real `tokio::net::TcpStream::connect` check with a 4s timeout and latency measurement. |
| `mysql` | `tcp-probe` | Parses host and port (default `3306`) and executes a real TCP reachability probe. |
| `mongodb` | `tcp-probe` | Parses host and port (default `27017`) and executes a real TCP reachability probe. |
| `redis` | `tcp-probe` | Parses host and port (default `6379`) and executes a real TCP reachability probe. |

## Honest Driver Scope

To keep cross-platform Windows, Linux, and macOS desktop builds fast and free of heavy native C drivers, `postgres`, `mysql`, `mongodb`, and `redis` run **live TCP reachability probes** in the desktop shell. For live SQL read/write verification against those engines, expose them through PostgREST, Supabase REST, Hasura, or a custom REST endpoint (`rest` mode or the Live REST Target adapter).

## Credential Security

- Raw passwords and Bearer tokens are stored locally in `db_connections.json` only.
- Before returning profiles to the frontend, `mask_connection_target` masks URI credentials as `scheme://user:****@host:port/db`.
- Profiles support a **Read-Only Safe Mode** flag (`read_only: boolean`) toggled via an animated switch in the UI.

## Tauri IPC Commands

All commands are registered in [lib.rs](../../src-tauri/src/lib.rs) and wrapped in [api.ts](../../src/api.ts):

- `list_db_connections()` -> `DbConnectionProfile[]` (always includes `bundled-sqlite` plus saved profiles)
- `save_db_connection(input)` -> `DbConnectionProfile` (creates or updates profile while preserving existing secret if omitted)
- `delete_db_connection(id)` -> `void` (`bundled-sqlite` is protected from deletion)
- `set_active_db_connection(id)` -> `void` (switches active marker across profiles)
- `test_db_connection(id)` -> `DbTestResult` (`ok`, `verification_level`, `latency_ms`, `message`, `tables`, `detail`)

## Unit Tests

Run `cargo test --manifest-path src-tauri/Cargo.toml --lib db_connectors`:

- `masks_credentials_in_connection_uris`
- `parses_host_and_port_with_default`
- `tests_real_temp_sqlite_file_and_discovers_tables`
