# Deployment & Cross-Platform Releases

InvariaGate is **offline-first**, **Docker-less**, and builds **6 unsigned desktop targets** automatically through GitHub Actions (`.github/workflows/release.yml`) on every `v*` tag push.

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

## 4. App Icons

Desktop icons in `src-tauri/icons/` (`icon.ico`, `icon.icns`, `icon.png`, `32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`) are generated directly from the full-bleed 1024x1024 vector source [assets/logo.svg](../../assets/logo.svg):

```powershell
npx tauri icon assets/logo.svg -o src-tauri/icons
```
