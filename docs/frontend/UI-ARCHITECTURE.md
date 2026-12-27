# Frontend UI Architecture

The InvariaGate desktop UI (`src/`) uses **React 19**, **TypeScript**, **Tailwind CSS**, **`framer-motion`**, **`lucide-react`**, **`@openuidev/react-lang`**, and **`@xterm/xterm`**.

---

## 1. Floating 3-Panel Layout (No Chat Composer)

```mermaid
flowchart LR
  L["Left Nav Sidebar\n(Queue & Workers\n+ Settings Footer)"] --- C["Center Workspace\n(Header Pickers +\nRounded Scenarios Card +\nQueueControlCenter OR Inline Settings +\nBottom Terminal Dock)"] --- R["Right Workbench Drawer\n(Closable Browser Tabs\n+ Approval Queue & Tools Launcher)"]
```

- **Custom Frameless Titlebar:** `src/components/TitleBar.tsx` with theme-matched window controls and live SSE status.
- **Zero sharp T-junction seams:** All three top-level panels float inside a `p-2.5 gap-2.5` canvas as rounded `rounded-2xl` Liquid Glass surfaces.
- **Clean Left Navigation Bar:** Focused on **`Queue & Workers`** and **`Case History`** (opening the 2-pane closing output, Gantt waterfall, evidence preview, and export desk inside the middle panel), plus the pinned footer (`Settings`, `LIVE` / `LOCAL` status badge, animated circular View Transition theme toggle). Duplicate links (`Scenarios`, `Approval Queue`, `Live REST`, `Database State`, `OpenUI Live`, `Audit Ledger`, `Providers`, `Policy Rules`, `Data & Reset`, `Terminal`) live in their dedicated panels only.
- **Center Workspace Header:** Houses the **`Scenarios`** toggle pill, title, downward/right-aligned **`ComposerModelPicker`** (with spring-animated sliding `None | Thinking` toggle), **`Chaos:`** `AnimatedSelect`, **`Baseline | InvariaGate`** mode pill, and right drawer toggle. The old bottom chat/composer bar and `Run 20-Case Bench` UI button have been removed.
- **Inset Rounded Scenarios Card:** `ScenarioSidebarList` renders inside the middle panel as a floating `rounded-2xl` card with hidden scrollbar (`[scrollbar-width:none]`), wrapped category filter pills (`All`, `Chaos`, `S0`, `Idem`, `Inject`, `Ops`), search, CSV/JSON import, and DB reset.
- **Real-Time Queue & Worker Pool (`QueueControlCenter`):** Live KPIs (`Waiting`, `Running x/N`, `Verified Done`, `Held / Blocked`), concurrency stepper (`1..8`), `Pause / Resume`, `Enqueue Job`, 3-column animated board, SVG queue-depth sparkline, 5-stage Verification Loop, and Approval Desk with live OpenUI Lang.
- **Inline 2-Pane Settings View:** Clicking `Settings` replaces only the middle panel body (no fullscreen overlay backdrop) with **`Providers`**, **`Databases`** (`DatabaseConnectionsPanel` with spring-animated `Read-Only Safe Mode` switch), **`Policy Rules`**, and **`Data & Reset`** with colorful matched icons.
- **Bottom Horizontal Terminal Dock (`TerminalDrawer`):** Always-visible dock bar with `Terminal`, `Spans`, `Traces`, and `Queue`, up to 3 parallel live PTY split panes, per-pane close buttons, scrollable OS shell picker, and quick-command menu.
- **Smooth drag-to-resize sidebars:** Both the left sidebar (`220px` to `480px`) and right drawer (`300px` to `760px`) use `requestAnimationFrame` direct DOM width mutation during pointer drag and save to `localStorage` on `pointerup` (double-click resets).
- **Browser-style right drawer tabs:** Each tool (`Approval Queue`, `OpenUI Live`, `Live REST Target`, `Database State`, `Audit Ledger`) opens as a closable `[Icon Label x]` tab with colorful matched icons and a `+` button returning to the centered tool launcher.

---

## 2. Dual-Theme Liquid Glass Tokens

CSS modules live in `src/styles/`:
- `tokens.css` - Semantic color variables for **Obsidian Dark** (non-AMOLED) and **Crisp White Light** themes with **Black / White / Orange (`#F97316 -> #EA580C`)** accents.
- `glass.css` - Frosted translucent Liquid Glass surfaces (`.glass-surface`, `.glass-card`, `.orange-cta`).
- `animations.css` - Circular View Transition theme ripple (`520ms`), live pulse indicators, and smooth spring transitions.

---

## 3. Live Event Synchronization

- Connects to the loopback Rust `axum` server (`http://127.0.0.1:8787/api/events/sse`, `/api/events/ws`, `/api/v1/tools`, `/api/v1/policy`, `/api/v1/verify-action`).
- Updates HITL queue, traces, database state, and audit ledger automatically with zero manual refresh.
- Displays a live status pill (`LIVE` vs `LOCAL`) pinned in the left sidebar footer.
