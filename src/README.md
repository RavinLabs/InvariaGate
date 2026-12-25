# src/ - Mission Control Frontend

React 19 + TypeScript + Tailwind CSS frontend embedded into the **Tauri v2** desktop binary. Uses **`@openuidev/react-lang` (`v1.4.2`)** for live proof rendering and **`@xterm/xterm`** for the built-in PTY terminal drawer.

## File Index

| Path | Responsibility |
|---|---|
| `App.tsx` | Top-level shell with Mission Control, OpenUI Live, Traces, Benchmark (20), Audit Ledger, and Settings views |
| `api.ts` | Typed wrappers around Tauri IPC `invoke()` commands |
| `types.ts` | TypeScript interfaces mirroring `src-tauri/src/models.rs` |
| `index.css` | Dark SRE theme base styles and scrollbar tokens |
| `components/PipelineStrip.tsx` | 5-stage execution pipeline (`Context -> Propose -> Policy Guard -> Execute -> DB Read-Back`) |
| `components/StateDiff.tsx` | Side-by-side `LLM Claimed Post-State` vs `Actual SQLite Read-Back` diff viewer |
| `components/TerminalDrawer.tsx` | Collapsible bottom drawer with interactive PTY shell, Trajectory & Spans, and Context & API tabs |
| `lib/openui-invariagate.tsx` | Custom OpenUI Lang component library (`ProofStack`, `VerdictBanner`, `PolicyRuleCard`, `StateComparisonCard`, `ReceiptCard`) and `buildOpenUiProof()` |

## Commands

```powershell
npm install
npm run build
npm run dev
```
