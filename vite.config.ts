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
    outDir: "dist"
  }
});
