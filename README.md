# MochiBar

**A cozy, local-first AI overlay for your desktop.** MochiBar lives as a tiny glassy pill at the top-center of your screen with Mochi, a hand-drawn cat-fox mascot in a sage knit beanie and terracotta scarf. Type (or say) something like *“Remind me to call Mom tomorrow at 6 PM”* and Mochi turns it into a gently scheduled note — with two layers of native desktop reminders.

Built with **Tauri v2 (Rust) + React 19 + TypeScript + Vite + Tailwind CSS v4 + Motion**. Everything is in English, including strict 12-hour AM/PM time formatting.

> The complete product blueprint lives at [`MOCHIBAR_PRODUCTION_BLUEPRINT.md`](./MOCHIBAR_PRODUCTION_BLUEPRINT.md).

---

## Preview

![MochiBar dashboard — Notes](./docs/screenshots/dashboard-notes.webp)

<p align="center"><sub><b>Notes</b> — search, status filters, and every gently scheduled note in one calm place.</sub></p>

<table>
  <tr>
    <td width="50%"><img src="./docs/screenshots/dashboard-calendar.webp" alt="MochiBar Calendar with month grid and selected-day panel" /></td>
    <td width="50%"><img src="./docs/screenshots/dashboard-settings.webp" alt="MochiBar Settings with BYOK AI provider and reminder windows" /></td>
  </tr>
  <tr>
    <td align="center"><sub><b>Calendar</b> — month grid, status dots, and a selected-day panel.</sub></td>
    <td align="center"><sub><b>Settings</b> — bring your own key, reminder windows, pill, and voice.</sub></td>
  </tr>
</table>

<p align="center">
  <img src="./docs/screenshots/pill-saved.webp" alt="MochiBar pill saving a note with a 12-hour time label" width="760" />
</p>
<p align="center"><sub><b>The pill</b> — ask in plain English (or press the mic) and Mochi saves a scheduled note with a strict 12-hour label.</sub></p>

<table>
  <tr>
    <td width="58%"><img src="./docs/screenshots/note-editor.webp" alt="MochiBar note editor with hour, minute, and AM/PM dropdowns" /></td>
    <td width="42%">
      <img src="./docs/screenshots/pill-idle.webp" alt="MochiBar idle pill capsule" />
      <img src="./docs/screenshots/pill-hint.webp" alt="MochiBar pill showing a hint bubble" />
    </td>
  </tr>
  <tr>
    <td align="center"><sub><b>Note editor</b> — blank-by-default Hour / Minute / AM-PM dropdowns, stored as 24-hour time.</sub></td>
    <td align="center"><sub><b>Idle &amp; hints</b> — a quiet capsule that expands when you need it.</sub></td>
  </tr>
</table>

