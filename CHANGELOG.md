# Changelog

All notable changes to **ClipChord** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.4.0] - 2026-12-26

### Added
- **Dynamic Compact Window Resizing**: The frameless Tauri overlay now resizes cleanly between `344×64` (collapsed pill), `420×76` (activity toast), and `640×556` (expanded Switchboard/Palette/History/Settings) with HiDPI-aware top-center placement so collapsed clicks pass straight through to apps underneath.
- **Background Clipboard Watcher (`watchClipboard`)**: Lightweight 650ms poller with SHA-256 self-write guarding that automatically stages OS `Ctrl/Cmd+C` copies into History, arms RAM-only TTL expiry immediately for detected secrets, and persists non-secret history. Toggleable in Settings via **Background Clipboard Capture** (enabled by default; legacy settings JSON defaults to `true`).
- **1-Click Inspector Copy**: New **Copy** button on the Live Transform Inspector bar (`copy_slot_transformed`) that copies the focused slot in the currently selected transform mode without collapsing the island.
- **GitHub Pages Live Interactive Demo**: Auto-morphing browser demo (`450ms` after load, suppressible with `?compact=1`) deployed via `.github/workflows/pages.yml` with relative Vite base paths (`base: "./"`), 1-click scenario presets (`JSON → TypeScript`, `JSON → Zod`, `Palette (⌘K)`, `Zero-Leak Mask`, `+3 OAuth Queue`, `Pop Zipper`), empty-deck guidance, and a `★ Star on GitHub` link.
- **Showcase Media & CI Split**: Added scrollbar-free cropped screenshots, animated `docs/assets/clipchord-demo.gif`, `docs/assets/social-preview.png` (`1280×640`), a competitor comparison table, and 10-second developer workflows in `README.md`. Moved `macos-latest` CI checks to `.github/workflows/macos-check.yml` (manual + weekly) so push CI stays green on Ubuntu + Windows, and switched tagged releases to `releaseDraft: false`.

### Fixed
- Eliminated the invisible `640×556` click-blocking region around the collapsed Dynamic Island pill on desktop.
- Eliminated stale clipboard history when users copy with `Ctrl/Cmd+C` outside the HUD.
- Fixed red push-blocking CI badge caused by GitHub's `macos-latest` arm64 runner queue timeouts.

## [0.3.0] - 2026-12-26

### Added
- **Zero-Leak Secret Masking (Screen-Share Mode)**: Optional toggle in Settings and Command Palette (`Ctrl/Cmd+K`) to render every secret preview across slots, Zipper Queue, History, and Staged Clipboard as `••••••••••••••••`.
- **Structured Secret Detection**: Extended `secrets.rs` (and browser preview parity) with bounded JSON key scanning, YAML key scanning, and CLI credential detection (`--token=`, `--password`, `curl -u user:pass`) with placeholder filtering.
- **Observable Atomic Persistence & Migrations**: Unique PID+sequence temp files with Unix directory `fsync`, explicit `schemaVersion: 1 → 2` migration, non-clobbering timestamped `.corrupt.*.bak` backups, UI warning banner with **Retry**, and atomic settings persistence with shortcut rollback on save failure.
- **Non-Secret Deck Export/Import**: Download and restore non-secret slots and history JSON directly from Settings or Command Palette (secrets and locked slots are defensively skipped).
- **Live Paste Permission Re-Check**: Inline **Re-check** action in Settings (`refresh_paste_capability`) for macOS Accessibility grants without restarting.
- **Frontend Test & Lint Tooling**: Added Vitest (`happy-dom`) unit/contract test suites (18 tests) and Biome v2 linting/formatting via `npm run check`.
- **Cross-Platform CI Matrix**: Upgraded GitHub Actions to `actions/checkout@v6` and `actions/setup-node@v6`, added `cargo fmt --check` and `npm run check`, and added native `macos-latest` and `windows-latest` test & Clippy jobs on every push.

### Changed
- **Strictly Offline Fonts & CSP**: Removed external Google Fonts links from `index.html`, bundled `@fontsource/space-grotesk` and `@fontsource/jetbrains-mono` locally inside `dist/assets/`, and locked `tauri.conf.json` CSP to `font-src 'self' data:`.
- **Modular Vanilla TS Architecture**: Decomposed the monolithic `main.ts` into `src/views/`, `src/bridge/`, `src/state.ts`, `src/keyboard.ts`, `src/toast.ts`, and `src/icons.ts` with single root event delegation and targeted list updates that preserve search input focus and caret position.
- **Hardware UI & Accessibility Upgrade**: Added offline micro-grain chassis texture, concave keycap bevel lighting, recessed header icon rail, color-independent resting lock/shield glyphs, high-contrast neutral `:focus-visible` rings, ARIA roles, themed Settings scrollbars, an in-app **Reduced Motion** switch, and refreshed `playground.ts` with live line/char counts.
- **Documentation Sync**: Updated `README.md` (fixed "four" → "five" superpowers, expanded Platform Support Matrix, refreshed screenshots), `SECURITY.md` (Secret Data Lifecycle & Copy Map), and `docs/architecture.md`.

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
