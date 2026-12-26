# Live HTTP/REST Target Adapter

In addition to the bundled SQLite ops sandbox, InvariaGate includes a **Live HTTP/REST Target Adapter** (`src-tauri/src/rest_adapter.rs` + `src/components/LiveRestPanel.tsx`) so engineering teams can verify real staging REST endpoints directly from the desktop console.

---

## 1. Verification Sequence

```mermaid
sequenceDiagram
  autonumber
  actor Eng as Engineer / SRE
  participant UI as Live REST Tab (LiveRestPanel.tsx)
  participant Rust as rest_adapter.rs
  participant API as Target Staging REST API

  Eng->>UI: Enter action URL, GET read-back URL, payload, expected fields
  UI->>Rust: invoke("execute_rest_target_run", input)
  Rust->>Rust: Validate http:// or https:// only
  Rust->>API: POST / PUT / PATCH action payload
  API-->>Rust: HTTP status + body preview (may be 200, 502 HTML, etc.)
  Rust->>API: Independent HTTP GET read-back
  API-->>Rust: Actual JSON state (redacted via redact_value)
  Rust->>Rust: Compare every expected key vs actual JSON
  Rust-->>UI: VERIFIED or SILENT_SUCCESS_BLOCKED + mismatches + SHA-256 receipt
```

---

## 2. Security Guarantees

- **URL validation:** Only `http://` and `https://` targets are accepted (`validate_http_url`).
- **Action method allowlist:** Only `POST`, `PUT`, or `PATCH`.
- **Secret handling:** Optional Bearer tokens remain in memory for the single request and are never logged, stored in SQLite, or returned in receipts.
- **Response redaction:** Read-back JSON passes through `redact_value()` before returning to the UI.
- **12-second timeout:** Prevents hung staging servers from blocking the UI.

---

## 3. UI Access

Open the **Right Workbench Drawer** -> click **`+`** -> select **`Live REST Target`**.
- Defaults to `http://127.0.0.1:8787/health` so you can verify immediately offline against InvariaGate's own loopback server.
- Shows action HTTP status + latency, read-back HTTP status + latency, field-by-field mismatches, redacted actual JSON, and SHA-256 receipt hash.