> Screenshots are real captures of the browser preview running with built-in demo data (see [Browser preview](#browser-preview-no-rust-needed)). They are not mockups.

---

## Features

- **Ultra-compact frosted pill overlay** — always-on-top, transparent, frameless, anchored 6 px from the top-center of the primary monitor.
  - **Idle:** 190 × 22 px capsule with just the mascot peeking out and the MochiBar wordmark.
  - **Active:** 372 × 50 px single-row bar with **only three controls**: mascot button, single-line input, circular microphone button.
  - **Bubble:** expands to 372 × 132 px for a short reply/hint bubble below the bar (3-line clamp).
  - **Pill mascot position** setting: left or right edge.
  - **`Alt + Space`** global shortcut opens/collapses the pill from anywhere.
- **Six-state animated mascot** (`IDLE`, `POKE_ASK`, `LISTEN`, `WRITE_NOTE`, `REMINDER_RING`, `SLEEP_HIDDEN`) using the Framer Motion physics from the blueprint. Clicking the mascot pokes Mochi for a hint.
- **Bring-your-own-key AI tool calling** — one strict tool, `create_note_with_schedule`, validated again on the frontend with Zod before anything is saved. Zero-hallucination rule: the model must emit both `due_date` and an explicit `due_time` (`HH:mm` or `null`).
  - OpenAI-compatible Chat Completions for **Ollama (local)**, **OpenAI**, **Google Gemini**, **OpenRouter**, and **Custom** endpoints.
  - Native **Anthropic Messages API** support.
- **API keys in the OS keyring** (Windows Credential Manager, macOS Keychain, Linux Secret Service). Keys never touch SQLite. `set_setting("api_key", …)` is rejected by the backend.
- **Separate dashboard window** — Notes, Calendar, and Settings, with a warm storybook aesthetic (cream, cocoa, terracotta, sage, peach, Inter).
  - Notes: search, status filters (All / Active / Completed / Archived), complete/reopen/archive/edit/delete, stat cards, friendly empty states.
  - Calendar: English Sunday-first month grid, status dots, selected-day panel, add note for a chosen day.
  - Settings: AI provider (endpoint/model autosave + API key + Test connection), reminder windows, pill & startup toggles, voice engine.
- **Strict 12-hour time everywhere** — times are stored as 24-hour `HH:mm` and always displayed like `9:00 PM`. Untimed notes display `Time not set`.
- **Note editor with 12-hour dropdowns** — Hour (1–12), Minute (00–59), Period (AM/PM). All three start blank; all-blank saves `due_time = null`; partially filled shows a validation error.
- **Dual-layer native notification daemon (Rust + tokio)**
  - *Layer 1 — Boot digest:* ~15 seconds after startup, groups active notes within the chosen window (1, 5, or 7 days) into one native toast, then marks `boot_notified_date`.
  - *Layer 2 — Pre-deadline alert:* checks every 60 seconds; once `now >= due − pre_deadline_hours` (5, 3, or 1 hour before), sends a native toast, marks `pre_deadline_notified`, and rings the pill mascot. Includes a 24-hour grace period after the deadline for notes that were missed while the app was closed.
- **Dual voice input**
  - *Web Speech API* — instant speech recognition in the webview (most systems need internet).
  - *Offline Whisper* — optional Cargo feature `whisper-local` (whisper.cpp bindings). Records a clip, resamples to 16 kHz mono in the browser, and transcribes locally in Rust. Without the feature, the UI shows a friendly message explaining how to enable it.
- **System tray residence** — left-click toggles the pill; menu has Show/Hide Pill, Open Dashboard, and Quit. Closing either window hides it instead of quitting.
- **Launch at login** via `tauri-plugin-autostart`, and optional **show pill on startup**.
- **Conditional auto-updater** — the `tauri-plugin-updater` plugin only initialises when a real signing public key and endpoints are present in `tauri.conf.json`. Zero config required for development.
- **Local SQLite in WAL mode** — database at `<app_data_dir>/mochibar.db`, owned entirely by Rust.

---

## Quick start

### Prerequisites

- Node.js 20+ (developed on Node 22) and npm
- Rust stable (1.77.2+) with Cargo
- The [Tauri v2 system prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS:
  - **Windows:** Microsoft C++ Build Tools (MSVC) and WebView2 (preinstalled on Windows 10/11).
  - **macOS:** Xcode Command Line Tools.
  - **Linux (Debian/Ubuntu):**
    ```bash
    sudo apt-get install libwebkit2gtk-4.1-dev build-essential curl wget file \
      libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev \
      libdbus-1-dev pkg-config
    ```

### Run in development

```bash
npm install
npm run tauri dev
```

On first launch the pill appears at the top-center of the screen (unless *Show pill on boot* is off). Open the dashboard from the **system tray → Open Dashboard**. On some systems the OS may ask for notification and microphone permissions the first time each is used.

### Browser preview (no Rust needed)

Want to see the interface before compiling the desktop app?

```bash
npm run dev
# Dashboard with demo notes, calendar & settings:
#   http://localhost:1420
# Pill overlay preview:
#   http://localhost:1420/?window=pill
```

In a plain browser tab, `src/lib/tauri.ts` routes commands to `src/lib/preview.ts` instead of Rust: notes, settings, and a tiny English reminder parser are kept in `localStorage` so you can click around, add notes, and try commands like *“Remind me to call Mom tomorrow at 6 PM”*. The Tauri desktop build always uses the real Rust backend, SQLite, OS keyring, and your configured AI provider.

### Build

```bash
npm run build        # typecheck + production frontend bundle
npm run tauri build  # platform installers/binaries (needs OS bundling tools)
```

To include the optional offline Whisper engine (requires CMake, a C++ toolchain, and libclang):

```bash
npm run tauri build -- --features whisper-local
# or for development:
npm run tauri dev -- --features whisper-local
```

### Tests & checks

```bash
npm run typecheck    # TypeScript, strict
npm test             # Vitest pure-module tests (45 tests)
cargo test --manifest-path src-tauri/Cargo.toml
```

> **Windows GNU toolchain note:** Tauri officially targets MSVC. If you compile with a GNU toolchain, make sure you use a modern MinGW-w64 (UCRT / GCC 16+) whose `libgcc_eh.a` is available, and keep the project path short if your linker dislikes spaces.

---

## Using MochiBar

| Action | How |
| --- | --- |
| Summon / hide pill | `Alt + Space`, or left-click the tray icon, or **Tray → Show / Hide Pill** |
| Expand from idle | Click the idle capsule |
| Ask for a hint | Click the mascot in the active bar (cycles quick note ideas) |
| Save a note with AI | Type e.g. `Remind me to call Mom tomorrow at 6 PM` and press `Enter` |
| Voice input | Click the circular mic button; speak; press `Enter` to send |
| Collapse | `Esc`, click outside the pill, or `Alt + Space` |
| Open dashboard | **Tray → Open Dashboard** |
| Quit | **Tray → Quit MochiBar** |

If the AI replies without calling the tool, Mochi just shows the reply in the bubble. If the model calls `create_note_with_schedule`, the arguments are validated with Zod and saved; the bubble confirms with a strict 12-hour label, e.g. `Saved “Call Mom” — Tomorrow, 6:00 PM.`

### AI provider presets

| Provider | Endpoint (default) | Model (default) | API key |
| --- | --- | --- | --- |
| Ollama (Local) | `http://localhost:11434/v1/chat/completions` | `llama3.2` | Not required |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` | Required |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` | `gemini-2.5-flash` | Required |
| Anthropic | `https://api.anthropic.com/v1/messages` | `claude-sonnet-4-5` | Required |
| OpenRouter | `https://openrouter.ai/api/v1/chat/completions` | `openai/gpt-4o-mini` | Required |
| Custom | *(you provide)* | *(you provide)* | Optional |

- For local Ollama: install Ollama, run `ollama serve`, and pull a tool-capable model such as `ollama pull llama3.2`.
- Use **Settings → AI assistant → Test connection** to verify endpoint, model, and key.
- The selected model must support tool/function calling.

### Time & reminder rules

- Stored: `due_date` as `YYYY-MM-DD`, `due_time` as nullable 24-hour `HH:mm`.
- Displayed: always English 12-hour AM/PM (`9:00 PM`), with relative day labels (`Today`, `Tomorrow`, `Yesterday`, then `Thu, Dec 24`).
- No time: `due_time = null`, displayed as `Time not set`. Untimed notes appear in the startup digest and become visually overdue after their day ends, but never trigger pre-deadline alerts.
- Pre-deadline trigger (Rust): note is active, has a time, `pre_deadline_notified = 0`, `now >= due − pre_deadline_hours`, and `now <= due + 24h`.
- Boot digest (Rust): active notes with `due_date` between today and today + `boot_reminder_days`, only once per calendar day via `boot_notified_date`.

### Voice engines

- **Web Speech (default):** uses the WebView's `SpeechRecognition` / `webkitSpeechRecognition`. No model needed. Many browsers/webviews require an internet connection for recognition.
- **Whisper local (optional):** enable the `whisper-local` Cargo feature, choose *Whisper local* in Settings, and point **Whisper model file** to a whisper.cpp GGML/GGUF model (for example `ggml-base.en.bin`). Audio is recorded with `MediaRecorder`, decoded and resampled to 16 kHz mono via `OfflineAudioContext`, then sent as `f32` samples to the `transcribe_audio` command. Without the feature the command returns a friendly error instead of failing silently.

---

## Architecture

```
.
├── MOCHIBAR_PRODUCTION_BLUEPRINT.md   # Original spec (kept for reference)
├── AGENTS.md / OPENCODE.md            # Contributor & coding-agent guidance
├── docs/screenshots/                  # README preview captures (WebP, browser preview)
├── public/favicon.svg
├── scripts/make_placeholder_icon.py   # Generates the placeholder app icon (Pillow)
├── src/                               # React 19 + TypeScript frontend
│   ├── main.tsx / App.tsx             # Window routing (pill vs dashboard)
│   ├── index.css                      # Tailwind v4 theme + frosted glass styles
│   ├── assets/mascot/README.md        # Drop-in mascot sprite instructions
│   ├── components/
│   │   ├── Mascot.tsx                 # Framer Motion state machine + sprite loader
│   │   ├── MascotArt.tsx              # Hand-drawn SVG placeholder mascot (6 poses)
│   │   ├── pill/PillApp.tsx           # Idle / active / bubble overlay
│   │   ├── dashboard/
│   │   │   ├── DashboardApp.tsx       # Sidebar, data loading, events, toasts
│   │   │   ├── NotesPage.tsx
│   │   │   ├── CalendarPage.tsx
│   │   │   ├── SettingsPage.tsx
│   │   │   └── NoteEditorDialog.tsx   # 12-hour AM/PM dropdowns + Zod validation
│   │   └── ui/                        # shadcn-style primitives on Radix + Tailwind
│   ├── hooks/useVoice.ts              # Web Speech + Whisper recording pipeline
│   ├── lib/
│   │   ├── constants.ts               # Pill sizes, provider presets, defaults
│   │   ├── time.ts / calendar.ts       # Pure date/time & month-grid helpers
│   │   ├── notes.ts                   # Sorting, grouping, filtering helpers
│   │   ├── schemas.ts                 # Zod note schema + AI tool argument schema
│   │   ├── preview.ts                 # Browser-only demo backend (localStorage + tiny parser)
│   │   └── tauri.ts                   # Typed invoke/event wrappers (routes to preview.ts outside Tauri)
│   └── types/                         # Shared TS types + Web Speech ambient types
└── src-tauri/                         # Rust backend
    ├── Cargo.toml / build.rs
    ├── tauri.conf.json                # Windows, bundle, identifier com.mochibar.app
    ├── capabilities/default.json      # Minimal permissions for pill + dashboard
    ├── icons/                         # Generated placeholder icons
    └── src/
        ├── main.rs / lib.rs           # Plugin setup, tray, shortcut, commands
        ├── db.rs                      # SQLite WAL schema, CRUD, settings, tests
        ├── ai.rs                      # Unified BYOK client + strict tool schema
        ├── keyring_store.rs           # OS keyring read/write/delete/status
        ├── scheduler.rs               # Tokio daemon: boot digest + pre-deadline
        ├── timefmt.rs                 # 12-hour English formatting helpers
        └── error.rs                   # thiserror-based AppError
```

### Windows & labels

Both windows load the same `index.html`; the React app asks `getCurrentWindow().label` (with a `?window=pill` fallback for browser preview) to decide what to render.

- `pill` — 190×22 initial, transparent, undecorated, no shadow, always on top, skip taskbar, not focusable at boot. Resized dynamically by the Rust `resize_pill(width, height)` command, which re-anchors it to the primary monitor's top-center (`y = 6px` logical) in physical pixels using the monitor scale factor.
- `dashboard` — 1140×780 (min 940×640), centered, opened from the tray.

### Commands

| Command | Purpose |
| --- | --- |
| `list_notes()` / `create_note(input)` / `update_note(input)` / `set_note_status(id, status)` / `delete_note(id)` | Notes CRUD. Emits `mochibar://notes-changed`. |
| `get_settings()` / `set_setting(key, value)` | Whitelisted, validated settings. `autostart` also toggles the OS login item. Emits `mochibar://settings-changed`. |
| `get_api_key_status()` / `set_api_key(provider, api_key)` / `delete_api_key(provider)` | OS keyring access. Emits `mochibar://keys-changed`. |
| `ai_process_command(text)` | Resolves provider settings + key, calls the provider, returns `{ kind: "tool_call", name, arguments }` or `{ kind: "message", text }`. |
| `ai_test_connection()` | Sends a minimal tool-enabled request and reports success. |
| `transcribe_audio(samples)` | Offline Whisper transcription (feature-gated). |
| `resize_pill(width, height)` | Resize + top-center anchor the pill window. |

### Events

`mochibar://notes-changed`, `mochibar://settings-changed`, `mochibar://keys-changed`, `mochibar://digest`, `mochibar://reminder-ring`, `mochibar://pill-toggle`, `mochibar://pill-shown`.

### SQLite schema

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,              -- UUID v4
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  due_date TEXT NOT NULL,           -- YYYY-MM-DD
  due_time TEXT,                    -- nullable 24h HH:mm
  status TEXT NOT NULL DEFAULT 'active', -- active | completed | archived
  boot_notified_date TEXT,          -- YYYY-MM-DD of last grouped digest mention
  pre_deadline_notified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
```

Settings keys: `ai_provider`, `api_endpoint`, `model_name`, `boot_reminder_days` (1/5/7), `pre_deadline_hours` (5/3/1), `show_pill_on_boot`, `mascot_position` (left/right), `voice_engine` (web_speech/whisper_local), `autostart`, `whisper_model_path`. Defaults live in `src-tauri/src/db.rs` and are mirrored in `src/lib/constants.ts`.

### AI tool schema

The single tool exposed to providers:

```json
{
  "name": "create_note_with_schedule",
  "description": "Save a note with an explicit schedule decision.",
  "parameters": {
    "type": "object",
    "properties": {
      "title": { "type": "string", "minLength": 1, "maxLength": 160 },
      "content": { "type": "string", "minLength": 1, "maxLength": 10000 },
      "due_date": { "type": "string", "description": "YYYY-MM-DD" },
      "due_time": { "type": ["string", "null"], "description": "24-hour HH:mm, or null when no time was given" }
    },
    "required": ["title", "content", "due_date", "due_time"],
    "additionalProperties": false
  }
}
```

The backend system prompt injects the current local date/weekday and forbids guessing a time: if the user didn't state one, the model must return `null`. The frontend re-validates arguments with Zod before calling `create_note`.

---

## Customisation

### Mascot artwork

The shipping default is hand-drawn inline SVG in `src/components/MascotArt.tsx` — a cream-peach chibi cat-fox with a sage knit beanie and terracotta scarf, strictly no robot parts, headphones, wings, or sci-fi clichés. Six poses are included.

When final illustrated sprites are ready, drop transparent PNGs into `src/assets/mascot/` with these exact names: `idle.png`, `poke_ask.png`, `listen.png`, `write_note.png`, `reminder_ring.png`, `sleep_hidden.png` (square 512×512+ recommended). `Mascot.tsx` discovers them automatically with `import.meta.glob`; each missing frame falls back to the vector pose.

### App icon

The icons in `src-tauri/icons/` were generated from a programmatic placeholder via:

```bash
python scripts/make_placeholder_icon.py src-tauri/icons/app-icon.png
npx tauri icon src-tauri/icons/app-icon.png
```

Replace `app-icon.png` with final artwork and rerun the second command.

---

## Auto-updates

The updater is intentionally inert until configured:

1. Generate a signing key pair with `npx tauri signer generate -w ~/.tauri/mochibar.key`.
2. Put the **public** key into `src-tauri/tauri.conf.json` under `plugins.updater` along with an `endpoints` array (for example a GitHub Releases `latest.json` URL), set `bundle.createUpdaterArtifacts` to `true`, and add the updater capability/permission (`updater:default`) to `src-tauri/capabilities/default.json`.
3. Configure the release workflow secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
4. Add a startup check in `lib.rs` (the plugin is already registered conditionally in `setup` when `pubkey` and `endpoints` are non-placeholder).

During normal development (no `plugins.updater` config), the plugin is never registered, so release builds don't fail for missing signing keys.

## Continuous integration & releases

- `.github/workflows/ci.yml` — typecheck, Vitest, Vite build, plus `cargo test` and `cargo check` on Ubuntu.
- `.github/workflows/release.yml` — manually dispatched or on `v*` tags, builds with `tauri-apps/tauri-action` on Windows, macOS, and Ubuntu and uploads assets to a draft GitHub release. Platform bundling tools (WiX/NSIS, Xcode tools, Linux webkit packages) are installed by the action/runners.

## Design notes & known limitations

- **Frosted glass** is a CSS approximation (`backdrop-filter: blur(22px) saturate(160%)` over a dark warm gradient), not true OS-level acrylic/vibrancy. On Windows, WebView2 transparency works; for native acrylic, swap in `window-vibrancy` and `tauri.conf.json` `windowEffects` as a future enhancement.
- **Dashboard opening** is deliberately routed through the tray menu to keep the active pill bar limited to the three controls specified in the blueprint. `Alt + Space` and the tray icon control pill visibility.
- **Native notifications** require the OS notification permission; on some Linux desktops or Focus modes they may be suppressed by system settings. The pill bubble still rings when the event arrives.
- **Flutter/macOS/Linux build support:** Rust dependencies are target-gated for the keyring crate (`windows-native`, `apple-native`, Linux Secret Service). CI covers Linux compilation; Windows/macOS bundling hasn't been exercised by this environment.
- **Placeholder icons/artwork:** app icons and mascot art are intentional placeholders with drop-in upgrade paths.
- **Testing scope:** pure frontend logic is covered by Vitest; Rust database, AI payload parsing, and scheduler rules are covered by `cargo test`. Full GUI automation is not included.

## License

[MIT](./LICENSE) © 2026 Jojonathan-GG
