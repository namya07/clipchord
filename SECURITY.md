# Security Policy

## Security & Honest Threat Model

ClipChord is a **local-first, zero-telemetry** desktop utility:
- **Zero network calls**: No cloud sync, no accounts, no analytics, no built-in HTTP client.
- **Secret handling (best-effort RAM-only)**: Entries detected as secrets (or manually shielded) are wrapped in `zeroize::Zeroizing<String>`, excluded from `deck.json`, masked across IPC previews, un-lockable past expiry, and cleared from the OS clipboard via SHA-256 match after paste or TTL expiration.
- **Emergency Clear ("Burn All Secrets")**: Available from the System Tray, Settings panel, History view, and Command Palette (`Ctrl/Cmd+K`) to immediately clear all active secrets from slots, queue, history, staged capture, and matching OS clipboard contents.
- **Least-privilege WebView**: `src-tauri/capabilities/default.json` does not grant JavaScript direct clipboard or global-shortcut permissions.
- **Private local storage**: Non-secret persistence files (`deck.json`, `settings.json`) are written atomically with `0o600` permissions inside a `0o700` directory on Unix.

### Explicit Limitations (Please Read)
- **No guaranteed memory erasure**: Rust `String` clones, serialization buffers, WebView GC, OS clipboard managers, and swap/hibernation pagefiles may retain temporary copies that user-space apps cannot reliably erase. Do not rely on any clipboard utility as a vault for production master keys.
- **Pattern-based detection isn't infallible**: High-precision regex detection avoids noisy false positives (like UUIDs/SHAs) but cannot recognize every custom token format. Use the manual **Shield** toggle on any sensitive slot when needed.
- **Prior OS clipboard exposure**: Another app running on your machine may read a copied secret *before* ClipChord clears the OS clipboard. Clearing only prevents *future* accidental pastes.

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.2.x` | Yes |
| `0.1.x` | Security fixes only (upgrade to `0.2.x`) |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (such as secret leakage across IPC, disk persistence bypasses, or privilege escalation).

Instead, report vulnerabilities privately via **GitHub Security Advisories** ("Report a vulnerability" under the **Security** tab of this repository). Include:
1. A clear description of the vulnerability and impact.
2. Steps to reproduce or a minimal proof of concept.
3. Your OS, display server (e.g., X11 / Wayland / macOS / Windows), and ClipChord version.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
