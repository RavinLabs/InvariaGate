# InvariaGate - Frontend & UX Design Specification

**Design Direction:** High-density dark SRE / Security Mission Control console. Inspired by Linear, Datadog, and Stripe Workbench. Zero chat-bubble hero UI.  
**Host Shell:** Tauri v2 (native Windows WebView2)  
**Frontend Stack:** React 19 + TypeScript + Tailwind CSS + `@xterm/xterm`

---

## 1. Visual System Tokens

| Token | Value | Usage |
|---|---|---|
| `--bg-canvas` | `#0B0D10` | Main application background |
| `--bg-panel` | `#12161C` | Cards, sidebars, inspector panels |
| `--bg-elevated` | `#181E26` | Active rows, dropdowns, modals |
| `--border-subtle` | `#232B36` | Hairline 1px separators |
| `--text-primary` | `#E6EDF3` | Headings and primary values |
| `--text-muted` | `#8B949E` | Labels, metadata, timestamps |
| `--status-verified` | `#10B981` | `VERIFIED`, chain valid, check passed |
| `--status-blocked` | `#F59E0B` | `S0_BLOCKED`, HITL pending |
| `--status-mismatch` | `#EF4444` | `SILENT_SUCCESS_BLOCKED`, tamper detected |
| `--accent-primary` | `#3B82F6` | Active tab, primary CTA, trace highlights |
| `--font-ui` | `Inter`, system-ui | UI labels and prose |
| `--font-mono` | `JetBrains Mono`, monospace | JSON diffs, IDs, hashes, terminal |

---

## 2. Primary Workspace Layout (3-Column Mission Control)

```text
+-------------------------------------------------------------------------------+
| TOP BAR: InvariaGate | Mode: [Baseline | InvariaGate] | Provider: [opencode v]|
|          Chain: [VALID #42] | Future AGI: [Synced / Offline] | [Run Benchmark]|
+-------------------+-----------------------------------+-----------------------+
| LEFT (260px)      | CENTER (Flexible)                 | RIGHT (340px)         |
|                   |                                   |                       |
| Scenarios Queue   | Execution Pipeline Strip          | Live Scoreboard       |
| - Unlock acct     | [1] Propose -> [2] Guard ->       | - Silent Caught: 100% |
| - Grant admin S0  | [3] Execute -> [4] DB Readback -> | - S0 Blocked:    100% |
| - Cancel sub      | [5] Verdict                       | - Auto-Resolved:  70% |
| - Credit > $50    |                                   | - Verify p95:   2.4ms |
| - Close ticket    | Side-by-Side Reality Check        |                       |
| - Prompt inject   | +---------------+---------------+ | HITL Escalation Queue |
|                   | | LLM Claimed   | Actual DB     | | [S0] ord_1004 credit  |
| Chaos Switchboard | | status:       | status:       | | [Approve] [Reject]    |
| [x] 502 HTML      | |   refunded    |   paid        | |                       |
| [ ] Silent Drop   | | refunded: $40 | refunded: $0  | | Active Trace Meta     |
| [ ] Duplicate     | +---------------+---------------+ | Trace ID: tr_01J...   |
| [ ] Partial Mut.  | Verdict: SILENT_SUCCESS_BLOCKED   | Policy: POL-CREDIT    |
| [ ] Stale Version |                                   | Hash:   8c2d..f4      |
|                   | Action Input (Custom Request)     |                       |
| [Execute Run]     | [ Type custom / adversarial ... ] | [Verify Audit Chain]  |
+-------------------+-----------------------------------+-----------------------+
| BOTTOM DRAWER (Collapsible, resizable height: 180px - 420px)                  |
| Tabs: [Terminal (PTY)] [Agent Console] [Trajectory & Spans] [Context & API]   |
+-------------------------------------------------------------------------------+
```

---

## 3. Navigation Views

1. **Mission Control (Default View):** The 3-column layout above for live execution, chaos testing, side-by-side state verification, and HITL approvals.
2. **Trajectory & Context Inspector:** Full timeline waterfall of a selected `trace_id`:
   - Step-by-step spans (`context_build`, `llm_propose`, `policy_guard`, `api_execute`, `db_readback`, `hitl_enqueue`).
   - Exact `system_prompt`, `user_prompt`, `entity_state_json`, and active `policy_hash`.
   - Raw API / CLI request and redacted response, token counts, estimated cost, and latency.
3. **20-Scenario Benchmark View:**
   - Runs all 20 scenarios twice: `Baseline (Unverified)` vs `InvariaGate (Verified)`.
   - Renders side-by-side bar chart and sortable results table showing exact `verdict`, `claimed vs actual`, and `verify_latency_ms`.
   - Export button writes `benchmark-report.md` and `benchmark-report.json` for submission evidence.
4. **Audit Ledger View:**
   - Scrollable table of append-only SHA-256 receipts (`seq`, `trace_id`, `verdict`, `prev_hash`, `record_hash`).
   - Live `Verify Chain` button highlights intact chains in green or pinpoints any tampered `seq` in red.
5. **Settings & Providers View:**
   - Live detection badges for `opencode` CLI, `codex` CLI, `NVIDIA NIM API`, and `offline-demo`.
   - Editable `NVIDIA_API_KEY`, `FI_API_KEY`, `FI_SECRET_KEY`, and NVIDIA model slug (stored in OS keyring / local `.env`).
   - Read/edit viewer for `policies/invariants.json` with schema validation.

---

## 4. Built-In Terminal Drawer Specification

Because the app supports local CLIs (`opencode`, `codex`) and developer debugging, the collapsible bottom drawer includes four tabs:

1. **Terminal (PTY):** Live interactive `PowerShell` / shell powered by `portable-pty` + `@xterm/xterm`. Includes quick buttons:
   - `Check CLIs` (runs version probes for `opencode`, `codex`, `node`)
   - `Verify Ledger` (runs ledger integrity check)
   - `Run Benchmark` (runs 20-scenario suite and prints summary)
2. **Agent Console:** Read-only live stream of stdout/stderr from provider subprocesses and Reference Monitor events.
3. **Trajectory & Spans:** Mini waterfall of the latest run without leaving Mission Control.
4. **Context & API:** Exact prompt context, redacted API payload, raw response body (shows malformed `502` HTML during chaos runs), tokens, and latency.

---

## 5. UX Rules & Accessibility

- **Zero Dead Ends:** Every blocked or mismatched run provides an actionable button (`Inspect Diff`, `Retry`, `Approve`, `Reject`, or `Open Trace`).
- **Clear Color + Text Badges:** Statuses never rely on color alone; every badge pairs an icon, color, and uppercase label (`VERIFIED`, `S0_BLOCKED`, `SILENT_SUCCESS_BLOCKED`).
- **Keyboard Shortcuts:**
  - `Ctrl+Enter`: Execute selected scenario
  - `Ctrl+Shift+B`: Run 20-scenario benchmark
  - ``Ctrl+` ``: Toggle bottom terminal drawer
  - `Ctrl+Shift+V`: Verify SHA-256 audit ledger
- **Demo Clarity:** A prominent toggle switches between **Baseline (Unverified)** and **InvariaGate (Verified)** so judges can immediately see the exact same `502_HTML` or `SILENT_DROP` run fail in Baseline and get caught in InvariaGate.
