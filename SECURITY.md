# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in **InvariaGate**, please do not open a public issue with exploit details. Report it privately via GitHub Security Advisories on `RavinLabs/InvariaGate`.

## Security Design Guarantees

- **Out-of-Context Reference Monitor:** Policy enforcement and DB read-back verification execute in Rust outside the LLM context window.
- **Secret Redaction:** `src-tauri/src/redact.rs` and `@traceai/fi-core` `redactPiiInString` strip API keys, bearer tokens, and passwords prior to persistence or export.
- **CLI Injection Safety:** External CLI invocations use safe argument arrays rather than shell string interpolation.
- **Loopback Only:** Local runtime state remains offline on the user device; no telemetry leaves the machine without explicit Future AGI credentials.
- **Audit Integrity:** Every receipt in `audit-ledger.jsonl` is SHA-256 hash-chained and verifiable via `verify_ledger`.
