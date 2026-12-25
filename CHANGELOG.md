# Changelog

All notable changes to **InvariaGate** are documented in this file.

## [0.1.0] - 2026-12-25

### Added
- Offline-first **Tauri v2** desktop shell with bundled SQLite (`rusqlite`) and zero Docker requirement.
- Out-of-context Rust **Anderson Reference Monitor** (`src-tauri/src/monitor.rs`) enforcing Policy-as-Code (`policies/invariants.json`) and independent SQLite read-back verification.
- **Chaos Injector** (`502_HTML`, `SILENT_DROP`, `PARTIAL_MUTATION`, `STALE_VERSION`, `DUPLICATE_WRITE`) and persistent HITL escalation queue.
- Append-only SHA-256 hash-chained `audit-ledger.jsonl` with tamper verifier and secret redaction.
- **`rig-core` (`0.48.0-rc.3`)** typed `ToolDefinition` schemas and fenced-JSON proposal parser for NVIDIA NIM API.
- **Mission Control UI** (React 19 + TypeScript + Tailwind + `@xterm/xterm` PTY drawer).
- **`@openuidev/react-lang` (`v1.4.2`)** custom OpenUI Live Proof component library and renderer tab.
- **Node 24 Future AGI bridge** (`@traceai/fi-core` v1.4.2), 20-scenario reliability benchmark, and faithfulness/safety evaluation harness (`benchmark-report.md`, `eval-report.md`).
- Full Rust unit (7/7) and E2E integration (2/2) test suites with deterministic injection fixtures.
- Production SVG brand assets (`assets/logo.svg`, `assets/banner.svg`), folder `README.md`s, MIT `LICENSE`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `THIRD_PARTY_NOTICES.md` generator, and GitHub Actions CI.
- Cross-platform unsigned **Release Workflow** (`.github/workflows/release.yml`) building **Windows** (x64, ARM64: `.msi`, `.exe`), **macOS** (ARM64, x64: `.dmg`, no Apple cert required + Gatekeeper bypass note), and **Linux** (x64, ARM64: `.deb`, `.rpm`, `.AppImage`) directly from `CHANGELOG.md` notes on `v*` tag push or manual dispatch.
