// Disable @openuidev/react-lang's auto-mounted "OpenUI Inspect" devtools widget in dev mode.
(globalThis as Record<symbol, unknown>)[Symbol.for("openui.devtools.autoMount")] = true;
