# Changelog

All notable changes to **ClipChord** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
