# OpenCode guide

Read [`AGENTS.md`](./AGENTS.md) first — it contains the full contributor and coding-agent rules for MochiBar. Quick orientation:

- **Spec:** [`MOCHIBAR_PRODUCTION_BLUEPRINT.md`](./MOCHIBAR_PRODUCTION_BLUEPRINT.md)
- **Docs:** [`README.md`](./README.md)
- **Frontend:** `src/` — React 19 + TypeScript + Vite + Tailwind v4 + Motion + Radix primitives. Entry `src/main.tsx` → `src/App.tsx` routes by window label to `PillApp` or `DashboardApp`.
- **Backend:** `src-tauri/src/` — `lib.rs` (commands/tray/shortcut/windows), `db.rs` (SQLite WAL), `ai.rs` (BYOK + strict tool call), `scheduler.rs` (boot digest + pre-deadline reminders), `keyring_store.rs`, `timefmt.rs`, `error.rs`.
- **Tests:** `npm test` (Vitest, 5 suites, pure modules + browser-preview parser/store), `cargo test --manifest-path src-tauri/Cargo.toml` (Rust DB/AI/scheduler/time tests).

Non-negotiables: English UI; strict 12-hour AM/PM display with nullable 24-hour `due_time`; zero-hallucination required `due_time` in the AI tool schema with Zod re-validation; API keys only in the OS keyring; pill bar limited to mascot + input + mic; mascot is a cream-peach cat-fox in a sage beanie and terracotta scarf with no robot/headphone/wing/sci-fi elements.

Commands:

```bash
cmd /c "npm run typecheck"
cmd /c "npm test"
cmd /c "npm run build"
cargo test --manifest-path src-tauri/Cargo.toml
cmd /c "npm run tauri dev"
```

If Cargo fails linking on a path with spaces, use `subst M: "<project>"` and run Cargo against `M:\src-tauri\Cargo.toml`. On `x86_64-pc-windows-gnu`, `.cargo/config.toml` passes `-Wl,--exclude-all-symbols` so GNU ld does not hit its export ordinal limit when linking test binaries. If PowerShell blocks `npm.ps1`, prefix npm commands with `cmd /c`.
