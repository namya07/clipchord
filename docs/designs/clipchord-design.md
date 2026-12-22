# ClipChord v1.0 — Design Specification

> Status: Approved (Goldfish-Hardened) · Living EGM Architecture Document

## 1. Overview & Goals

**ClipChord** is a cross-platform (Windows, macOS, Linux) developer clipboard engine built with **Tauri v2 (Rust + Vanilla TypeScript/CSS)**. It floats quietly at the top-center of the screen as a **Dynamic Island hardware pill** and fluidly morphs into a **Braun / Teenage Engineering 3×3 Tactile Keycap Switchboard** on a single global chord.

### Core Goals
1. **Dynamic Island Simplicity & Uniqueness**:
   - **Compact Pill (`304 × 42px`, `318px` hover)**: Live miniature 3×3 LED dot matrix mirroring occupied/secret slots, Zipper queue counter, and ticking Secret Shield countdown.
   - **Activity Toast (`392 × 52px`)**: Smooth spring pulse confirming paste, stash, Zipper pop, or secret burn before retracting.
   - **Expanded Switchboard (`604 × 516px`)**: Full 3×3 sculpted keycap deck (`1`–`9`), atomic clipboard staging strip, Cassette Zipper Tape queue, 5-mode Transform Dial rocker, and live Inspector preview strip.
   - **In-Island Settings (`604 × 516px`)**: Cross-faded settings view with hotkey conflict status badges, Secret TTL, Auto-Paste delay, and theme toggle.
2. **At Most 2 Collision-Safe Global Shortcuts**:
   - `Ctrl+Alt+V` (macOS: `Cmd+Option+V`) — Toggle Expanded Switchboard HUD.
   - `Ctrl+Alt+Q` (macOS: `Cmd+Option+Q`) — Headless Zipper Queue pop-paste (`RAW` mode only to avoid hidden transform surprises).
   - Inside the HUD: `1`–`9` pastes, `Shift+1`–`9` (or `S` then `1`–`9`) stashes the atomic clipboard snapshot, `Q` pops the Zipper head, `Shift+Q` enqueues the staged clipboard, `Tab` cycles the Transform Dial, arrow keys + `Enter` navigate, and `Esc` backs out (Settings → Compact → Hide).
3. **Developer-First Features**:
   - **Zipper Queue (FIFO Tape)**: Queue up to 50 items and paste sequentially (`A → B → C`).
   - **5-Mode Hardware Transform Dial**: `RAW`, `TS` (JSON → TypeScript interface/type), `ENV` (JSON/pairs → safe escaped `.env`), `1-LINE` (JSON minify / safe single-line collapse), `CASE` (token-wise `snake_case` ↔ `camelCase`). Always resets to `RAW` when the HUD opens.
   - **Secret Auto-Burn Shield**: Unified `ClipEntry` (`Zeroizing<String>`) protects **both** keycap slots and Zipper Queue items. High-precision regex detection (no noisy Shannon entropy) plus manual "Mark Safe / Shield as Secret" override.
4. **Honest Security & Privacy Model**:
   - Zero cloud sync, zero accounts, zero telemetry.
   - Secrets stay strictly in RAM (`ZeroizeOnDrop`), are excluded from `deck.json`, are never sent in plaintext across IPC (`preview_slot_transform` runs by index in Rust and returns `redacted: true`), cannot be locked against expiry, and trigger hash-matched OS clipboard cleanup after paste or TTL burn.
   - Note on threat model: protects against disk persistence, accidental clipboard retention, and shoulder surfing; does not defend against privileged OS memory forensics or swap/pagefile dumps.

### Non-Goals (v1.0)
- Passive background monitoring of every copy (capture is explicit and atomic to preserve privacy and avoid terminal `SIGINT` hazards).
- Image/binary file storage (UTF-8 text/code up to 512 KB per entry).
- Cloud synchronization or account systems.

## 2. Aesthetics & Visual Tokens

