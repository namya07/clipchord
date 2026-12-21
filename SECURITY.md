# Security Policy

## Security & Threat Model

ClipChord is designed as a **local-first, zero-telemetry** desktop utility:
- **Zero network calls**: No cloud sync, no accounts, no analytics.
- **RAM-only secrets**: Entries detected as secrets (or manually shielded) are held inside `zeroize::Zeroizing<String>`, excluded from `deck.json`, masked across IPC, cannot be locked past expiry, and trigger SHA-256-matched OS clipboard clearing after paste or TTL expiration.
- **Least-privilege WebView**: `src-tauri/capabilities/default.json` does not grant JavaScript direct clipboard or global-shortcut permissions.
- **Private local storage**: Non-secret persistence files (`deck.json`, `settings.json`) are written atomically with `0o600` permissions inside a `0o700` directory on Unix.

**Out of scope:** ClipChord does not claim protection against compromised root/admin processes, kernel memory forensics, or unencrypted OS swap/hibernation files.

## Supported Versions

| Version | Supported |
| --- | --- |
| `0.1.x` | Yes |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities (such as secret leakage across IPC, disk persistence bypasses, or privilege escalation).

Instead, report vulnerabilities privately via **GitHub Security Advisories** ("Report a vulnerability" under the **Security** tab of this repository). Include:
1. A clear description of the vulnerability and impact.
2. Steps to reproduce or a minimal proof of concept.
3. Your OS, display server (e.g., X11 / Wayland / macOS / Windows), and ClipChord version.

We aim to acknowledge reports within 72 hours and coordinate a fix before public disclosure.
