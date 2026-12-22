# Transformation Engine

ClipChord ships **10 deterministic, zero-dependency transforms** organized inside `src-tauri/src/core/transforms.rs` via `transform_registry()`.

> Design principle: **10 sharp, well-tested transforms** beat 50 fragile ones. Every transform returns a structured `TransformResult` (`applied`, `output`, `redacted`, `fallbackReason`, `warning`) and never silently mangles content.

## Primary Dial Modes (5)

| Mode | Purpose | Failure / Safety Behavior |
| --- | --- | --- |
| `RAW` | Verbatim original content | Always succeeds |
| `TS` | JSON object/array → TypeScript interfaces (`Root`, merged array shapes, optional `?` keys, quoted non-identifier keys, max depth 8) | Fails cleanly on invalid JSON or primitive roots |
| `ENV` | JSON object (recursively flattened) or `key=value` / `key: value` lines → escaped `.env` pairs | Quotes whitespace, `#`, `$`, `"`, `\`, `\n` to prevent key injection; skips bare URLs |
| `1-LINE` | Minifies JSON or joins multiline shell `\` continuations into one line | Emits warning if `//` line comments are detected |
| `CASE` | Token-wise `snake_case` ↔ `camelCase` conversion (handles acronyms like `getUserID` and digits like `apiV2Url`) | Preserves quoted strings and URLs intact |

## Extended Modes (`+5` Strip & Command Palette)

| Mode | Purpose | Failure / Safety Behavior |
| --- | --- | --- |
| `FMT` | Validate and pretty-print JSON (`2`-space indent) | Returns parser error message on invalid JSON |
| `ZOD` | Generate a Zod schema (`RootSchema`) from JSON objects or arrays | Merges heterogeneous array elements and marks missing keys `.optional()` |
| `YAML` | Convert JSON into clean, properly indented YAML | Quotes reserved literals (`true`, `false`, `null`, `yes`, `no`, numeric strings) and special characters |
| `B64` | Pure-Rust UTF-8 Base64 encode/decode | Auto-decodes valid strict Base64 yielding printable UTF-8; otherwise encodes |
| `URL` | Percent-encode or decode URL components | Auto-decodes valid `%XX` escapes; otherwise RFC 3986 percent-encodes |

## Secret Redaction Rule

For secret slots, `preview_slot_transform` executes strictly inside Rust by `slot_index` and returns `redacted: true` — plaintext secrets are never sent across IPC for preview rendering.

## Adding a New Transform

1. Add the enum variant and `as_label()` mapping to `TransformMode` in `src-tauri/src/core/models.rs`.
2. Add metadata to `transform_registry()` and dispatch inside `apply_transform()` in `src-tauri/src/core/transforms.rs`.
3. Add deterministic unit tests in `transforms.rs` covering valid, edge, and invalid inputs.
4. Mirror the mode in `src/types.ts` and `src/bridge.ts` (for browser preview parity).
5. Run `cargo test --all-targets && cargo clippy --all-targets -- -D warnings && npm run build`.