- **Studio Carbon (Dark Default)**:
  - Island Chassis: `#101216` · Keycap Surface: `#1D2027` · Recessed Well: `#0A0B0E`
  - Titanium Legend: `#F4F5F7` · Slate Secondary: `#A7ADB9` · Muted Label: `#69707E`
  - Amber Signal LED: `#F59E0B` · Coral Vermilion Burn Fuse: `#FB7185` · Emerald Queue/Code: `#34D399`
- **Rams Ceramic (Light Toggle)**:
  - Island Chassis: `#F8F9FB` · Keycap Surface: `#FFFFFF` · Recessed Well: `#E9ECF1`
  - Deep Ink Legend: `#111318` · Slate Secondary: `#4A5160` · Muted Label: `#767E8E`
  - High-contrast daylight signals (`#D97706`, `#E11D48`, `#059669`) with zero colored border outlines.
- **Typography**: `Space Grotesk` (UI headings/rocker) + `JetBrains Mono` (key legends, previews, timers).
- **Motion**: Spring curve `cubic-bezier(0.22, 1.18, 0.36, 1)` for Dynamic Island morphs, staggered keycap reveal, physical keycap press depression, sliding Transform Dial thumb, animated burn fuse, and full `prefers-reduced-motion` support.

## 3. Data Contracts & Wire Schema

All Rust ↔ TypeScript IPC DTOs use `#[serde(rename_all = "camelCase")]`.

- `ContentKind`: `"SECRET" | "JSON" | "URL" | "CODE" | "TEXT"` (precedence: `Secret > Json > Url > Code > Text`).
- `TransformMode`: `"RAW" | "TS" | "ENV" | "1-LINE" | "CASE"`.
- `SlotView`: `{ index (0..8), id, preview, kind, locked, isSecret, secretType, manualOverride, createdAtMs, expiresAtMs, ttlSeconds }`. Never contains plaintext.
- `QueueItemView`: `{ id, preview, kind, isSecret, secretType, createdAtMs, expiresAtMs, ttlSeconds }`.
- `StagedClipboardView`: `{ captureId, preview, byteLen, isSecret, secretType, kind, capturedAtMs, emptyReason }`.
- `PasteCapability`: `{ mode: "autoPaste" | "copyOnly", platform: string, reason: string | null }`.
- `ShortcutBindingStatus`: `{ id: "toggle" | "pop", chord: string, registered: bool, error: string | null }`.
- `AppSettings`: `{ toggleChord, popChord, secretTtlSeconds (30..=3600, default 300), pasteDelayMs (20..=500, default 90), autoPaste (bool, default true), theme ("dark" | "light") }`.
- `DeckSnapshot`: `{ slots: (SlotView | null)[9], queue: QueueItemView[], staged: StagedClipboardView | null, settings: AppSettings, pasteCapability: PasteCapability, shortcuts: ShortcutBindingStatus[], secretCount: number, nextExpiryMs: number | null }`.
- `TransformResult`: `{ mode: TransformMode, output: string, applied: bool, redacted: bool, fallbackReason: string | null, warning: string | null }`.
- `PasteOutcome`: `{ delivery: "autoPasted" | "copiedOnly", fallbackReason: string | null, transformUsed: TransformMode, transformFallback: string | null, snapshot: DeckSnapshot }`.
- `ToastEventPayload`: `{ kind: "paste" | "stash" | "zipper" | "burn" | "warn", title: string, detail: string | null }`.

### IPC Commands (`src-tauri/src/lib.rs`)
- `get_deck_snapshot() -> DeckSnapshot`
- `refresh_staged_clipboard() -> Result<DeckSnapshot, String>`
- `commit_staged_to_slot(capture_id: u64, slot_index: usize) -> Result<DeckSnapshot, String>`
- `commit_staged_to_queue(capture_id: u64) -> Result<DeckSnapshot, String>`
- `store_slot(slot_index: usize, content: String) -> Result<DeckSnapshot, String>`
- `paste_slot(slot_index: usize, transform: TransformMode) -> Result<PasteOutcome, String>`
- `pop_zipper(transform: TransformMode) -> Result<PasteOutcome, String>`
- `preview_slot_transform(slot_index: usize, transform: TransformMode) -> Result<TransformResult, String>`
- `toggle_lock_slot(slot_index: usize) -> Result<DeckSnapshot, String>`
- `toggle_secret_override(slot_index: usize) -> Result<DeckSnapshot, String>`
- `clear_slot(slot_index: usize) -> Result<DeckSnapshot, String>`
- `clear_zipper() -> Result<DeckSnapshot, String>`
- `update_settings(settings: AppSettings) -> Result<DeckSnapshot, String>`
- `collapse_island() -> Result<(), String>`
- `hide_hud() -> Result<(), String>`

