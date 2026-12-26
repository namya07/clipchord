<div align="center">

<img src="src-tauri/icons/128x128.png" alt="ClipChord Icon" width="84" height="84" />

# ClipChord

**A Dynamic Island hardware switchboard for your clipboard — 9 labeled slots, FIFO paste tape, 10 live code transforms & RAM-only secret auto-burn.**

[![CI](https://github.com/namya07/clipchord/actions/workflows/ci-release.yml/badge.svg)](https://github.com/namya07/clipchord/actions/workflows/ci-release.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-4E9F76?logo=githubpages&logoColor=white)](https://namya07.github.io/clipchord/)
[![Latest Release](https://img.shields.io/github/v/release/namya07/clipchord?color=E59532&label=release)](https://github.com/namya07/clipchord/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-E59532.svg)](LICENSE)
[![Built with Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-Core-CE412B?logo=rust&logoColor=white)](src-tauri/)
[![100% Offline](https://img.shields.io/badge/network-100%25%20offline-4E9F76)](SECURITY.md)

<p>
  <a href="https://namya07.github.io/clipchord/"><strong>▶ Try Live Interactive Demo</strong></a>
  &nbsp;·&nbsp;
  <a href="https://github.com/namya07/clipchord/releases/latest"><strong>⬇ Download Latest Release</strong></a>
  &nbsp;·&nbsp;
  <a href="SECURITY.md"><strong>🛡 Threat Model</strong></a>
</p>

<br />

<img src="docs/assets/clipchord-demo.gif" alt="ClipChord Dynamic Island animated walkthrough — morphing pill, 3x3 keycap deck, live TS/Zod transforms, Command Palette, Zero-Leak masking & Rams Ceramic theme" width="760" />

</div>

---

## Try It or Install

### 1. Zero-Install Live Demo (1 second)
Launch the full Dynamic Island UI, 10 live code transforms, Command Palette (`Ctrl/Cmd+K`), Zipper Queue, and Zero-Leak masking right in your browser — nothing sent to any server:

👉 **[https://namya07.github.io/clipchord/](https://namya07.github.io/clipchord/)**

### 2. Download Desktop Installers
Grab pre-built installers for **Windows** (`.msi` / `.exe`), **macOS** (`.dmg`), and **Linux** (`.AppImage` / `.deb`) from **[GitHub Releases](https://github.com/namya07/clipchord/releases/latest)**.

### 3. Build from Source
```bash
git clone https://github.com/namya07/clipchord.git
cd clipchord
npm ci
npm run tauri dev
```
*(Ubuntu/Debian requires: `libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libssl-dev patchelf`.)*

---

## Why ClipChord vs. Other Clipboard Managers?

Most clipboard managers give you an endless scrolling log you have to grep through — or steal 10+ colliding global hotkeys. ClipChord is built specifically for **developer workflows**:

| Feature | ClipChord | Maccy | Ditto | CopyQ | Raycast Clipboard |
| --- | :---: | :---: | :---: | :---: | :---: |
| **Windows + macOS + Linux** | ✅ | macOS only | Windows only | ✅ | macOS only |
| **Spatial 3×3 labeled keycap deck (`1`–`9`)** | ✅ | — | — | Tabs only | — |
| **Dynamic Island morph (`344×64 ↔ 640×556`)** | ✅ | — | — | — | — |
| **FIFO Zipper paste tape (`Ctrl+Alt+Q`)** | ✅ | — | — | Scripted | — |
| **10 built-in code transforms (`TS`/`ZOD`/`ENV`/`YAML`…)** | ✅ | — | — | Custom JS | Extensions |
| **RAM-only secret auto-burn + Zero-Leak mask** | ✅ | Ignore rules | — | — | Paid / rules |
| **100% offline, bundled fonts, zero telemetry** | ✅ | ✅ | ✅ | ✅ | Cloud optional |
| **Zero-install browser live demo** | ✅ | — | — | — | — |

---

## Three 10-Second Workflows

1. **Fill an OAuth setup form in 3 taps (Zipper Queue)**
   Copy `client_id`, `client_secret`, and `redirect_uri` — press `Shift+Q` to queue each onto the FIFO tape (`client_secret` stays shielded in RAM only with a ticking burn fuse). Hit `Ctrl+Alt+Q` three times in the browser form to pop-paste them in exact order.
2. **Convert an API response into TypeScript or Zod without leaving your editor**
   Copy any JSON payload, press `Ctrl+Alt+V` (`Cmd+Option+V`), tap `Tab` to `TS` (or `+5` → `ZOD` / `YAML` / `FMT`), preview the result live in the Inspector bar, and press **`1`** to paste straight into your IDE — or click **`Copy`** to grab it without collapsing the island.
3. **Share your screen without leaking credentials (Zero-Leak Shield)**
   Paste a Stripe/OpenAI/GitHub token, DB URI, JSON key, YAML secret, or `curl -u` command. ClipChord detects it automatically, excludes it from disk, counts down its burn timer, and wipes matching OS clipboard bytes via SHA-256. Toggle **Zero-Leak Masking** (`⌘K`) so every secret renders as `••••••••••••••••`.

---

## Preview

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/compact-island.png" alt="Compact Dynamic Island Pill" width="100%" />
      <br />
      <sub><strong>Compact Island Pill (344×64)</strong> — Live 3&times;3 LED dot matrix, secret timer &amp; pass-through desktop bounds</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/switchboard-light.png" alt="Rams Ceramic Theme" width="100%" />
      <br />
      <sub><strong>Rams Ceramic Theme</strong> — Matte ceramic keycaps, 1-click Inspector Copy &amp; color-independent status glyphs</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/command-palette.png" alt="Command Palette" width="100%" />
      <br />
      <sub><strong>Command Palette (Ctrl/Cmd+K)</strong> — Fuzzy-search actions, zero-leak masking, all 10 transforms &amp; clips</sub>
    </td>
  </tr>
</table>

---

## Core Superpowers

1. **Dynamic Island + Non-Blocking Compact Window (`344×64 ↔ 640×556`)**
   - Automatically resizes the frameless HiDPI window between the collapsed pill (`344×64`), activity toast (`420×76`), and expanded panels (`640×556`) so desktop clicks outside the pill pass straight through.
   - Rename any occupied slot (`USER`, `QUERY`, `HOOK`, `DEPLOY`) directly on the keycap for instant recall — in **Studio Carbon** (dark) or **Rams Ceramic** (light) finishes with an in-app **Reduced Motion** switch.
2. **Background Clipboard Watcher + Searchable History + Command Palette (`Ctrl/Cmd+K`)**
   - Self-write-aware 650ms Rust watcher automatically captures OS `Ctrl/Cmd+C` copies into History, persists non-secret items, and arms RAM-only TTL expiry immediately on detected secrets. Toggleable in Settings (**Background Clipboard Capture**).
   - Filter History by `JSON` / `CODE` / `CMD` / `URL` / `EMAIL` / `SECRET`, paste directly, or pin back to a slot. Targeted DOM updates preserve search input focus and caret position.
3. **Zipper Queue (FIFO Paste Tape)**
   - Queue up to 50 sequential values with `Shift+Q` and pop-paste them with `Q` — or headlessly anywhere via **`Ctrl+Alt+Q`**.
4. **10-Mode Developer Transform Registry (`Tab` + `+5`)**
   - **Primary Dial:** `RAW` · `TS` (JSON → TypeScript) · `ENV` (JSON/pairs → escaped `.env`) · `1-LINE` (JSON minify / shell join) · `CASE` (`snake_case` ↔ `camelCase`).
   - **Extended (`+5` / `⌘K`):** `FMT` (JSON validate & format) · `ZOD` (JSON → Zod schema) · `YAML` (JSON → YAML) · `B64` (auto Base64) · `URL` (auto percent-encode/decode).
   - Includes a 1-click **Copy** button right inside the Inspector bar and resets to `RAW` every time the island opens. See [docs/transformation-engine.md](docs/transformation-engine.md).
5. **Secret Auto-Burn Shield (Best-Effort RAM-Only) & Offline Portability**
   - 13 high-precision regex rules plus bounded structured JSON, YAML, and CLI credential detection across **slots, Zipper Queue, and History**, filtering obvious placeholders.
   - **Zero-Leak Masking** renders every secret as `••••••••••••••••`; **observable atomic persistence** (`fsync` + `0o600` Unix perms + `schemaVersion: 1 → 2` migration) surfaces any write error via a **Retry** banner; export/import non-secret JSON backups anytime. See [SECURITY.md](SECURITY.md).

---

## Shortcuts

### Global Chords *(Customizable in Settings with atomic rollback)*
| Chord | Action |
| --- | --- |
| `Ctrl+Alt+V` *(macOS: `Cmd+Option+V`)* | Toggle Dynamic Island Switchboard |
| `Ctrl+Alt+Q` *(macOS: `Cmd+Option+Q`)* | Headless Zipper Queue pop-paste (`RAW` mode) |

### Inside the Expanded Switchboard
| Key | Action |
| --- | --- |
| `1`–`9` *(or Numpad)* | Paste slot (applying active Transform Dial) |
| `Shift+1`–`9` or `S` → `1`–`9` | Stash current staged clipboard snapshot into slot |
| `Ctrl/Cmd+K` | Open Universal Command Palette |
| `Q` / `Shift+Q` | Pop Zipper head / Enqueue staged clipboard |
| `Tab` / `Shift+Tab` | Cycle Transform Dial (includes extended modes when `+5` is open) |
| Arrows + `Enter` | Navigate and trigger keycaps |
| `Esc` | Exit edit/modal → Cancel Stash → Collapse to Compact Pill |

---

## Platform Support Matrix

| OS / Session | Clipboard | Global Hotkeys | Auto-Paste | Notes |
| --- | --- | --- | --- | --- |
| **Windows 10/11** | Native | Native | `SendInput` (`Ctrl+V`) | Falls back to Copy-Only if target window is elevated (UIPI) |
| **macOS** | Native | Native | `CGEvent` (`Cmd+V`) | Grant Accessibility permission, then click **Re-check** in Settings; runs as Accessory app so focus returns cleanly |
| **Linux (X11)** | Native | Native | Pure-Rust `x11rb` XTest | Zero `libxdo-dev` runtime dependency |
| **Linux (Wayland)** | Native | Compositor CLI | Honest `Copy-Only` | Wayland blocks synthetic input; bind a compositor shortcut to `clipchord --toggle` or `clipchord --pop` |

*Ubuntu 24.04 and Windows run full build, unit tests, and `cargo clippy -- -D warnings` on every push; macOS runs on a dedicated weekly/manual workflow ([`macos-check.yml`](.github/workflows/macos-check.yml)) and on every tagged release matrix.*

---

## Local Development & Verification

```bash
npm run dev                                                                  # Browser sandbox on localhost:5173
npm run check                                                                # Biome + tsc + Vitest (19 tests) + Vite build
cd src-tauri && cargo fmt --check && cargo test --all-targets && cargo clippy --all-targets -- -D warnings  # 49 Rust tests
```

---

## Architecture & Docs

- [docs/architecture.md](docs/architecture.md) — System diagram, dynamic bounds, clipboard watcher & modular frontend
- [docs/transformation-engine.md](docs/transformation-engine.md) — All 10 transforms & how to add more
- [docs/designs/clipchord-design.md](docs/designs/clipchord-design.md) — Living EGM architecture spec

```text
clipchord/
├── .github/workflows/
│   ├── ci-release.yml                # Ubuntu + Windows push CI & cross-platform v* release
│   ├── macos-check.yml               # Manual & weekly macOS test/clippy check
│   └── pages.yml                     # Zero-backend GitHub Pages live demo deploy
├── docs/
│   ├── assets/                       # Demo GIF, social preview (1280×640) & cropped PNGs
│   ├── architecture.md               # High-level diagram & layer overview
│   ├── transformation-engine.md      # 10-mode transform registry reference
│   └── designs/clipchord-design.md   # Living EGM architecture specification
├── scripts/
│   ├── build_showcase_media.py       # Pillow cropper, GIF builder & social card generator
│   └── generate_icons.py             # Zero-dependency PNG/ICO/ICNS icon generator
├── src/                              # Modular Vanilla TS + CSS (bundled @fontsource fonts)
│   ├── types.ts / state.ts / keyboard.ts / toast.ts / icons.ts
│   ├── playground.ts                 # Browser-only demo (auto-morph, presets, Star link)
│   ├── bridge/                       # tauri.ts IPC, browser.ts simulator, transforms.ts parity
│   ├── views/                        # compact, switchboard, history, palette, settings
│   ├── __tests__/                    # Vitest suites (19 unit & offline/CSP contract tests)
│   └── main.ts                       # Lean orchestrator (root delegation + window mode sync)
└── src-tauri/
    ├── capabilities/default.json     # Least-privilege WebView ACL (no JS clipboard/shortcut perms)
    └── src/
        ├── core/                     # Pure Rust engine (49 unit & concurrency tests)
        │   ├── models.rs / secrets.rs / transforms.rs / store.rs / persistence.rs
        ├── platform/paste.rs         # Windows / macOS / Linux X11 / Wayland paste engine
        └── lib.rs                    # Dynamic window bounds, clipboard watcher, tray & expiry
```

---

## Security, Contributing & License

- **Privacy & Threat Model:** Zero external network calls (fonts bundled locally; locked CSP), zero cloud sync, zero telemetry. See [SECURITY.md](SECURITY.md) for the honest lifecycle & copy map, limitations, and vulnerability disclosure process.
- **Contributing:** PRs and feature ideas are welcome — check [CONTRIBUTING.md](CONTRIBUTING.md) and our [EGM design spec](docs/designs/clipchord-design.md), or start a thread in [Discussions](https://github.com/namya07/clipchord/discussions).
- **Changelog:** Track releases in [CHANGELOG.md](CHANGELOG.md).
- **License:** [MIT](LICENSE) © ClipChord Contributors
