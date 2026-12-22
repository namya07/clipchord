# ClipChord Architecture

ClipChord separates pure, headless-testable domain logic from the Tauri v2 desktop shell and the zero-framework Dynamic Island frontend.

```mermaid
flowchart LR
  UI["Dynamic Island UI\n(Vanilla TS + CSS)"] <-->|"camelCase IPC\n(least-privilege ACL)"| Shell["Tauri v2 Shell\n(src-tauri/src/lib.rs)"]
  Shell --> Store["DeckStore\n(slots, queue, history, staged)"]
  Store --> Secrets["secrets.rs\n(regex, masking, SHA-256)"]
  Store --> Transforms["transforms.rs\n(10-mode registry)"]
  Store --> Persist["persistence.rs\n(atomic 0o600 JSON)"]
  Shell --> Platform["platform/paste.rs\n(Win / macOS / X11 / Wayland)"]
  Shell --> Tray["System Tray & Global Shortcuts\n(single-instance CLI)"]
```

## Layer Responsibilities

### 1. Pure Rust Core (`src-tauri/src/core/`)
Zero GUI or Tauri dependencies — every rule is unit-tested via `cargo test --all-targets`.
- `models.rs` — `ClipEntry` (`Zeroizing<String>`), `ContentKind` (`SECRET`, `JSON`, `URL`, `EMAIL`, `CMD`, `CODE`, `TEXT`), `TransformMode` (10 modes), `TransformMeta`, and `camelCase` IPC DTOs.
- `secrets.rs` — High-precision credential pattern matching, single-line masking, smart content classification, and SHA-256 clipboard fingerprinting.
- `transforms.rs` — Modular transform registry (`transform_registry()`) and deterministic implementations for all 10 modes.
- `store.rs` — Unified `DeckStore` managing the 9 spatial slots, Zipper FIFO queue (cap 50), searchable history ring buffer (cap 40), atomic clipboard staging snapshot, inline slot labels, TTL expiry, and emergency `burn_all_secrets`.
- `persistence.rs` — Atomic temp-file + rename JSON storage (`deck.json` schema v2, `settings.json`) inside a `0o700` directory with `0o600` file permissions and `.corrupt.bak` recovery. Secrets are strictly excluded before writing.

### 2. Platform Paste Engine (`src-tauri/src/platform/paste.rs`)
- **Windows:** `SendInput` (`Ctrl+V`) with graceful Copy-Only fallback when blocked by UIPI.
- **macOS:** `ActivationPolicy::Accessory` + `AXIsProcessTrusted()` + `CGEvent` (`Cmd+V`).
- **Linux (X11):** Pure-Rust `x11rb` XTest injection (zero `libxdo-dev` linkage).
- **Linux (Wayland):** Honest Copy-Only mode with `--toggle` / `--pop` single-instance CLI triggers for compositor bindings.

### 3. Tauri v2 Shell (`src-tauri/src/lib.rs`)
- Registers at most 2 global shortcuts with atomic rollback on rebind failure.
- Runs a zero-idle wall-clock expiry watcher using `tokio::time::timeout`.
- Exposes System Tray actions including **Burn All Secrets**.
- Keeps WebView ACL (`src-tauri/capabilities/default.json`) strictly least-privilege — JS never receives direct clipboard or global-shortcut permissions.

### 4. Dynamic Island Frontend (`src/`)
- Zero runtime frameworks (`Space Grotesk` + `JetBrains Mono` + Vanilla CSS spring morphs).
- Views inside the single morphing shell: **Compact Pill**, **Activity Toast**, **Expanded Switchboard**, **Searchable History**, **Command Palette (`Ctrl/Cmd+K`)**, and **Settings**.
- Dual palettes: **Studio Carbon** (dark) and **Rams Ceramic** (light).
- Preview bridge (`src/bridge.ts`) matches Rust `camelCase` DTOs so `npm run dev` runs an interactive sandbox in any browser.
