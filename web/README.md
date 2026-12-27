# web/ - InvariaGate Marketing & Visual Docs Site

Standalone Vite + React + TypeScript + Tailwind CSS + Framer Motion web application showcasing **InvariaGate**, its **Rust-First / LLM-Second** architecture, verified benchmark evidence, interactive visual docs, pricing, and FAQ.

## Site Architecture

```mermaid
flowchart LR
    Nav["GlassNavbar\n(Mega-Menu + Light/Dark Ripple)"] --> Home["HomePage\n(Hero Fiber Canvas + Rust-First Cards)"]
    Nav --> Arch["ArchitecturePage\n(3-Zone Zero-Trust Deep Dive)"]
    Nav --> Docs["DocsPage\n(Fixed-Height Split Reader)"]
    Nav --> Price["PricingPage\n(Comparison Ledger)"]
    Nav --> Faq["FaqPage\n(Searchable Q&A)"]
    Data["src/data/content.ts"] --> Home
    Data --> Docs
    Theme["src/index.css\n(Dark + Frosted Light + ViewTransition)"] --> Nav
```

## Key Features
- **Dual Theme with Circular Ripple:** Smooth `520ms` radial `clipPath` transition via `document.startViewTransition` between dark glass and frosted light mode (persisted in `localStorage` under `invariagate-web-theme`).
- **Auto-Expanding Frosted Mega-Menu:** Hover-expanding dropdowns for `Architecture` and `Docs` with icon cards and gradient CTA.
- **Synced With Verified Backend (`39/39` Rust unit + `4/4` E2E, `22` tools, `15/15` security probes, `8/8` benchmark gates):** Live telemetry strip, Ed25519 + HMAC permits, S3/R2/Drive cloud connectors, `System Health LIVE`, `Workflows`, `Tools (22)`, and `OpenUI Case Copilot`.
- **Pixel-Aligned Tables & Fixed-Height Docs Reader:** Rounded bordered tables with generous padding and pinned `Previous / Next` navigation.

## Commands

```powershell
# Local dev server
npm --prefix web run dev

# TypeScript check + production bundle
npm --prefix web run build
```

See the root [README.md](../README.md) and [docs/README.md](../docs/README.md).
