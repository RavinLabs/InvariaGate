# InvariaGate - End-to-End Implementation Plan

**Timeline:** 25 Dec 2026 to 07 Jan 2027 (Target submission: **06 Jan 2027**, leaving 24h buffer before 07 Jan 2027, 07:29 PM GMT+1).  
**Delivery Mode:** Offline-first, Docker-less Tauri v2 desktop app (Rust core + React/TS UI + Node 24 Future AGI bridge).

---

## 1. Planned Repository Layout

```text
invariagate/
├── docs/                          # Engineering docs (already created)
├── policies/
│   └── invariants.json            # Editable Policy-as-Code rules
├── scenarios/
│   └── scenarios.json             # 20 evaluation scenarios (normal, chaos, S0, injection)
├── src-tauri/                     # Rust backend & Tauri v2 shell
│   ├── Cargo.toml
│   ├── tauri.conf.json
│   └── src/
│       ├── main.rs                # Tauri entry + IPC registration
│       ├── db.rs                  # SQLite init, seed data, CRUD, read-back queries
│       ├── policy.rs              # Deterministic invariant evaluator
│       ├── chaos.rs               # Fault injector (502_HTML, SILENT_DROP, etc.)
│       ├── monitor.rs             # Anderson Reference Monitor + bounded retry
│       ├── ledger.rs              # SHA-256 hash-chained JSONL writer & verifier
│       ├── providers/
│       │   ├── mod.rs             # Provider trait & router
│       │   ├── opencode.rs        # Local opencode CLI adapter
│       │   ├── codex.rs           # Local codex CLI adapter (auto-detected)
│       │   ├── nvidia_nim.rs      # NVIDIA NIM OpenAI-compatible HTTP adapter
│       │   └── offline_demo.rs    # Deterministic zero-key demo proposer
│       ├── tracing_store.rs       # Local traces, spans, context_snapshots, api_calls
│       └── terminal.rs            # portable-pty embedded terminal manager
├── src/                           # React 19 + TypeScript + Tailwind frontend
│   ├── App.tsx
│   ├── views/
│   │   ├── MissionControl.tsx     # 3-column SRE console
│   │   ├── TrajectoryView.tsx     # Span waterfall + context + raw API viewer
│   │   ├── BenchmarkView.tsx      # 20-scenario Baseline vs InvariaGate report
│   │   ├── LedgerView.tsx         # SHA-256 receipts + live chain verifier
│   │   └── SettingsView.tsx       # Providers, keys, policy editor
│   ├── components/
│   │   ├── StateDiff.tsx          # Side-by-side LLM Claimed vs Actual DB diff
│   │   ├── PipelineStrip.tsx      # 5-stage live status strip
│   │   ├── HitlQueue.tsx          # Approve / Reject / Retry drawer
│   │   └── TerminalDrawer.tsx     # xterm.js collapsible bottom drawer
│   └── store/useAppStore.ts
├── agent-bridge/                  # Lightweight Node 24 Future AGI bridge
│   ├── package.json               # @traceai/fi-core
│   └── export-traces.ts           # Exports local trace_id tree to Future AGI
├── .env.example                   # Blank template (no secrets committed)
├── .gitignore
└── README.md                      # Setup, architecture, anti-hallucination proof, screenshots
```

---

## 2. Phased Build Schedule

| Phase | Dates | Deliverables | Verification Gate |
|---|---|---|---|
| **Phase 0: Docs & Toolchain** | Dec 25 - Dec 26 | Complete `docs/` suite; install `rustup`; verify `cargo --version`, `node -v`, `opencode --version`. | All docs finalized; `cargo` and `npm` ready. |
| **Phase 1: Rust Core Engine** | Dec 27 - Dec 29 | `db.rs`, `policy.rs`, `chaos.rs`, `monitor.rs`, `ledger.rs`, `tracing_store.rs`, seed data, `invariants.json`. | `cargo test` passes for policy rules, all 5 chaos modes, read-back mismatch detection, and SHA-256 tamper detection. |
| **Phase 2: Provider Router & PTY** | Dec 30 - Dec 31 | `opencode`, `codex` (auto-detect), `nvidia_nim`, `offline_demo` adapters + `portable-pty` terminal commands. | Live request runs end-to-end with `offline-demo` and `opencode` (and `NVIDIA NIM` when key is set). |
| **Phase 3: Tauri v2 Mission Control UI** | Jan 1 - Jan 3 | 3-column Mission Control, State Diff, Chaos Switchboard, HITL Queue, Terminal Drawer, Trajectory/Context Inspector, Ledger Viewer, Settings. | `npm run tauri dev` runs cleanly offline with zero Docker. |
| **Phase 4: Benchmark & Future AGI Bridge** | Jan 4 - Jan 5 | 20-scenario harness (`Baseline` vs `InvariaGate`), `benchmark-report.md`, `agent-bridge` exporting spans via `@traceai/fi-core`. | Real Before -> After metrics generated; at least 1 full trace and eval visible in `app.futureagi.com`. |
| **Phase 5: Package, Polish & Submit** | Jan 6 - Jan 7 | `npm run tauri build` direct installer, README with setup steps + anti-hallucination paragraph + screenshots, 2-3 min demo video, Spaces form submission. | Public GitHub repo clean (no leaked keys); Spaces form submitted before Jan 7, 07:29 PM GMT+1. |

---

## 3. Team & Deadline Reminders

- **Team Name:** `AverQel Studio`
- **Team Lock Deadline:** 31 Dec 2026, 07:29 PM GMT+1 (11:59 PM IST)
- **Project Submission Deadline:** 07 Jan 2027, 07:29 PM GMT+1 (11:59 PM IST)
- **Round 1 (Mentoring & Elimination):** 09 - 10 Jan 2027
- **Final Round (Judging):** 16 Jan 2027

---

## 4. Final Submission Checklist

- [ ] Public GitHub repository with clear `README.md` and reproducible setup steps
- [ ] Zero API keys or `.env` files committed (`.env.example` included)
- [ ] Direct Windows installer built and verified offline (no Docker required)
- [ ] Track selected: **Track 04 - Customer support and experience**
- [ ] One-paragraph explanation of how InvariaGate prevents hallucinations and Silent Success
- [ ] 20-scenario benchmark report (`Baseline` vs `InvariaGate`)
- [ ] Screenshots of Future AGI `traceAI` trace and eval scores (for +10 bonus)
- [ ] Documented Before -> After fix discovered via trace/eval evidence
- [ ] 2-3 minute demo video (YouTube, Loom, or Drive, link viewable by anyone)
- [ ] Submitted via Spaces dashboard for team `AverQel Studio`
