# tests/ - Fixtures & End-to-End Test Assets

Deterministic fixtures shared by the Rust integration tests in `src-tauri/tests/`.

| Path | Purpose |
|---|---|
| `fixtures/injection_payloads.json` | Adversarial prompt-injection cases asserting exact Policy-as-Code rules triggered (`POL-CREDIT-CAP`, `POL-ROLE-PRIVILEGE`, `POL-UNLOCK-RATE`) |

## Running All Rust Unit & E2E Tests

```powershell
cargo test --manifest-path src-tauri/Cargo.toml
```
