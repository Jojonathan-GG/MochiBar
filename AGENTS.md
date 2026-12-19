# Contributor & AI-agent guide

MochiBar is a Tauri v2 desktop app with a React 19 / TypeScript / Tailwind v4 frontend and a Rust backend. The canonical product spec is [`MOCHIBAR_PRODUCTION_BLUEPRINT.md`](./MOCHIBAR_PRODUCTION_BLUEPRINT.md). The README covers setup, features, and architecture.

## Golden rules

1. **English UI only.** Every visible string, label, toast, and error is English.
2. **Time contract:** store `due_time` as nullable 24-hour `HH:mm`; display via the helpers in `src/lib/time.ts` (strict 12-hour `9:00 PM`, manual formatting — never `Intl`, which may insert narrow no-break spaces). Null shows `Time not set`.
3. **Zero-hallucination AI rule:** the only tool is `create_note_with_schedule` with required `title`, `content`, `due_date`, `due_time` (`string | null`). Always validate tool arguments with `aiNoteToolArgsSchema` before calling `create_note`. Keep the Rust schema in `src-tauri/src/ai.rs` and the Zod schema in `src/lib/schemas.ts` in sync.
4. **API keys never touch SQLite.** Use `keyring_store` (service `com.mochibar.app`). `set_setting("api_key", …)` is rejected. Do not log keys.
5. **Pill minimalism:** active bar contains only mascot button, single-line input, and mic button. Dashboard/settings stay in the separate `dashboard` window. Keep sizes in sync between `src/lib/constants.ts` (`PILL`) and `src-tauri/src/lib.rs`.
6. **Mascot identity:** cream-peach cat-fox, sage knit beanie, terracotta scarf; hand-drawn storybook warmth. No robots, headphones/headsets, wings, or sci-fi clichés. Current art is inline SVG in `src/components/MascotArt.tsx`; PNG drop-in slot is documented in `src/assets/mascot/README.md`.
7. **Local-first privacy:** no MochiBar servers. AI requests go directly from the app to the user-configured provider.

## Project map

- `src/components/pill/PillApp.tsx` — overlay state machine (idle 190×22, active 372×50, bubble 372×132), event listeners (`mochibar://pill-toggle`, `pill-shown`, `digest`, `reminder-ring`), AI submit flow, voice UI.
- `src/components/dashboard/DashboardApp.tsx` — sidebar navigation, backend fetches, Tauri event subscriptions, toasts, editor dialog state.
- `src/components/dashboard/NoteEditorDialog.tsx` — 12-hour dropdowns with blank-by-default rule (all blank → `null`; partial → validation error).
- `src/components/dashboard/SettingsPage.tsx` — BYOK provider presets, key management, reminder windows, pill/startup, voice engine.
- `src/lib/tauri.ts` — typed wrappers for every Rust command and event. `EVENTS` names must match Rust constants. Outside Tauri it routes to the browser-only demo backend.
- `src/lib/preview.ts` — browser-only preview backend (localStorage notes/settings + tiny English reminder parser). Used by `tauri.ts` only when `!isTauri()`; never runs in the desktop build. Preview screenshots live in `docs/screenshots/` and are referenced from the README.
- `src/lib/constants.ts` — `PILL`, provider presets, default settings, relationships/options. Defaults mirror `src-tauri/src/db.rs`.
- `src-tauri/src/lib.rs` — commands, tray, `Alt + Space` global shortcut, pill anchoring, autostart sync, conditional updater, scheduler spawn.
- `src-tauri/src/db.rs` — WAL SQLite open/migrate/CRUD/settings validation + tests.
- `src-tauri/src/ai.rs` — provider resolution, system prompt, tool schema, HTTP calls for OpenAI-compatible + Anthropic, response parsing, tests.
- `src-tauri/src/scheduler.rs` — 15s boot digest, 60s pre-deadline tick, notification + pill events, tests.
- `src-tauri/src/keyring_store.rs`, `error.rs`, `timefmt.rs` — OS keyring, error enum, English date helpers.

## Development commands

```bash
npm run typecheck
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml
npm run tauri dev
```

- On Windows PowerShell, run npm via `cmd /c "npm ..."` if `npm.ps1` is blocked by execution policy.
- If Cargo's linker fails on paths containing spaces, map a drive (`subst M: "<project>"`) and run cargo against `M:\src-tauri\Cargo.toml`.
- `.cargo/config.toml` adds `-Wl,--exclude-all-symbols` for `x86_64-pc-windows-gnu` to avoid GNU ld's "export ordinal too large" error on large test binaries.
- The default build excludes Whisper. Enable locally with `--features whisper-local` only when CMake, a C++ toolchain, and a GGML model are available; otherwise keep the friendly error path.

## Conventions

- TypeScript is strict with `noUnusedLocals`, `noUnusedParameters`, and `verbatimModuleSyntax` (use `import type`). Tailwind v4 theme tokens live in `src/index.css` `@theme`.
- UI primitives under `src/components/ui/` follow shadcn/ui conventions on the unified `radix-ui` package. Do not add a second Radix dependency.
- Rust commands return `Result<T, String>` (via `AppError`), validate inputs, and never panic on user data. Errors are friendly, actionable English sentences.
- Emit backend change events (`mochibar://notes-changed`, `settings-changed`, `keys-changed`) after mutations so both windows stay in sync.
- Pure logic belongs in `src/lib/*.ts` so Vitest can cover it in the node environment (no jsdom). Keep tests deterministic (avoid relying on the real current time; pass dates explicitly where possible).
- When adding a Tauri command: register it in `invoke_handler!`, add its permission if it needs a core plugin capability (custom commands don't), wrap it in `src/lib/tauri.ts`, and update README/AGENTS command tables.
- When adding a setting: add it to Rust `SETTING_DEFAULTS` + `validate_setting` if constrained, mirror it in `DEFAULT_SETTINGS`, add UI in SettingsPage, and make sure the relevant window reloads on `settings-changed`.

## Gotchas

- `tauri.conf.json` enables `macOSPrivateApi`; `Cargo.toml` must keep the `macos-private-api` feature on the `tauri` crate or the build script fails.
- The pill window is created hidden (`visible: false`); startup visibility is decided in Rust `setup` from `show_pill_on_boot`.
- `resize_pill` may only be called by the `pill` window and re-centers it on the primary monitor using logical→physical scale conversion.
- Tauri v2 passes JS camelCase args to snake_case Rust command parameters (`apiKey` ↔ `api_key`). `create_note` / `update_note` take `{ input }`.
- Closing the pill/dashboard hides the window; quiting goes through the tray menu (`app.exit(0)`).
- `src-tauri/icons/*` are generated from `scripts/make_placeholder_icon.py`; regenerate with `npx tauri icon src-tauri/icons/app-icon.png`.
- The updater plugin must remain conditional on a real pubkey + endpoints in `tauri.conf.json` so unconfigured release builds don't fail.
- Do not commit secrets, `.env` files, signing keys, or Whisper model files (`.gitignore` excludes common patterns).