### Backend → Frontend Events
- `clipchord://hud-mode` (`"compact" | "expanded" | "settings"`)
- `clipchord://deck-updated` (`DeckSnapshot`)
- `clipchord://toast` (`ToastEventPayload`)

## 4. Deterministic Transform Rules (`core/transforms.rs`)

1. **`RAW`**: Returns input verbatim (`applied: true`).
2. **`TS` (JSON → TypeScript)**:
   - Object root → `export interface Root { ... }`.
   - Array root → `export type Root = RootItem[];` + merged `export interface RootItem { ... }` across all object elements (missing keys marked `?`, empty arrays typed `unknown[]`, non-identifier keys quoted, recursive nested interfaces up to depth 8 with unique names).
   - Non-JSON or primitive root → `applied: false` with `fallbackReason` (no silent raw paste surprise inside HUD preview).
3. **`ENV` (JSON / pairs → `.env`)**:
   - JSON object → recursively flatten nested objects with `_` and uppercase/sanitize keys (`A_B`), safely quoting values containing spaces, `#`, `$`, `"`, `\`, or newlines (`\n` escaped inside double quotes to prevent `.env` key injection).
   - Line pairs (`KEY=value` or `key: value`, excluding URL schemes like `https://...`) → normalized `KEY=value`.
   - Unparseable input → `applied: false` with `fallbackReason`.
4. **`1-LINE`**:
   - Valid JSON → `serde_json::to_string` minification.
   - Non-JSON → strips trailing shell `\` line continuations, joins lines, collapses runs of whitespace into single spaces; appends warning if `//` line comments are detected.
5. **`CASE` (`snake_case` ↔ `camelCase`)**:
   - Converts identifier tokens only (preserving punctuation, operators, quotes, strings, URLs, and whitespace).
   - Direction per identifier token: if it contains `_` → `camelCase` (`api_v2_url` → `apiV2Url`); else if camel/Pascal → `snake_case` with acronym boundaries (`getUserID` → `get_user_id`, `parseHTMLString` → `parse_html_string`).

## 5. Cross-Platform Paste & Wayland Matrix (`platform/paste.rs`)

| Platform | Paste Strategy | Global Shortcuts | Notes |
| --- | --- | --- | --- |
| **Windows** | `SendInput` (`VK_CONTROL` + `VK_V` scan code) | `tauri-plugin-global-shortcut` | Reports Copy-Only gracefully if UIPI/disabled |
| **macOS** | `CGEvent` (`kVK_ANSI_V` + Command) if `AXIsProcessTrusted()` | `tauri-plugin-global-shortcut` | Runs as `ActivationPolicy::Accessory` so hiding yields focus cleanly |
| **Linux (X11)** | Pure-Rust `x11rb` XTest (`Control_L` + `v`) | `tauri-plugin-global-shortcut` | Zero `libxdo-dev` linkage dependency |
| **Linux (Wayland)** | Honest `CopyOnly` | Portal/unavailable fallback | Bind compositor shortcut to `clipchord --toggle` / `clipchord --pop` via `single-instance` |

### Paste & Focus Sequence
1. Apply transform (inherit `isSecret` flag if source entry was secret).
2. Write output to OS clipboard (track SHA-256 if secret).
3. Hide/collapse HUD window so OS returns focus to prior app.
4. Wait `pasteDelayMs` (clamped `20..=500`, default `90ms`) for focus restoration and modifier release.
5. Inject OS paste keystroke (when `autoPaste` is enabled and capability allows).
6. For secrets: schedule wall-clock OS clipboard wipe only if the clipboard SHA-256 still matches the written secret.

