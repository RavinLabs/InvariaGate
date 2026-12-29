# InvariaGate Release Changelogs

This folder tracks every InvariaGate release as an individual Markdown document tied directly to real commits on `origin/main`.

```mermaid
flowchart LR
  V02["v0.2.0 (2026-12-27)<br/>Security Gateway & History"] --> V03["v0.3.0 (2026-12-27)<br/>Ed25519, S3/Drive, SSE Health"]
  V03 --> V04["v0.4.0 (2026-12-28)<br/>Streaming Agent Orchestrator"]
  V04 --> V05["v0.5.0 (2026-12-29)<br/>Multi-Platform Inbound Gateway"]
```

## Release Index

| Version | Date | Focus | Unit / E2E Status | File |
| --- | --- | --- | --- | --- |
| `0.5.0` | 2026-12-29 | Multi-platform inbound webhook gateway, Live Inbox, HITL trace filter & auto-resume | `45/45` Rust unit + `npm run build` 0 errors | [v0.5.0.md](v0.5.0.md) |
| `0.4.0` | 2026-12-28 | Autonomous streaming workers, parallel subagents, Markdown & HumanJsonView, Workflows motion | `42/42` Rust unit + `npm run build` 0 errors | [v0.4.0.md](v0.4.0.md) |
| `0.3.0` | 2026-12-27 | Omnichannel reply, Ed25519 permits, S3/Drive, System Health LIVE, Tools (22), OpenUI Copilot | `39/39` Rust unit, `11/11` E2E, `27/27` Vitest | [v0.3.0.md](v0.3.0.md) |
| `0.2.0` | 2026-12-27 | Security Gateway, kill switch, 15-probe suite, Case History & Closing Desk, parallel CI | `27/27` Rust unit, `7/7` benchmark | [v0.2.0.md](v0.2.0.md) |

## Versioning Policy

- **MAJOR (`X.0.0`)**: Breaking IPC, HTTP API, or policy schema changes.
- **MINOR (`0.X.0`)**: New backend modules, platform connectors, or major UI pages.
- **PATCH (`0.X.Y`)**: Targeted bug fixes, contrast/layout polish, and docs updates.
