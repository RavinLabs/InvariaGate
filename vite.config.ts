import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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