## 6. Architecture & File Layout

```text
clipchord/
├── docs/designs/clipchord-design.md
├── scripts/generate_icons.py
├── .github/workflows/ci-release.yml
├── src/
│   ├── types.ts          # 1:1 camelCase wire DTOs
│   ├── bridge.ts         # Tauri IPC + browser preview engine
│   ├── playground.ts     # Browser-only interactive editor sandbox
│   ├── styles.css        # Dynamic Island morph & hardware themes
│   └── main.ts           # Controller, keyboard guards, burn ticker
└── src-tauri/
    ├── Cargo.toml
    ├── build.rs
    ├── tauri.conf.json
    ├── capabilities/default.json
    ├── icons/
    └── src/
        ├── main.rs
        ├── lib.rs
        ├── core/
        │   ├── mod.rs
        │   ├── models.rs
        │   ├── secrets.rs
        │   ├── transforms.rs
        │   ├── store.rs
        │   └── persistence.rs
        └── platform/
            ├── mod.rs
            └── paste.rs
```

## 7. Security & Reliability Controls
- **Least-Privilege WebView**: `capabilities/default.json` grants no direct JS `clipboard-manager` or `global-shortcut` permissions; all privileged actions run inside Rust commands.
- **Atomic `0o600` Persistence**: `deck.json` (`schemaVersion: 1`) and `settings.json` written via temp-file rename inside `0o700` app config directory; corrupt JSON backed up to `.corrupt.bak`.
- **Single Instance**: `tauri-plugin-single-instance` prevents duplicate tray icons and routes `--toggle` / `--pop` CLI invocations to the running daemon.
- **Zero-Idle Secret Timer**: Uses `tokio::time::timeout(deadline - now, notify.notified())` against wall-clock UTC epoch so secrets expire accurately across sleep/hibernation without 1-second polling or extra Tokio `macros` features.
- **Tray Blur Debounce**: `180ms` debounce prevents blur-then-tray-click bounce loops.
- **Keyboard Focus Guard**: Deck hotkeys (`1–9`, `Q`, `Tab`, `S`, arrows) stand down whenever Settings, History, Command Palette, or inline slot label editing is active, or focus is inside an `<input>`, `<textarea>`, or `<select>`.

## 8. v0.2.0 Evolution (Adopted Post-Review Improvements)

Selective, high-leverage improvements adopted without bloating ClipChord into an API client or cloud tool:
- **Searchable History View (`MAX_HISTORY_LEN = 40`)**: Deduplicated ring buffer recorded on explicit stage/store/enqueue events; non-secret history persisted in `deck.json` (`schemaVersion: 2`, backwards-compatible with v1 via `#[serde(default)]`); secret history stays RAM-only with TTL auto-burn.
- **Universal Command Palette (`Ctrl/Cmd+K`)**: Inline keyboard-first search across quick actions (`Burn All Secrets`, `Open History`, `Toggle Theme`, `Clear Zipper`, `Clear History`, `Refresh Clipboard`, `Open Settings`), all 10 transforms, occupied slots, and recent history.
- **Customizable Inline Slot Labels (`MAX_LABEL_CHARS = 20`)**: Optional label stored on non-secret `PersistedEntry` and rendered directly on the keycap header.
- **10-Mode Transform Registry (`transforms::transform_registry`)**: Added `FMT`, `ZOD`, `YAML`, `B64`, and `URL` behind a `+5` strip and the Command Palette (see [`docs/transformation-engine.md`](../transformation-engine.md)).
- **Smart `EMAIL` & `CMD` Detection**: Added precedence `Secret > Json > Url > Email > Cmd > Code > Text`.
- **Emergency `burn_all_secrets`**: Exposed via IPC, System Tray, Command Palette, History, and Settings; purges secrets across slots, queue, history, staged capture, and SHA-256-matched OS clipboard.
- **Honest Security Positioning**: `SECURITY.md` explicitly states that best-effort RAM zeroization cannot guarantee erasure from OS swap, clipboard managers, or intermediate allocations.
