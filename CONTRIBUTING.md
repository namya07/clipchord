# Contributing to ClipChord

Thanks for considering contributing to **ClipChord**! Every bug report, feature proposal, and pull request helps make the developer clipboard faster, safer, and cleaner.

## Development Workflow (EGM Design-First)

ClipChord follows the **Elephant-Goldfish Model (EGM)** for non-trivial changes:
1. Review [`docs/designs/clipchord-design.md`](docs/designs/clipchord-design.md) before changing IPC contracts, security invariants, or platform paste behavior.
2. Update the design doc alongside architectural changes so documentation never drifts from the implementation.

## Local Setup

### Prerequisites
- **Node.js 22+** and **npm**
- **Rust (stable)** with `clippy` and `rustfmt`
- **Linux (Ubuntu/Debian) Tauri v2 headers:**
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev \
    librsvg2-dev libssl-dev patchelf
  ```

### Running & Testing
```bash
# Install frontend dependencies
npm ci

# Fast browser UI playground (no Rust build needed)
npm run dev

# Full native Tauri v2 desktop app
npm run tauri dev
```

Before opening a pull request, run the full check suite locally (same checks as CI):
```bash
npm run typecheck
npm run build
cd src-tauri
cargo test --all-targets
cargo clippy --all-targets -- -D warnings
```

## Coding & Commit Guidelines
- Keep the Rust core (`src-tauri/src/core/`) **100% pure and headless-testable** — never import GUI or Tauri window types into `core/`.
- Preserve least-privilege security: never grant WebView JS direct `clipboard-manager` or `global-shortcut` permissions in `src-tauri/capabilities/default.json`, and never return plaintext secrets over IPC.
- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`).
- Keep PRs focused and include unit tests for any new transform rule, secret pattern, or store invariant.

## Regenerating App Icons
If you update the icon artwork script, regenerate all PNG/ICO/ICNS targets with:
```bash
python3 scripts/generate_icons.py
```
