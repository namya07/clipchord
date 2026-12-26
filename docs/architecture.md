# ClipChord Architecture

ClipChord separates pure, headless-testable domain logic from the Tauri v2 desktop shell and the modular, zero-framework Dynamic Island frontend.

```mermaid
flowchart LR
  UI["Dynamic Island UI\n(Modular TS + Vanilla CSS\nBundled Offline Fonts)"] <-->|"camelCase IPC\n(least-privilege ACL)"| Shell["Tauri v2 Shell\n(src-tauri/src/lib.rs)"]
  Shell --> Store["DeckStore\n(slots, queue, history, staged)"]
  Store --> Secrets["secrets.rs\n(regex + JSON/YAML/CLI, masking, SHA-256)"]
  Store --> Transforms["transforms.rs\n(10-mode registry)"]
  Store --> Persist["persistence.rs\n(atomic 0o600 JSON, v1→v2 migration)"]
  Shell --> Platform["platform/paste.rs\n(Win / macOS / X11 / Wayland)"]
  Shell --> Tray["System Tray & Global Shortcuts\n(single-instance CLI)"]
```

## Layer Responsibilities

### 1. Pure Rust Core (`src-tauri/src/core/`)
Zero GUI or Tauri dependencies — every rule is unit-tested via `cargo test --all-targets` (**49 unit & concurrency tests**).
- `models.rs` — `ClipEntry` (`Zeroizing<String>`), `ContentKind` (`SECRET`, `JSON`, `URL`, `EMAIL`, `CMD`, `CODE`, `TEXT`), `TransformMode` (10 modes), `TransformMeta`, `AppSettings` (`strictSecretMask`, `reducedMotion`, `watchClipboard`), and `camelCase` IPC DTOs (`lastPersistenceError`).
- `secrets.rs` — 13 regex rules plus bounded structured JSON, YAML, and CLI credential detection (with placeholder filtering), single-line & zero-leak masking (`••••••••••••••••`), smart classification, and SHA-256 clipboard fingerprinting.
- `transforms.rs` — Modular transform registry (`transform_registry()`) and deterministic implementations for all 10 modes.
- `store.rs` — Unified `DeckStore` managing the 9 spatial slots, Zipper FIFO queue (cap 50), searchable history ring buffer (cap 40), atomic clipboard staging snapshot, inline slot labels, non-secret JSON export/import, TTL expiry, surfaced persistence error state, and emergency `burn_all_secrets`.
- `persistence.rs` — Unique PID+sequence temp file writes with file + Unix parent-directory `fsync`, `0o700` dir / `0o600` file permissions, explicit `migrate_deck` (`schemaVersion: 1 → 2`), non-clobbering timestamped `.corrupt.*.bak` recovery, and `LoadOutcome` reporting. Secrets are strictly excluded before writing.

### 2. Platform Paste Engine (`src-tauri/src/platform/paste.rs`)
- **Windows:** `SendInput` (`Ctrl+V`) with graceful Copy-Only fallback when blocked by UIPI.
- **macOS:** `ActivationPolicy::Accessory` + `AXIsProcessTrusted()` + `CGEvent` (`Cmd+V`). Users can trigger a live permission re-check from Settings without restarting.
- **Linux (X11):** Pure-Rust `x11rb` XTest injection (zero `libxdo-dev` linkage).
- **Linux (Wayland):** Honest Copy-Only mode with `--toggle` / `--pop` single-instance CLI triggers for compositor bindings.

### 3. Tauri v2 Shell (`src-tauri/src/lib.rs`)
- **Dynamic HiDPI window bounds** (`sync_window_bounds`): resizes the frameless overlay between `344×64` (compact pill), `420×76` (activity toast), and `640×556` (expanded panels), keeping top-center alignment via `scale_factor()` so collapsed desktop space stays clickable.
- **Self-write-aware background clipboard watcher** (`spawn_clipboard_watcher`, 650ms poll): skips empty payloads, `> MAX_PAYLOAD_BYTES`, and SHA-256 hashes written by ClipChord itself; respects `watchClipboard`, stages copies into History, and arms RAM-only TTL expiry immediately for detected secrets.
- Registers at most 2 global shortcuts with atomic rollback on rebind failure or settings save failure.
- Surfaces every persistence failure and startup recovery backup inside `DeckSnapshot.lastPersistenceError` plus warning toast (never silently discarded), exposing `retry_persist_deck`.
- Exposes `set_window_mode`, `copy_slot_transformed`, `refresh_paste_capability`, `export_deck_json`, and `import_deck_json` alongside existing deck/history/burn commands.
- Runs a zero-idle wall-clock expiry watcher using `tokio::time::timeout`.
- Keeps WebView ACL (`src-tauri/capabilities/default.json`) strictly least-privilege and enforces a zero-network CSP (`font-src 'self' data:`).

### 4. Modular Dynamic Island Frontend (`src/`)
Zero runtime UI frameworks — strictly offline bundled `@fontsource/space-grotesk` + `@fontsource/jetbrains-mono` + Vanilla CSS spring morphs with bead-blasted micro-grain texture and neutral keyboard focus rings.
- `main.ts` — Lean orchestrator attaching **one set of root delegated event listeners** at bootstrap (no per-render listener rebinding), calling `bridge.setWindowMode` on state morphs, and running **targeted DOM updates** for `#history-list` / `#palette-list` so search inputs preserve focus & caret position.
- `views/` — Focused view modules: `compact.ts`, `switchboard.ts` (including 1-click Inspector **Copy** and empty-deck guidance), `history.ts`, `palette.ts`, `settings.ts` (including **Background Clipboard Capture**).
- `bridge.ts` & `bridge/` — Clean facade isolating native IPC (`bridge/tauri.ts`) from the browser preview simulator (`bridge/browser.ts`) and pure transform/secret parity engine (`bridge/transforms.ts`).
- `playground.ts` — Browser-only interactive sandbox (deployed to GitHub Pages with relative `./` Vite base paths) featuring `450ms` auto-morph open (`?compact=1` to stay collapsed), 1-click scenario presets, and an explicit `★ Star on GitHub` link.
- `state.ts`, `keyboard.ts`, `toast.ts`, `icons.ts` — Pure, Vitest-covered helpers, focus-guarded keyboard engine, toast controller, and accessible SVG icon map.
- `__tests__/` — Vitest (`happy-dom`) suites covering state, bridge lifecycle, keyboard focus guards, and offline/CSP contracts (**19 frontend tests**).
