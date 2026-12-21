## Summary
<!-- Briefly describe what this PR changes and why. -->

## Related Issue / Design Spec
- Closes #
- [ ] Updated `docs/designs/clipchord-design.md` (if architecture, IPC, or security invariants changed)

## Verification Checklist
- [ ] `npm run typecheck && npm run build` passes with 0 errors
- [ ] `cargo test --all-targets` passes in `src-tauri/`
- [ ] `cargo clippy --all-targets -- -D warnings` passes in `src-tauri/`
- [ ] Verified no plaintext secrets cross IPC or touch disk persistence
- [ ] Tested UI changes in both **Matte Obsidian** (dark) and **Ceramic Daylight** (light) themes

## Screenshots / Demo (if UI changed)
<!-- Attach before/after screenshots or a short GIF if applicable. -->
