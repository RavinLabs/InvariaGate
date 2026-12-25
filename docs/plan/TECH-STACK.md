# InvariaGate - Technology Stack Specification

**Document Scope:** Backend, frontend, desktop shell, embedded terminal, database, LLM providers, observability, and testing stack.  
**Constraint:** Offline-first, Docker-less, direct-install desktop application on Windows (portable to macOS and Linux).

---

## 1. Desktop GUI Framework Decision

The user requested evaluating `GPUI`, `Electron`, `Tauri`, and `Rune` for a direct-install, offline, Docker-less GUI.

| Option | Binary Size | Windows Build Reliability | Web/UI Productivity | Embedded Terminal Support | Decision |
|---|---|---|---|---|---|
| **Tauri v2** | ~8-15 MB | High (uses native WebView2 on Windows 10/11) | Very High (React/TypeScript/Tailwind) | Native via Rust `portable-pty` + `xterm.js` | **SELECTED** |
| **Electron** | ~150-220 MB | High | Very High | High (`node-pty` + `xterm.js`) | Rejected: heavy memory and bundle footprint |
| **GPUI (Zed)** | ~20-40 MB | Low-Medium (heavy toolchain, unstable external APIs) | Low (small ecosystem, custom widgets for diffs/charts/terminals) | Complex custom implementation | Rejected: high schedule risk before Jan 7 |
| **Rune** | N/A | N/A | N/A | N/A | Rejected: Rune is an embeddable scripting language for Rust, not a production GUI framework |

### Why Tauri v2 Wins
1. **True Rust Backend:** The Anderson Reference Monitor, SQLite engine, policy engine, chaos engine, SHA-256 ledger, and PTY terminal manager all run natively in Rust.
2. **Small Direct Installer:** Produces a single `.msi` or `.exe` (NSIS) installer with zero Docker and zero bundled Chromium.
3. **Production-Grade UI:** Lets us render crisp side-by-side JSON diffs, trajectory flame graphs, benchmark charts, and an `xterm.js` terminal inside the native OS WebView.
4. **Offline by Default:** All frontend assets are compiled into the binary; local SQLite and JSONL ledger persist inside the OS app data directory.

---

## 2. Full Stack Matrix

### 2.1 Backend & Desktop Core (Rust)

| Layer | Crate / Tool | Purpose |
|---|---|---|
| **Desktop Shell** | `tauri` (v2) | Window lifecycle, IPC commands, events, direct Windows installer (`.msi` / `.exe`) |
| **Async Runtime** | `tokio` | Non-blocking CLI subprocess execution, streaming events, HTTP client |
| **HTTP API (Optional Local Mode)** | `axum` | Exposes local REST endpoints (`127.0.0.1:8787`) for benchmark scripts and external hooks |
| **Database** | `rusqlite` (bundled) | Embedded SQLite with zero external installation |
| **Serialization** | `serde`, `serde_json` | Strictly typed contracts for actions, policies, receipts, and spans |
| **Cryptography** | `sha2`, `hex` | SHA-256 hash chaining for tamper-evident audit ledger |
| **Policy Evaluation** | Custom Rust invariant engine (JSON rules) | Deterministic, zero-LLM precondition and postcondition enforcement |
| **Embedded Terminal (PTY)** | `portable-pty` | Real pseudo-terminal inside Rust for running `opencode`, `codex`, and local commands |
| **HTTP Provider Client** | `reqwest` (rustls-tls) | Direct calls to NVIDIA NIM OpenAI-compatible API without OpenSSL system dependency |
| **Secure Config / Secrets** | `keyring` + local `.env` fallback | Stores `NVIDIA_API_KEY`, `FI_API_KEY`, `FI_SECRET_KEY` securely |
| **IDs & Timestamps** | `uuid`, `chrono` | Monotonic trace IDs, span IDs, ISO-8601 UTC timestamps |
| **Logging** | `tracing`, `tracing-subscriber` | Structured local diagnostic logs |

### 2.2 Frontend & UI (TypeScript + WebView2)

