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
    <td align="center" width="50%">
      <img src="docs/assets/compact-island.png" alt="Compact Dynamic Island Pill" width="100%" />
      <br />
      <sub><strong>Compact Dynamic Island Pill</strong> — Live 3&times;3 LED dot matrix, secret burn timer &amp; Zipper count</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/assets/switchboard-light.png" alt="Rams Ceramic Theme" width="100%" />
      <br />
      <sub><strong>Rams Ceramic Theme</strong> — Tactile hardware switchboard with live secret shield &amp; burn fuse</sub>
    </td>
  </tr>
</table>

---

## Why ClipChord?

Most clipboard managers dump an endless chronological history you have to scroll through — or steal 15 colliding hotkeys (`Ctrl+1..9`). Built with **Tauri v2 (Rust + zero-framework Vanilla TypeScript/CSS)**, ClipChord gives developers four focused superpowers inside a tiny, local-first binary:

1. **Dynamic Island + 3×3 Customizable Keycap Deck (`1`–`9`)**
   - **Compact Pill:** Floats quietly at the top-center of your screen with a live 3×3 LED dot matrix mirroring occupied, locked, and secret slots, plus your Zipper queue counter and ticking secret countdown.
   - **Inline Slot Labels:** Rename any occupied slot (`USER`, `QUERY`, `HOOK`, `DEPLOY`) directly on the keycap for instant recall — no memorizing bare slot numbers.
   - **Expanded Switchboard:** Sculpted **Studio Carbon** and **Rams Ceramic** keycaps with lock toggles and hover/focus transform previews.
2. **Searchable History + Universal Command Palette (`Ctrl/Cmd+K`)**
   - Outgrown 9 slots? Open **History** to search recent copies, filter by `JSON` / `CODE` / `CMD` / `URL` / `EMAIL` / `SECRET`, paste directly, or pin back to a slot.
   - Press **`Ctrl/Cmd+K`** inside the Island to fuzzy-search actions, all 10 transforms, slots, and history from the keyboard.
3. **Zipper Queue (FIFO Paste Tape)**
   - Queue multi-field values (`client_id`, `client_secret`, `redirect_uri`) with `Shift+Q` and pop-paste them sequentially with `Q` — or headlessly anywhere via **`Ctrl+Alt+Q`**.
4. **10-Mode Developer Transform Registry (`Tab` + `+5`)**
   - **Primary Dial:** `RAW` · `TS` (JSON → TypeScript) · `ENV` (JSON/pairs → escaped `.env`) · `1-LINE` (JSON minify / shell join) · `CASE` (`snake_case` ↔ `camelCase`).
   - **Extended (`+5` / `⌘K`):** `FMT` (JSON validate & format) · `ZOD` (JSON → Zod schema) · `YAML` (JSON → YAML) · `B64` (auto Base64) · `URL` (auto percent-encode/decode).
   - Resets to `RAW` every time the Island opens to prevent accidental transformed pastes. See [docs/transformation-engine.md](docs/transformation-engine.md).
5. **Secret Auto-Burn Shield (Best-Effort RAM-Only)**
   - High-precision detection (Stripe, OpenAI, Anthropic, GitHub, AWS, Slack, npm, JWT, PEM, Auth headers, credentialed DB URLs, sensitive env keys) across **slots, Zipper Queue, and History**.
   - Wrapped in `Zeroizing<String>`, excluded from `deck.json`, masked across IPC previews, un-lockable against expiry, and cleared from the OS clipboard via SHA-256 match after paste, TTL expiry, or **Burn All Secrets** (tray / palette / settings).
   - ClipChord does not claim guaranteed OS-level memory erasure (see [SECURITY.md](SECURITY.md)).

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

| OS / Session | Auto-Paste | Global Hotkeys | Notes |
| --- | --- | --- | --- |
| **Windows 10/11** | `SendInput` (`Ctrl+V`) | Native | Falls back to Copy-Only if target window is elevated (UIPI) |
| **macOS** | `CGEvent` (`Cmd+V`) | Native | Grant Accessibility permission for auto-paste; runs as Accessory app so focus returns cleanly |
| **Linux (X11)** | Pure-Rust `x11rb` XTest | Native | Zero `libxdo-dev` runtime dependency |
| **Linux (Wayland)** | Honest `Copy-Only` | Compositor CLI | Bind a compositor shortcut to `clipchord --toggle` or `clipchord --pop` (routed via single-instance) |

---

## Quick Start

### 1. Preview the Interactive UI in Any Browser
No Rust build required to try the Dynamic Island, History, Command Palette, and live paste sandbox:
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

## Architecture & Docs

- [docs/architecture.md](docs/architecture.md) — System diagram & layer boundaries
- [docs/transformation-engine.md](docs/transformation-engine.md) — All 10 transforms & how to add more
- [docs/designs/clipchord-design.md](docs/designs/clipchord-design.md) — Living EGM architecture spec

```text
clipchord/
├── docs/
│   ├── assets/                   # README screenshots
│   ├── architecture.md           # High-level diagram & layer overview
│   ├── transformation-engine.md  # 10-mode transform registry reference
│   └── designs/
│       └── clipchord-design.md   # Living EGM architecture specification
├── scripts/
│   └── generate_icons.py         # Zero-dependency PNG/ICO/ICNS icon generator
├── src/                          # Zero-framework Vanilla TS + CSS Dynamic Island UI
│   ├── types.ts                  # 1:1 camelCase wire DTOs
│   ├── bridge.ts                 # Tauri v2 IPC + browser preview engine
│   ├── playground.ts             # Browser-only interactive sandbox
│   ├── styles.css                # Spring morph engine & Studio Carbon / Rams Ceramic themes
│   └── main.ts                   # Switchboard, History, Command Palette & burn ticker
└── src-tauri/
    ├── capabilities/default.json # Least-privilege WebView ACL (no JS clipboard/shortcut perms)
    └── src/
        ├── core/                 # Pure, headless-testable Rust engine (39 unit tests)
        │   ├── models.rs         # Zeroizing<String> ClipEntry & camelCase DTOs
        │   ├── secrets.rs        # High-precision regex detector, Email/Cmd & SHA-256
        │   ├── transforms.rs     # 10-mode transform registry & pure-Rust implementations
        │   ├── store.rs          # 9-slot deck, Zipper FIFO, History, labels & burn-all
        │   └── persistence.rs    # Atomic 0o600 JSON persistence (schema v2, secrets excluded)
        ├── platform/paste.rs     # Windows / macOS / Linux X11 / Wayland paste engine
        └── lib.rs                # Tauri shell, tray, single-instance CLI & expiry watcher
```

---

## Security, Contributing & License

- **Privacy & Threat Model:** Zero network calls, zero cloud sync, zero telemetry. See [SECURITY.md](SECURITY.md) for the honest threat model, limitations, and vulnerability disclosure process.
- **Contributing:** PRs and feature ideas are welcome — read [CONTRIBUTING.md](CONTRIBUTING.md) and our [EGM design spec](docs/designs/clipchord-design.md).
- **Changelog:** Track releases in [CHANGELOG.md](CHANGELOG.md).
- **License:** [MIT](LICENSE) © ClipChord Contributors
