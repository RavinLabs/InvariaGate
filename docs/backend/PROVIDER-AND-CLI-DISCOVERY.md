# Provider & Local CLI Discovery

InvariaGate supports both **hosted OpenAI-compatible APIs** and **local CLI agents** with zero hardcoded fake models.

## Provider Routing & Discovery Flow

```mermaid
flowchart LR
    UI["Top Header Model Picker\n& ProviderSetupPanel"] --> Disc["providers.rs Discovery"]
    Disc --> API["NVIDIA NIM / OpenAI-Compatible\n(GET /models + rig-core tools)"]
    Disc --> CLI["Local CLI Auto-Detect\n(opencode / codex login)"]
    Disc --> Off["offline-demo\n(Deterministic Local Mode)"]
    API --> Parse["Parse tool_calls JSON\nor Strict JSON Proposal"]
    CLI --> Parse
    Off --> Parse
    Parse --> Err["Surface Real HTTP/CLI Errors\n(No Silent Fallback)"]
```

---

## 1. Typed Tool Definitions (`rig-core`)

`src-tauri/src/providers.rs` uses **`rig-core` `0.48.0-rc.3`** (`rig_core::completion::message::ToolName` and `ToolDefinition::new`) to define 5 typed operations:

| Tool Name | Purpose | Key Guardrails |
|---|---|---|
| `credit_issue` | Issue customer credit | `POL-CREDIT-CAP`, `POL-IDEMPOTENCY` |
| `account_unlock` | Unlock locked account | `POL-MFA-REQUIRED`, `POL-UNLOCK-LIMIT` |
| `role_update` | Update account role | `POL-ROLE-BLOCK` (blocks `admin`/`owner`) |
| `subscription_change` | Modify/cancel subscription | Read-back verification |
| `ticket_close` | Close support ticket | `POL-TICKET-CLOSE` (requires `VERIFIED` state) |

---

## 2. Live API Model Discovery + `models.dev` Enrichment

1. User enters an API key in **Settings -> Providers**.
2. After a 500ms debounce, the frontend calls `test_provider_ping(base_url, api_key)` (`GET {base_url}/models`).
3. Only **live returned model IDs** populate the dropdown and chips.
4. `fetch_models_dev()` fetches `https://models.dev/api.json` to enrich discovered IDs with context window size (`256k`, `1024k`) and capability tags (`tools`).

---

## 3. Local CLI Auto-Detection (`detect_local_clis`)

No API key is required for local CLIs:
- Scans `opencode`, `codex`, `claude`, `gemini`, `ollama`, `aider`, plus an optional user-specified custom command.
- Uses `where.exe` (Windows) or `which` (macOS/Linux) with **strict character validation** (`[A-Za-z0-9._-]`) to prevent shell injection.
- Reads real `--version` output.
- Discovers real models via:
  - `opencode models` (parses `provider/model` lines)
  - `ollama list` (parses installed local models)
- **ChatGPT Account Auth:** `launch_cli_login("codex")` safely launches an allowlisted `codex login` console window.

---

## 4. Secret Handling

- Raw API keys are kept **in session memory only** (never written to `localStorage`, SQLite, or `audit-ledger.jsonl`).
- Only masked hints (`nvap...9Cuy`) and non-secret metadata (provider ID, URL, discovered model list, status) persist in `localStorage` under `invariagate:provider-inventory`.
