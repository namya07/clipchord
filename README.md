<div align="center">

<img src="src-tauri/icons/128x128.png" alt="ClipChord Icon" width="84" height="84" />

# ClipChord

**A Dynamic Island hardware switchboard for your clipboard.**

[![CI](https://github.com/namya07/clipchord/actions/workflows/ci-release.yml/badge.svg)](https://github.com/namya07/clipchord/actions/workflows/ci-release.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-E59532.svg)](LICENSE)
[![Built with Tauri v2](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)](https://v2.tauri.app/)
[![Rust](https://img.shields.io/badge/Rust-Core-CE412B?logo=rust&logoColor=white)](src-tauri/)
[![Platforms](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-4E9F76)](#platform-support-matrix)

<br />

<img src="docs/assets/switchboard-dark.png" alt="ClipChord Dynamic Island — Studio Carbon Switchboard" width="760" />

</div>

---

## Preview

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/assets/compact-island.png" alt="Compact Dynamic Island Pill" width="100%" />
      <br />
      <sub><strong>Compact Island Pill</strong> — Live 3&times;3 LED dot matrix, secret shield timer &amp; Zipper count</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/switchboard-light.png" alt="Rams Ceramic Theme" width="100%" />
      <br />
      <sub><strong>Rams Ceramic Theme</strong> — Matte ceramic keycaps, recessed icon rail &amp; color-independent status glyphs</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/assets/command-palette.png" alt="Command Palette" width="100%" />
      <br />
      <sub><strong>Command Palette (Ctrl/Cmd+K)</strong> — Fuzzy-search actions, zero-leak masking, all 10 transforms &amp; clips</sub>
    </td>
  </tr>
</table>

---

## Why ClipChord?

Most clipboard managers dump an endless chronological history you have to scroll through — or steal 15 colliding hotkeys (`Ctrl+1..9`). Built with **Tauri v2 (Rust + modular, zero-framework Vanilla TypeScript/CSS)** and **100% locally bundled offline fonts**, ClipChord gives developers **five focused superpowers** inside a tiny, strictly offline binary:

1. **Dynamic Island + 3×3 Customizable Keycap Deck (`1`–`9`)**
   - **Compact Pill:** Floats quietly at the top-center of your screen with a live 3×3 LED dot matrix mirroring occupied, locked, and secret slots, plus your Zipper queue counter and ticking secret countdown.
   - **Inline Slot Labels:** Rename any occupied slot (`USER`, `QUERY`, `HOOK`, `DEPLOY`) directly on the keycap for instant recall — no memorizing bare slot numbers.
   - **Accessible Hardware Craft:** Bead-blasted **Studio Carbon** (dark) and **Rams Ceramic** (light) finishes, recessed icon rail, color-independent resting lock/shield glyphs, high-contrast neutral `:focus-visible` rings, and an in-app **Reduced Motion** switch.
2. **Searchable History + Universal Command Palette (`Ctrl/Cmd+K`)**
   - Outgrown 9 slots? Open **History** to search recent copies (targeted DOM updates preserve focus & caret), filter by `JSON` / `CODE` / `CMD` / `URL` / `EMAIL` / `SECRET`, paste directly, or pin back to a slot.
   - Press **`Ctrl/Cmd+K`** inside the Island to search actions, Zero-Leak Secret Masking, deck export, all 10 transforms, slots, and history from the keyboard.
3. **Zipper Queue (FIFO Paste Tape)**
   - Queue multi-field values (`client_id`, `client_secret`, `redirect_uri`) with `Shift+Q` and pop-paste them sequentially with `Q` — or headlessly anywhere via **`Ctrl+Alt+Q`**.
4. **10-Mode Developer Transform Registry (`Tab` + `+5`)**
   - **Primary Dial:** `RAW` · `TS` (JSON → TypeScript) · `ENV` (JSON/pairs → escaped `.env`) · `1-LINE` (JSON minify / shell join) · `CASE` (`snake_case` ↔ `camelCase`).
   - **Extended (`+5` / `⌘K`):** `FMT` (JSON validate & format) · `ZOD` (JSON → Zod schema) · `YAML` (JSON → YAML) · `B64` (auto Base64) · `URL` (auto percent-encode/decode).
   - Resets to `RAW` every time the Island opens to prevent accidental transformed pastes. See [docs/transformation-engine.md](docs/transformation-engine.md).
5. **Secret Auto-Burn Shield (Best-Effort RAM-Only) & Offline Portability**
   - **Multi-layer detection:** 13 high-precision regex rules plus structured JSON, YAML, and CLI credential detection (`--token=`, `--password`, `curl -u`) across **slots, Zipper Queue, and History**, filtering obvious placeholders.
   - **Zero-Leak Masking:** Toggle screen-share mode in Settings or `⌘K` to render every secret as `••••••••••••••••`.
   - **Observable Atomic Persistence:** Unique temp-file writes with `fsync`, `0o600` Unix permissions, `schemaVersion: 1 → 2` migration, non-clobbering corrupt backups, and surfaced Retry banners on write error.
   - **Non-Secret Backup:** Export/Import slots and history JSON (secrets and locked slots are excluded). See [SECURITY.md](SECURITY.md) for the honest lifecycle & copy map.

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

*Ubuntu, macOS, and Windows all compile, run unit tests, and pass `cargo clippy -- -D warnings` on every push in GitHub Actions.*

---

## Quick Start

### 1. Preview the Interactive UI in Any Browser
No Rust build required to try the Dynamic Island, History, Command Palette, Zero-Leak Masking, and live paste sandbox:
```bash
git clone https://github.com/namya07/clipchord.git
cd clipchord
npm ci
npm run dev
```

### 2. Run the Full Tauri v2 Desktop App
Install platform prerequisites (on Ubuntu/Debian):
```bash
sudo apt-get update && sudo apt-get install -y \
  libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
  librsvg2-dev libssl-dev patchelf
```
Then launch the native app:
```bash
npm run tauri dev
```

### 3. Run the Full Test & Lint Suite
```bash
npm run check                                                                  # Biome + tsc + Vitest (18 tests) + Vite build
cd src-tauri && cargo fmt --check && cargo test --all-targets && cargo clippy --all-targets -- -D warnings  # 49 Rust tests
```

---

## Architecture & Docs

- [docs/architecture.md](docs/architecture.md) — System diagram, modular frontend & layer boundaries
- [docs/transformation-engine.md](docs/transformation-engine.md) — All 10 transforms & how to add more
- [docs/designs/clipchord-design.md](docs/designs/clipchord-design.md) — Living EGM architecture spec

```text
clipchord/
├── .github/workflows/ci-release.yml  # Ubuntu + macOS + Windows CI & release workflow
├── biome.json & vitest.config.ts     # Frontend linting, formatting & Vitest config
├── docs/
│   ├── assets/                       # Fresh v0.3 screenshots (dark, light, pill, palette)
│   ├── architecture.md               # High-level diagram & layer overview
│   ├── transformation-engine.md      # 10-mode transform registry reference
│   └── designs/clipchord-design.md   # Living EGM architecture specification
├── scripts/generate_icons.py         # Zero-dependency PNG/ICO/ICNS icon generator
├── src/                              # Modular Vanilla TS + CSS (bundled @fontsource fonts)
│   ├── types.ts                      # 1:1 camelCase wire DTOs
│   ├── state.ts                      # Pure formatting, filtering & Command Palette logic
│   ├── keyboard.ts                   # Focus-guarded keyboard engine
│   ├── toast.ts                      # Compact & floating inline toast controller
│   ├── icons.ts                      # Accessible hardware SVG icon map
│   ├── playground.ts                 # Browser-only interactive sandbox
│   ├── styles.css                    # Spring morphs, micro-grain & Studio Carbon / Rams Ceramic
│   ├── bridge.ts                     # Adapter facade
│   ├── bridge/                       # tauri.ts IPC, browser.ts simulator, transforms.ts parity
│   ├── views/                        # compact, switchboard, history, palette, settings
│   ├── __tests__/                    # Vitest suites (18 unit & offline/CSP contract tests)
│   └── main.ts                       # Lean orchestrator (root delegation + targeted updates)
└── src-tauri/
    ├── capabilities/default.json     # Least-privilege WebView ACL (no JS clipboard/shortcut perms)
    └── src/
        ├── core/                     # Pure Rust engine (49 unit & concurrency tests)
        │   ├── models.rs             # Zeroizing<String> ClipEntry & camelCase DTOs
        │   ├── secrets.rs            # Regex + JSON/YAML/CLI detector, strict masking & SHA-256
        │   ├── transforms.rs         # 10-mode transform registry & pure-Rust implementations
        │   ├── store.rs              # 9-slot deck, Zipper FIFO, History, export/import & burn-all
        │   └── persistence.rs        # Atomic 0o600 JSON, fsync, v1→v2 migration & backup recovery
        ├── platform/paste.rs         # Windows / macOS / Linux X11 / Wayland paste engine
        └── lib.rs                    # Tauri shell, surfaced save errors, tray & expiry watcher
```

---

## Security, Contributing & License

- **Privacy & Threat Model:** Strictly zero external network calls (fonts bundled locally; locked CSP), zero cloud sync, zero telemetry. See [SECURITY.md](SECURITY.md) for the honest lifecycle & copy map, limitations, and vulnerability disclosure process.
- **Contributing:** PRs and feature ideas are welcome — read [CONTRIBUTING.md](CONTRIBUTING.md) and our [EGM design spec](docs/designs/clipchord-design.md).
- **Changelog:** Track releases in [CHANGELOG.md](CHANGELOG.md).
- **License:** [MIT](LICENSE) © ClipChord Contributors
