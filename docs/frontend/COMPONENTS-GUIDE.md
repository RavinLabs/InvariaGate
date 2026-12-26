# Frontend Components Guide

Guide to every reusable UI component under `src/components/` and `src/lib/`.

---

## Component Catalog

| Component | File | Purpose |
|---|---|---|
| `ScenarioSidebarList` | `src/components/ScenarioSidebarList.tsx` | Search bar, category filter pills (`All`, `Chaos`, `S0`, `Idem`, `Inject`, `Ops`), grouped color-coded cards, 2-line readable titles, reset DB button |
| `ProviderSetupPanel` | `src/components/ProviderSetupPanel.tsx` | Two-mode **Inventory <-> Select Family** nav, live `GET /models` discovery, `models.dev` enrichment, local CLI auto-detection, **Login with ChatGPT**, `localStorage` metadata persistence (`invariagate:provider-inventory`) |
| `ComposerModelPicker` | `src/components/ComposerModelPicker.tsx` | Bottom composer pill (`Provider / Model v`) popover with `Search models`, `Recent` (with star toggle), Inventory-grouped models (CLI + API), and `None \| Thinking` footer toggle |
| `AnimatedSelect` | `src/components/AnimatedSelect.tsx` | Theme-matched rounded-square (`rounded-xl`/`rounded-2xl`) frosted glass dropdown with `framer-motion` spring open/close, replacing native OS `<select>` elements |
| `PipelineStrip` | `src/components/PipelineStrip.tsx` | Visualizes execution stages (`Propose -> Policy -> Execute -> Read-Back -> Verdict`) |
| `StateDiff` | `src/components/StateDiff.tsx` | Side-by-side `LLM Claimed` vs `Actual SQLite Read-Back` JSON diff viewer |
| `TerminalDrawer` | `src/components/TerminalDrawer.tsx` | Embedded `@xterm/xterm` interactive shell bound to Rust `portable-pty` |
| `ToastStack` | `src/components/Toast.tsx` | Animated notification stack for success, warning, error, and info feedback |
| `Tooltip` | `src/components/Tooltip.tsx` | Lightweight accessible hover tooltips |
| `invariaGateLibrary` | `src/lib/openui-invariagate.tsx` | `@openuidev/react-lang` custom component library (`ProofStack`, `VerdictBanner`, `PolicyRuleCard`, `StateComparisonCard`, `ReceiptCard`) rendering **only real LLM-generated `openui_lang`** |

---

## Strict Zero-Fake-UI Policy

1. **No hardcoded model lists:** Model dropdowns remain `Not Assigned` until a real API ping or CLI model discovery returns live model IDs.
2. **No pre-fed template OpenUI:** The `OpenUI Live` renderer displays only real `openui_lang` emitted by the connected LLM provider.
3. **No raw secret persistence:** Only masked secret hints (e.g., `nvap...9Cuy`) are stored in UI metadata.
