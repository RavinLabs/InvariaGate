import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");

const SPDX_LINKS = {
  MIT: "https://opensource.org/license/mit",
  "Apache-2.0": "https://www.apache.org/licenses/LICENSE-2.0",
  "BSD-2-Clause": "https://opensource.org/license/bsd-2-clause",
  "BSD-3-Clause": "https://opensource.org/license/bsd-3-clause",
  ISC: "https://opensource.org/license/isc",
  "MPL-2.0": "https://www.mozilla.org/en-US/MPL/2.0/",
  "MIT OR Apache-2.0": "https://opensource.org/license/mit",
  "Apache-2.0 OR MIT": "https://www.apache.org/licenses/LICENSE-2.0"
};

function licenseLink(spdx) {
  if (!spdx) return "Unknown";
  const clean = spdx.trim();
  const url = SPDX_LINKS[clean];
  return url ? `[${clean}](${url})` : clean;
}

function readNpmDeps(pkgJsonPath, nodeModulesDir) {
  if (!fs.existsSync(pkgJsonPath)) return [];
  const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf8"));
  const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  return Object.keys(deps)
    .sort()
    .map((name) => {
      const installedPath = path.join(nodeModulesDir, name, "package.json");
      let version = deps[name];
      let license = "See package repository";
      let homepage = `https://www.npmjs.com/package/${encodeURIComponent(name)}`;
      if (fs.existsSync(installedPath)) {
        const meta = JSON.parse(fs.readFileSync(installedPath, "utf8"));
        version = meta.version || version;
        license = meta.license || license;
        if (meta.homepage) homepage = meta.homepage;
        else if (meta.repository && typeof meta.repository === "string") homepage = meta.repository;
        else if (meta.repository && meta.repository.url) {
          homepage = meta.repository.url.replace(/^git\+/, "").replace(/\.git$/, "");
        }
      }
      return { name, version, license, url: homepage };
    });
}

function readRustDeps(cargoTomlPath, cargoLockPath) {
  if (!fs.existsSync(cargoTomlPath)) return [];
  const toml = fs.readFileSync(cargoTomlPath, "utf8");
  const lock = fs.existsSync(cargoLockPath) ? fs.readFileSync(cargoLockPath, "utf8") : "";

  const lockVersions = new Map();
  const blocks = lock.split("[[package]]");
  for (const b of blocks) {
    const nm = b.match(/^name\s*=\s*"([^"]+)"/m);
    const vm = b.match(/^version\s*=\s*"([^"]+)"/m);
    if (nm && vm && !lockVersions.has(nm[1])) {
      lockVersions.set(nm[1], vm[1]);
    }
  }

  const RUST_LICENSES = {
    tauri: "Apache-2.0 OR MIT",
    "tauri-build": "Apache-2.0 OR MIT",
    serde: "MIT OR Apache-2.0",
    serde_json: "MIT OR Apache-2.0",
    tokio: "MIT",
    rusqlite: "MIT",
    sha2: "MIT OR Apache-2.0",
    hex: "MIT OR Apache-2.0",
    uuid: "Apache-2.0 OR MIT",
    chrono: "MIT OR Apache-2.0",
    reqwest: "MIT OR Apache-2.0",
    "rig-core": "MIT",
    "portable-pty": "MIT",
    regex: "MIT OR Apache-2.0",
    thiserror: "MIT OR Apache-2.0",
    tempfile: "MIT OR Apache-2.0"
  };

  const depNames = new Set();
  let inDeps = false;
  for (const rawLine of toml.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[")) {
      inDeps =
        line === "[dependencies]" ||
        line === "[build-dependencies]" ||
        line === "[dev-dependencies]";
      continue;
    }
    if (inDeps && /^[a-zA-Z0-9_-]+\s*=/.test(line)) {
      const name = line.split("=")[0].trim();
      depNames.add(name);
    }
  }

  return Array.from(depNames)
    .sort()
    .map((name) => ({
      name,
      version: lockVersions.get(name) || "see Cargo.lock",
      license: RUST_LICENSES[name] || "See crates.io",
      url: `https://crates.io/crates/${name}`
    }));
}

const rootNpm = readNpmDeps(path.join(repoRoot, "package.json"), path.join(repoRoot, "node_modules"));
const bridgeNpm = readNpmDeps(
  path.join(repoRoot, "agent-bridge/package.json"),
  path.join(repoRoot, "agent-bridge/node_modules")
);
const rustDeps = readRustDeps(
  path.join(repoRoot, "src-tauri/Cargo.toml"),
  path.join(repoRoot, "src-tauri/Cargo.lock")
);

const lines = [
  "# Third-Party Notices",
  "",
  `Generated automatically by \`scripts/generate-third-party-notices.mjs\` on ${new Date().toISOString()}.`,
  "",
  "This repository (**InvariaGate**) is licensed under the [MIT License](LICENSE). The direct open-source dependencies below retain their respective upstream licenses.",
  "",
  "## Rust Crates (`src-tauri/Cargo.toml`)",
  "",
  "| Crate | Version | License | Upstream |",
  "|---|---|---|---|",
  ...rustDeps.map((d) => `| \`${d.name}\` | \`${d.version}\` | ${licenseLink(d.license)} | [crates.io](${d.url}) |`),
  "",
  "## Frontend & Desktop Packages (`package.json`)",
  "",
  "| Package | Version | License | Upstream |",
  "|---|---|---|---|",
  ...rootNpm.map((d) => `| \`${d.name}\` | \`${d.version}\` | ${licenseLink(d.license)} | [link](${d.url}) |`),
  "",
  "## Future AGI Bridge Packages (`agent-bridge/package.json`)",
  "",
  "| Package | Version | License | Upstream |",
  "|---|---|---|---|",
  ...bridgeNpm.map((d) => `| \`${d.name}\` | \`${d.version}\` | ${licenseLink(d.license)} | [link](${d.url}) |`),
  "",
  "## Regenerate",
  "",
  "```powershell",
  "node scripts/generate-third-party-notices.mjs",
  "```",
  ""
];

const outPath = path.join(repoRoot, "THIRD_PARTY_NOTICES.md");
fs.writeFileSync(outPath, lines.join("\n"));
console.log(
  `Wrote THIRD_PARTY_NOTICES.md (${rustDeps.length} Rust crates, ${rootNpm.length} frontend packages, ${bridgeNpm.length} bridge packages).`
);