| Layer | Package | Purpose |
|---|---|---|
| **Framework** | React 19 + TypeScript | Strictly typed Mission Control UI |
| **Build Tool** | Vite | Fast local dev and static bundle embedded into Tauri binary |
| **Styling** | Tailwind CSS | Dark SRE / security console design system |
| **Icons** | `lucide-react` | Clean technical iconography |
| **Terminal UI** | `@xterm/xterm` + `@xterm/addon-fit` | Interactive built-in CLI/terminal panel wired to Rust `portable-pty` |
| **Diff Viewer** | Custom lightweight structured JSON diff component | Side-by-side `Claimed State` vs `Actual DB State` and `Pre` vs `Post` diffs |
| **Charts** | `recharts` (or lightweight SVG charts) | Baseline vs InvariaGate 20-scenario benchmark visualizations |
| **State Management** | `zustand` | Minimal reactive store synced with Tauri IPC events |

### 2.3 LLM Provider Adapters (Local CLI + API)

| Provider | Mode | Current Local Machine Status (Checked Dec 25, 2026) | Integration Method |
|---|---|---|---|
| **OpenCode CLI** (`opencode`) | On-device CLI | **INSTALLED** (`C:\Users\Ravin\AppData\Roaming\npm\opencode.ps1`) | Subprocess / PTY invocation with structured JSON extraction and stdout/stderr capture |
| **Codex CLI** (`codex`) | On-device CLI | Not installed yet (auto-detected at runtime) | Subprocess / PTY invocation when binary is present on `PATH` |
| **NVIDIA NIM API** | Hosted API | `NVIDIA_API_KEY` not set yet | `POST https://integrate.api.nvidia.com/v1/chat/completions` (OpenAI-compatible) |
| **Offline Demo Provider** | Local deterministic | Always available | Replays realistic tool proposals (including tricky failure cases) with zero API keys |

### 2.4 Observability, Tracing & Future AGI Integration

| Layer | Tool / SDK | Purpose |
|---|---|---|
| **Local Trajectory Store** | SQLite tables (`traces`, `spans`, `api_calls`, `context_snapshots`) | 100% offline inspection of LLM trajectory, prompts, context, tool calls, and token/latency metrics |
| **Future AGI Cloud Tracing** | `@traceai/fi-core` (Node.js 24 bridge) | Native OpenTelemetry export to `app.futureagi.com` (official Future AGI SDK) |
| **Future AGI Evaluation** | `evals/` benchmark runner (TypeScript on Node 24) | Automated 20-scenario scoring (Silent Success Rate, S0 Block Rate, Auto-Resolve %, Faithfulness) |
| **Optional Python Evals** | `ai-evaluation` (only if Python is installed later) | Direct `fi.evals.evaluate("faithfulness", ...)` scoring |

> Note on Future AGI SDKs: Future AGI officially provides SDKs for **Python** and **TypeScript**, not Rust. Because **Node.js v24.15.0** is already installed on this machine, a lightweight TypeScript bridge gives native `@traceai/fi-core` support without requiring Python or Docker.

---

## 3. Current Machine Toolchain Audit (Dec 25, 2026)

| Tool | Status | Action Needed |
|---|---|---|
| `node` / `npm` | Installed (`v24.15.0`) | Ready |
| `opencode` | Installed (`AppData\Roaming\npm\opencode.ps1`) | Ready |
| `git` / `gh` | Installed | Ready |
| `codex` | Not found | Optional; install if desired later |
| `rustc` / `cargo` | Not found | **Required:** install via `rustup` before building Tauri v2 |
| `python` | Not found | Optional (not required for core build) |
| Env keys (`NVIDIA_API_KEY`, `FI_API_KEY`, `FI_SECRET_KEY`) | Not set | Add in local `.env` or Settings UI when ready |

---

## 4. Packaging & Distribution (Docker-less)

- **Development run:** `npm run tauri dev`
- **Production build:** `npm run tauri build`
- **Output:** Native Windows installer (`.msi` / `.exe`) in `src-tauri/target/release/bundle/`.
- **Runtime data directory:** `%APPDATA%\InvariaGate\` containing:
  - `invariagate.db` (SQLite state, traces, spans, HITL queue)
  - `audit-ledger.jsonl` (append-only SHA-256 hash-chained receipts)
  - `policies/invariants.json` (editable Policy-as-Code rules)
