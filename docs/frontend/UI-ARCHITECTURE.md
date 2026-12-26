# Frontend UI Architecture

The InvariaGate desktop UI (`src/`) uses **React 19**, **TypeScript**, **Tailwind CSS**, **`framer-motion`**, **`lucide-react`**, **`@openuidev/react-lang`**, and **`@xterm/xterm`**.

---

## 1. Floating 3-Panel Layout

```mermaid
flowchart LR
  L["Left Sidebar\n(Scenarios Explorer\n+ Settings Footer)"] --- C["Center Workspace\n(Header + Run Feed\n+ OpenUI Live\n+ Bottom Composer)"] --- R["Right Workbench Drawer\n(Closable Browser Tabs\n+ Empty Tool Launcher)"]
```

- **Zero sharp T-junction seams:** All three panels float inside a `p-2.5 gap-2.5` canvas as rounded `rounded-2xl` Liquid Glass surfaces.
- **Smooth drag-to-resize right drawer:** Uses `requestAnimationFrame` + direct `drawerElRef.current.style.width` mutation during pointer drag (`300px` to `760px`), committing React state and `localStorage` once on `pointerup` (double-click resets to `400px`).
- **Browser-style right drawer tabs:** Each tool (`HITL Queue`, `OpenUI Live`, `Database State`, `Traces & Spans`, `20-Case Bench`, `Audit Ledger`) opens as a closable `[Icon Label x]` tab with a `+` button returning to the centered launcher.

---

## 2. Dual-Theme Liquid Glass Tokens

CSS modules live in `src/styles/`:
- `tokens.css` - Semantic color variables for **Obsidian Dark** (non-AMOLED) and **Crisp White Light** themes with **Black / White / Orange (`#F97316 -> #EA580C`)** accents.
- `glass.css` - Frosted translucent Liquid Glass surfaces (`.glass-surface`, `.glass-card`, `.orange-cta`).
- `animations.css` - Live pulse indicators and smooth transitions.

---

## 3. Live Event Synchronization

- Connects to the loopback Rust `axum` server (`http://127.0.0.1:8787/api/events/sse` and `/api/events/ws`).
- Updates HITL queue, traces, database state, and audit ledger automatically with zero manual refresh.
- Displays a live status pill (`LIVE` vs `LOCAL`) pinned in the left sidebar footer.
