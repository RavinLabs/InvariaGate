# docs/ - Engineering Specification Suite

Complete engineering documentation for **InvariaGate**, aligned with the **Future AGI Hacks** rubric (100 + 10 bonus). All documents avoid em dashes and reflect the exact implemented architecture.

| Document | Purpose |
|---|---|
| [PRD.md](PRD.md) | Product Requirements Document, target users, FR/NFR, and rubric mapping |
| [REQUIREMENTS-AND-MOSCOW.md](REQUIREMENTS-AND-MOSCOW.md) | Must / Should / Could / Won't scope control and traceability |
| [TECH-STACK.md](TECH-STACK.md) | Full backend, frontend, desktop shell (`Tauri v2`), CLI, and observability stack |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Anderson Reference Monitor, trust boundaries, request lifecycle, and provider trait |
| [DATABASE-AND-SCHEMAS.md](DATABASE-AND-SCHEMAS.md) | SQLite DDL, Policy-as-Code JSON schema, and SHA-256 ledger schema |
| [API-AND-IPC-CONTRACT.md](API-AND-IPC-CONTRACT.md) | Tauri IPC commands, push events, error codes, and loopback REST endpoints |
| [FRONTEND-DESIGN.md](FRONTEND-DESIGN.md) | 3-column Mission Control UX, design tokens, and embedded PTY drawer spec |
| [TRACING-AND-EVALS.md](TRACING-AND-EVALS.md) | Internal trajectory/context/API tracking, Future AGI bridge, and +10 bonus plan |
| [AGENT-TOPOLOGY.md](AGENT-TOPOLOGY.md) | Single untrusted Proposer Agent + deterministic Rust Reference Monitor decision |
| [SECURITY-AND-TESTING.md](SECURITY-AND-TESTING.md) | Threat model (`TH-01` to `TH-08`), Rust test matrix, and smoke checklist |
| [IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md) | Phased build schedule, repository layout, and final submission checklist |
