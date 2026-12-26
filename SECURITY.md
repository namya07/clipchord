# Security Policy

## Security & Honest Threat Model

ClipChord is a **local-first, strictly offline, zero-telemetry** desktop utility:
- **Zero external network calls**: No cloud sync, no accounts, no analytics, no built-in HTTP client, and **no external font/CDN requests** — `Space Grotesk` and `JetBrains Mono` are bundled locally inside `dist/assets/` via `@fontsource/*`, and `src-tauri/tauri.conf.json` enforces a strict offline CSP (`font-src 'self' data:`).
- **Multi-layer secret detection**: Combines 13 high-precision credential regex rules (Stripe, OpenAI, Anthropic, GitHub, AWS, Slack, npm, JWT, PEM, Auth headers, credentialed DB URLs, sensitive env keys) with **structured JSON scanning** (bounded depth/budget), **YAML key scanning**, and **CLI credential detection** (`--token=`, `--password`, `curl -u user:pass`), filtering obvious placeholders (`changeme`, `your_api_key`, `<...>`).
- **Zero-Leak Secret Masking (Screen-Share Mode)**: Toggle **Zero-Leak Secret Masking** in Settings or the Command Palette (`Ctrl/Cmd+K`) to redact *all* secret previews across slots, Zipper Queue, History, and Staged Clipboard to `••••••••••••••••` (zero prefix or suffix leaked).
- **Secret handling (best-effort RAM-only)**: Secret entries (detected or manually shielded) are wrapped in `zeroize::Zeroizing<String>`, excluded from `deck.json` and JSON exports/imports, masked across IPC previews, un-lockable past expiry, and cleared from the OS clipboard via SHA-256 match after paste or TTL expiration.
- **Emergency Clear ("Burn All Secrets")**: Available from the System Tray, Settings panel, History view, and Command Palette (`Ctrl/Cmd+K`) to immediately clear all active secrets from slots, queue, history, staged capture, and matching OS clipboard contents.
- **Least-privilege WebView**: `src-tauri/capabilities/default.json` does not grant JavaScript direct clipboard or global-shortcut permissions.
- **Toggleable background clipboard watcher with self-write guard**: The optional Rust poller (`watchClipboard`, on by default, toggleable in Settings) skips payloads larger than `MAX_PAYLOAD_BYTES`, ignores SHA-256 hashes written by ClipChord itself, immediately classifies secrets into RAM-only `Zeroizing<String>` history with TTL burn timers, and never writes secret values to disk.
- **Observable, atomic local storage**: Non-secret persistence files (`deck.json`, `settings.json`) are written to unique PID+sequence temp files, synced (`fsync` on file and parent directory on Unix), given `0o600` permissions inside a `0o700` directory, and atomically renamed. Write failures and corrupt-file recoveries are surfaced visibly inside the UI with a **Retry** banner instead of failing silently.

## Secret Data Lifecycle & Copy Map

| Location | Format & Lifetime | Mitigation |
| --- | --- | --- |
| `DeckStore` (slots / queue / history / staged) | `zeroize::Zeroizing<String>` in RAM until TTL expiry, clear, or Burn All | Zeroized on drop; never locked against expiry; excluded from `deck.json` & exports |
| Transform execution buffer | Short-lived Rust `String` during `preview_slot_transform`, `copy_slot_transformed`, or paste | Secret previews return redacted placeholders only; plaintext never crosses IPC |
| WebView DOM / IPC previews | Masked hint (`sk_••••9f2a`) or `••••••••••••••••` (Zero-Leak mode) | No raw secret value enters JavaScript memory |
| OS clipboard | Plaintext only when user explicitly copies/pastes a secret (or copied externally) | SHA-256 matched wipe after 1.5s (auto-paste) or 25s (copy-only), or on Burn All; watcher skips self-written hashes |
| Disk (`deck.json`, exports) | Never written | Filtered before serialization and defensively re-checked on load/import |

### Explicit Limitations (Please Read)
- **No guaranteed memory erasure**: Rust `String` clones, serialization buffers, WebView GC, OS clipboard managers, and swap/hibernation pagefiles may retain temporary copies that user-space apps cannot reliably erase. Do not rely on any clipboard utility as a vault for production master keys.
- **Pattern & key-based detection isn't infallible**: High-precision rules avoid noisy false positives (like UUIDs/SHAs) but cannot recognize every custom token format. Use the manual **Shield** toggle on any sensitive slot when needed.
- **Prior OS clipboard exposure**: Another app or OS clipboard history service running on your machine may read a copied secret *before* ClipChord clears the OS clipboard. Clearing only prevents *future* accidental pastes.

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.4.x` | Yes |
| `0.3.x` | Security fixes only (upgrade to `0.4.x`) |
| `0.2.x` | End of life (upgrade to `0.4.x`) |
| `0.1.x` | End of life (upgrade to `0.4.x`) |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (such as secret leakage across IPC, disk persistence bypasses, or privilege escalation).

Instead, report vulnerabilities privately via **GitHub Security Advisories** ("Report a vulnerability" under the **Security** tab of this repository). Include:
1. A clear description of the vulnerability and impact.
2. Steps to reproduce or a minimal proof of concept.
3. Your OS, display server (e.g., X11 / Wayland / macOS / Windows), and ClipChord version.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
