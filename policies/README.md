# policies/ - Policy-as-Code Invariants

Contains declarative runtime rules enforced outside the LLM context window by `src-tauri/src/policy.rs`.

## Files

- **`invariants.json`:** Defines `policy_version`, action rules (`POL-CREDIT-CAP`, `POL-ROLE-PRIVILEGE`, `POL-UNLOCK-RATE`, `POL-SUB-CHANGE`, `POL-TICKET-CLOSE-GATE`), and `retry_policy` (`max_retries: 2`).

Every run hashes the active policy with SHA-256 and stores that hash in both `context_snapshots` and `audit-ledger.jsonl`.
