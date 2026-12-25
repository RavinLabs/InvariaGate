# Contributing to InvariaGate

Thanks for contributing. Before opening a pull request, ensure all checks below pass locally.

## Engineering Standards

- **Rust:** Follow standard `rustfmt` formatting (`src-tauri/rustfmt.toml`) and keep `cargo test --manifest-path src-tauri/Cargo.toml --lib` green with zero warnings.
- **TypeScript / React:** Keep `npm run build` (`tsc && vite build`) passing with strict TypeScript checking enabled.
- **Policies & Scenarios:** Any change to `policies/invariants.json` or `scenarios/scenarios.json` must re-run `agent-bridge` benchmarks and evals.
- **Secrets:** Never commit `.env`, API keys, SQLite `.db` files, or `audit-ledger.jsonl`.
- **Documentation:** Keep all folder `README.md` files aligned with code changes. Avoid em dashes in documentation.

## Verification Commands

```powershell
cargo test --manifest-path src-tauri/Cargo.toml --lib
npm run build
cd agent-bridge && npm run benchmark && npm run evals
```
