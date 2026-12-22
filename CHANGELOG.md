# Changelog

All notable changes to **ClipChord** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-22

### Added
- **Searchable History View**: Bounded 40-entry ring buffer with deduplication, instant search, smart content-type filter pills (`JSON`, `CODE`, `CMD`, `URL`, `EMAIL`, `SECRET`), one-click paste, pin-to-slot, and delete. Non-secret history persists in `deck.json` (schema v2, backwards-compatible with v1); secret history stays RAM-only with TTL burn.
- **Universal Command Palette (`Ctrl/Cmd+K`)**: Keyboard-first inline palette searching actions, all 10 transforms, occupied slots, and recent history items.
- **Customizable Inline Slot Labels**: Click the pencil icon on any occupied keycap to assign a short custom label (up to 20 chars, persisted with non-secret slots).
- **Expanded 10-Mode Transform Registry (`+5`)**: Added `FMT` (JSON validate & pretty-print), `ZOD` (JSON → Zod schema), `YAML` (JSON → YAML), `B64` (auto Base64 encode/decode), and `URL` (auto percent encode/decode) alongside the 5 primary dial modes.
- **Smart `EMAIL` & `CMD` Classification**: Automatically distinguishes email addresses and shell/terminal commands from generic code/text.
- **Emergency "Burn All Secrets"**: One-click / tray / palette command purging all active secrets across slots, queue, history, staged capture, and matching OS clipboard.
- **Developer Docs**: Added [`docs/architecture.md`](docs/architecture.md) and [`docs/transformation-engine.md`](docs/transformation-engine.md).

### Changed
- Tightened `SECURITY.md` and UI copy to honestly describe best-effort secret handling and OS/memory limitations without over-claiming guaranteed RAM erasure.

## [0.1.0] - 2026-12-21

### Added
- **Dynamic Island Morphing UI**: Fluid spring-animated 4-state floating pill (`Compact Pill` with live 3×3 LED dot matrix ↔ `Activity Toast` ↔ `Expanded Switchboard` ↔ `In-Island Settings`).
- **Dual Tactile Hardware Themes**: Matte Obsidian (dark default) and Ceramic Daylight (light toggle) with `prefers-reduced-motion` support.
- **3×3 Spatial Keycap Deck (`1`–`9`)**: Tactile keycaps with lock toggles, content type badges (`SECRET`, `JSON`, `URL`, `CODE`, `TEXT`), live hover/focus Inspector readout, and atomic clipboard staging (`Shift+1..9` or `S` → `1..9`).
- **Zipper Queue (FIFO Tape)**: Multi-field sequential paste queue (up to 50 items) with `Q` / `Shift+Q` controls and headless `Ctrl+Alt+Q` (`Cmd+Option+Q`) pop-paste.
- **5-Mode Transform Dial (`Tab`)**: Deterministic `RAW`, `TS` (JSON → TypeScript), `ENV` (safe escaped `.env`), `1-LINE` (JSON minify / shell continuation join), and `CASE` (`snake_case` ↔ `camelCase`) transforms; resets to `RAW` on every open.
- **Secret Auto-Burn Shield**: RAM-only `Zeroizing<String>` storage for both slots and Zipper Queue items, high-precision regex secret detection, manual Shield/Safe override, redacted Rust-side transform previews, zero-idle wall-clock expiry watcher, and SHA-256-matched OS clipboard cleanup.
- **Cross-Platform Paste Engine & Wayland Mode**: Windows `SendInput`, macOS `ActivationPolicy::Accessory` + `AXIsProcessTrusted` + `CGEvent`, Linux X11 pure-Rust `x11rb` XTest, and Linux Wayland Copy-Only mode with `--toggle` / `--pop` single-instance CLI flags.
- **Browser Preview Sandbox**: Zero-Rust interactive playground when running `npm run dev`.
- **CI/CD & Documentation**: GitHub Actions Ubuntu CI + cross-platform release workflow, MIT license, and EGM design spec (`docs/designs/clipchord-design.md`).
