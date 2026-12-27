# Deployment & Cross-Platform Releases

InvariaGate is **offline-first**, **Docker-less**, and builds **6 unsigned desktop targets** automatically through GitHub Actions (`.github/workflows/release.yml`) on every `v*` tag push.

## Release Pipeline Flowchart

```mermaid
flowchart LR
    Tag["git push origin v*"] --> CI["GitHub Actions Matrix"]
    CI --> Win["Windows\n(x64 / arm64 .exe / .msi)"]
    CI --> Mac["macOS\n(Apple Silicon / Intel .dmg)"]
    CI --> Lin["Linux\n(x64 / arm64 .AppImage / .deb)"]
    Win --> Rel["GitHub Release Artifacts\n+ Checksums"]
    Mac --> Rel
    Lin --> Rel
```

---

## 1. Release Matrix

| Operating System | Architectures | Packages | Code Signing |
|---|---|---|---|
| **Windows** | `x64`, `ARM64` | `.msi`, `.exe` (NSIS) | Unsigned (free) |
| **macOS** | `ARM64` (Apple Silicon), `x64` (Intel) | `.dmg` | Unsigned (free) |
| **Linux** (Debian / Fedora / Universal) | `x64`, `ARM64` | `.deb`, `.rpm`, `.AppImage` | Unsigned (free) |

---

## 2. Running Unsigned Builds

- **Windows (SmartScreen):** Click **More info** -> **Run anyway**.
- **macOS (Gatekeeper):**
  ```bash
  xattr -cr /Applications/InvariaGate.app
  ```
- **Linux:**
  ```bash
  chmod +x InvariaGate_*.AppImage && ./InvariaGate_*.AppImage
  sudo dpkg -i invariagate_*.deb
  sudo rpm -i invariagate-*.rpm
  ```

---

## 3. Local Development Build

Prerequisites: **Rust (`stable` via `rustup`)** and **Node.js 22+**.

```powershell
npm install
npm run build
npm run tauri dev
```

---

## 4. Faster Local & CI Dev/Test Builds (Windows / Linux / macOS)

`src-tauri/Cargo.toml` enables cross-platform zero-compromise speedups without affecting release binaries:
- `crate-type = ["lib"]` skips redundant `cdylib` and `staticlib` linking during desktop builds.
- `[profile.dev]` sets `debug = "line-tables-only"` and `incremental = true` (keeps exact file:line backtraces while cutting `.pdb`/DWARF link time).
- `[profile.dev.package."*"]` sets `opt-level = 2` so dependencies stay fast at runtime without recompiling on your edits.
- Iterate quickly with `cargo test --manifest-path src-tauri/Cargo.toml --lib`.
- **Windows:** Adding `src-tauri\target` to Windows Defender Exclusions typically gives the biggest local speedup (2-3x faster linking).
- **Linux / macOS / CI:** Optional faster linkers (`mold`, `lld-link`) and `sccache` can be enabled per environment without changing `Cargo.toml`.

---

## 5. App Icons

Desktop icons in `src-tauri/icons/` (`icon.ico`, `icon.icns`, `icon.png`, `32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`) are generated directly from the full-bleed 1024x1024 vector source [assets/logo.svg](../../assets/logo.svg):

```powershell
npx tauri icon assets/logo.svg -o src-tauri/icons
```
