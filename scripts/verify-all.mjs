import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");

function run(label, cmd, cwd = repoRoot) {
  console.log(`\n==> ${label}`);
  execSync(cmd, { cwd, stdio: "inherit", env: process.env });
}

// 1. Verify no real .env file is tracked by git
const tracked = execSync("git ls-files", { cwd: repoRoot, encoding: "utf8" });
const forbidden = tracked
  .split(/\r?\n/)
  .filter((f) => f === ".env" || f.endsWith("/.env") || f.endsWith(".db") || f.endsWith(".jsonl"));
if (forbidden.length > 0) {
  console.error("SECRET/RUNTIME FILE TRACKED IN GIT:", forbidden);
  process.exit(1);
}
console.log("==> Secret hygiene check: OK (no .env, .db, or .jsonl tracked)");

// 2. Frontend unit tests & production build
run("Frontend Vitest tests", "npm test");
run("Frontend TypeScript & Vite build", "npm run build");

// 3. Rust unit & E2E tests
const cargoBin = path.join(process.env.USERPROFILE || "", ".cargo", "bin");
if (fs.existsSync(cargoBin) && !process.env.PATH?.includes(cargoBin)) {
  process.env.PATH = `${cargoBin}${path.delimiter}${process.env.PATH}`;
}
run("Rust unit & E2E tests", "cargo test --manifest-path src-tauri/Cargo.toml");

// 4. 20-scenario benchmark, evals, and Future AGI trace bridge check
const bridgeDir = path.join(repoRoot, "agent-bridge");
run("20-scenario benchmark", "npm run benchmark", bridgeDir);
run("Faithfulness & safety evals", "npm run evals", bridgeDir);
run("Future AGI @traceai/fi-core export check", "npm run export-trace", bridgeDir);

// 5. Regenerate third-party notices
run("Third-party notices check", "node scripts/generate-third-party-notices.mjs");

console.log("\nALL CHECKS PASSED END TO END.");
