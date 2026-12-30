import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as {
  version: string;
};

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version)
  },
  clearScreen: false,
  test: {
    include: ["src/**/*.test.{ts,tsx}", "sdk/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", "Overview", "agent-bridge", "dist", "src-tauri"]
  },
  server: {
    port: 1420,
    strictPort: true
  },
  build: {
    target: ["es2021", "chrome100", "safari13"],
    minify: "esbuild",
    outDir: "dist",
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("framer-motion")) return "vendor-motion";
          if (id.includes("@xterm")) return "vendor-xterm";
          if (id.includes("@openuidev")) return "vendor-openui";
          if (id.includes("lucide-react")) return "vendor-icons";
          if (id.includes("react-dom") || id.includes("/react/")) return "vendor-react";
          return "vendor-misc";
        }
      }
    }
  }
});
