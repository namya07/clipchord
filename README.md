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

<img src="docs/assets/switchboard-dark.png" alt="ClipChord Dynamic Island — Matte Obsidian Switchboard" width="760" />

</div>

---

## Preview

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/assets/compact-island.png" alt="Compact Dynamic Island Pill" width="100%" />
      <br />
      <sub><strong>Compact Dynamic Island Pill</strong> — Live 3&times;3 LED dot matrix, secret burn timer &amp; Zipper count</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/switchboard-light.png" alt="Ceramic Daylight Theme" width="100%" />
      <br />
      <sub><strong>Ceramic Daylight Theme</strong> — Tactile hardware switchboard with live secret shield &amp; burn fuse</sub>
    </td>
  </tr>
</table>

---

## Why ClipChord?

Most clipboard managers dump an endless chronological history you have to scroll through — or steal 15 colliding hotkeys (`Ctrl+1..9`). Built with **Tauri v2 (Rust + zero-framework Vanilla TypeScript/CSS)**, ClipChord gives developers four focused superpowers inside a tiny, local-first binary:

1. **Dynamic Island + 3×3 Spatial Keycap Deck (`1`–`9`)**
   - **Compact Pill:** Floats quietly at the top-center of your screen with a live 3×3 LED dot matrix mirroring occupied, locked, and secret slots, plus your Zipper queue counter and ticking secret countdown.
   - **Activity Pulse:** Blooms into a brief toast pill confirming paste, stash, Zipper pop, or secret burn before retracting smoothly.
   - **Expanded Switchboard:** Sculpted **Matte Obsidian** and **Ceramic Daylight** keycaps built for spatial muscle memory, lock toggles, and instant hover/focus previews.
2. **Zipper Queue (FIFO Paste Tape)**
   - Queue multi-field values (`client_id`, `client_secret`, `redirect_uri`) with `Shift+Q` and pop-paste them sequentially with `Q` — or headlessly anywhere via **`Ctrl+Alt+Q`**.
3. **5-Mode Hardware Transform Dial (`Tab`)**
   - **`RAW`** — Verbatim original snippet.
   - **`TS`** — JSON object/array → TypeScript interfaces (merges heterogeneous arrays, marks optional `?` keys, quotes non-identifiers, guards nesting depth).
   - **`ENV`** — JSON object or `key: value` / `key=value` lines → flattened, safely escaped `.env` pairs.
   - **`1-LINE`** — Minifies JSON or joins multiline shell `\` continuations into one line.
   - **`CASE`** — Token-wise `snake_case` ↔ `camelCase` conversion (handles acronyms like `getUserID` and preserves quotes/URLs).
   - Resets to `RAW` every time the Island opens to prevent accidental transformed pastes.
4. **Secret Auto-Burn Shield (RAM-Only)**
   - High-precision detection (Stripe, OpenAI, Anthropic, GitHub, AWS, Slack, npm, JWT, PEM, Auth headers, credentialed DB URLs, sensitive env keys) with zero noisy entropy guessing.
   - Protects **both** keycap slots **and** Zipper Queue items.
   - Stored strictly in `Zeroizing<String>` RAM — excluded from `deck.json`, masked in IPC previews, un-lockable against expiry, and cleared from the OS clipboard via SHA-256 match after paste or TTL expiry.
   - Manual **Shield / Mark Safe** toggle on every keycap.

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
| `Q` / `Shift+Q` | Pop Zipper head / Enqueue staged clipboard |
| `Tab` / `Shift+Tab` | Cycle Transform Dial (`RAW` → `TS` → `ENV` → `1-LINE` → `CASE`) |
| Arrows + `Enter` | Navigate and trigger keycaps |
| `Esc` | Exit Settings → Cancel Stash → Collapse to Compact Pill |

---

## Platform Support Matrix

| OS / Session | Auto-Paste | Global Hotkeys | Notes |
| --- | --- | --- | --- |
| **Windows 10/11** | `SendInput` (`Ctrl+V`) | Native | Falls back to Copy-Only if target window is elevated (UIPI) |
| **macOS** | `CGEvent` (`Cmd+V`) | Native | Grant Accessibility permission for auto-paste; runs as Accessory app so focus returns cleanly |
| **Linux (X11)** | Pure-Rust `x11rb` XTest | Native | Zero `libxdo-dev` runtime dependency |
| **Linux (Wayland)** | Honest `Copy-Only` | Compositor CLI | Bind a compositor shortcut to `clipchord --toggle` or `clipchord --pop` (routed via single-instance) |

---

## Quick Start

### 1. Preview the Interactive UI in Any Browser
No Rust build required to try the Dynamic Island and live paste sandbox:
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
npm run typecheck
npm run build
cd src-tauri && cargo test --all-targets && cargo clippy --all-targets -- -D warnings
```

---

## Architecture

```text
clipchord/
├── docs/
│   ├── assets/                   # README screenshots
│   └── designs/
│       └── clipchord-design.md   # Living EGM architecture specification
├── scripts/
│   └── generate_icons.py         # Zero-dependency PNG/ICO/ICNS icon generator
├── src/                          # Zero-framework Vanilla TS + CSS Dynamic Island UI
│   ├── types.ts                  # 1:1 camelCase wire DTOs
│   ├── bridge.ts                 # Tauri v2 IPC + browser preview engine
│   ├── playground.ts             # Browser-only interactive sandbox
│   ├── styles.css                # Spring morph engine & Matte Obsidian / Ceramic Daylight themes
│   └── main.ts                   # Controller, focus guards & burn countdown ticker
└── src-tauri/
    ├── capabilities/default.json # Least-privilege WebView ACL (no JS clipboard/shortcut perms)
    └── src/
        ├── core/                 # Pure, headless-testable Rust engine (30 unit tests)
        │   ├── models.rs         # Zeroizing<String> ClipEntry & camelCase DTOs
        │   ├── secrets.rs        # High-precision regex detector, masking & SHA-256
        │   ├── transforms.rs     # Deterministic RAW / TS / ENV / 1-LINE / CASE engine
        │   ├── store.rs          # 9-slot deck, Zipper FIFO, atomic staging & TTL burn
        │   └── persistence.rs    # Atomic 0o600 JSON persistence (secrets strictly excluded)
        ├── platform/paste.rs     # Windows / macOS / Linux X11 / Wayland paste engine
        └── lib.rs                # Tauri shell, tray, single-instance CLI & expiry watcher
```

---

## Security, Contributing & License

- **Privacy & Threat Model:** Zero network calls, zero cloud sync, zero telemetry. See [SECURITY.md](SECURITY.md) for the full threat model and vulnerability disclosure process.
- **Contributing:** PRs and feature ideas are welcome — read [CONTRIBUTING.md](CONTRIBUTING.md) and our [EGM design spec](docs/designs/clipchord-design.md).
- **Changelog:** Track releases in [CHANGELOG.md](CHANGELOG.md).
- **License:** [MIT](LICENSE) © ClipChord Contributors
