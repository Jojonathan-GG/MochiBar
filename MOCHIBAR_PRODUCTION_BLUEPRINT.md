# MochiBar — Production Launch Blueprint & OpenCode Master Specification

> **Vision:** A lightweight, local-first, commercial-grade desktop AI overlay (**Dynamic Island for Desktop**) that launches optionally on boot, sits unobtrusively at the top-center of the screen as a tiny glassy pill, features an interactive **cozy chibi mascot** (cream-peach cat-fox wearing a knit beanie and scarf — *zero robot/wing clichés*), accepts English text/voice commands via Bring-Your-Own-Key (Cloud API or Local Ollama), creates structured notes with **optional AM/PM scheduling**, and runs a **dual-layer native OS notification engine**.
>
> **Language & Format Standard:** 100% English UI, voice recognition, system prompts, and notifications. Strict **12-hour AM/PM** display format (stored internally as ISO-8601 / 24-hour `HH:mm`).

---

## 1. Production Tech Stack (Best-in-Class Architecture)

| Layer | Technology | Why It Is The Best Choice |
| :--- | :--- | :--- |
| **Desktop Shell & Core** | **Tauri v2 (Rust)** | Ultra-lightweight binary and minimal RAM footprint while idling in the background; native auto-start, system tray, secure OS keychain access, and rock-solid background timers. |
| **Frontend & Overlay UI** | **React 19 + TypeScript + Vite** | Fast HMR, strict type safety across IPC boundaries, seamless overlay styling. |
| **Styling & Design System** | **Tailwind CSS v4 + shadcn/ui** | Clean, accessible UI primitives (AM/PM dropdowns, modals, toggles) with zero bloat. |
| **Animations & Mascot** | **Motion (Framer Motion) + Rive / Lottie** | Fluid spring physics for the pill dropdown and crisp state-machine animations for the chibi mascot. |
| **Icons & Typography** | **Lucide Icons + Inter / Geist Font** | Crisp, modern desktop readability matching native OS aesthetics. |
| **Local Database** | **SQLite (`rusqlite` / `tauri-plugin-sql`)** | Zero-config, ACID-compliant, fast indexed local queries using WAL mode. |
| **Secrets & API Keys** | **OS Keyring (`keyring-rs` / `tauri-plugin-stronghold`)** | Cloud API keys are encrypted in Windows Credential Manager / macOS Keychain — never plaintext. |
| **Voice / Speech-to-Text** | **Dual Mode:** Web Speech API (instant/online) + **Whisper.cpp / `whisper-rs`** (optional offline) | Fast out-of-the-box voice commands plus a true offline privacy tier. |
| **Background Scheduler** | **Rust `tokio` interval daemon** | Runs silently in the system tray to evaluate both Boot Digest and Pre-Deadline alerts accurately. |
| **Distribution & Updates** | **Tauri Updater + GitHub Actions CI/CD** | Builds signed `.msi`/`.exe` (Windows) and `.dmg` (macOS) installers with seamless auto-updates. |

---

## 2. Glassy Pill Dropdown Layout (Ultra-Compact & Non-Intrusive)

The overlay window (`pill-overlay`) must **never obstruct the user's screen**. It stays anchored at the **top-center** of the primary monitor (`y: 6px`), with a boot-time setting allowing the user to choose whether to show or hide it on startup.

### Exact Dimensions & States
* **Idle State (Collapsed):**
  * **Physical Target:** `~5 cm` length × `~0.5 cm` height (`~190px × 22px` at standard 96 DPI).
  * **Style:** Frosted translucent glass (`backdrop-filter: blur(22px) saturate(160%)`), `1px` subtle white border (`border-white/15`), `border-radius: 9999px`.
  * **Visibility:** Barely peeks from the top edge showing only the subtle pill bar and the mini chibi mascot head/badge.
* **Active State (Expanded on Click or `Alt + Space`):**
  * **Physical Target:** Drops down smoothly to **`~1.0 cm – 1.5 cm` height** (`~46px – 58px` compact single-row bar, expandable slightly only if a short AI confirmation bubble appears).
  * **Strict Minimalist Controls (ONLY 3 Elements Inside the Bar):**
    1. **Mini Chibi Mascot (Left or Right edge):** Interactive button. Clicking the mascot triggers the `POKE_ASK` expression and prompts a quick question/hint bubble (*"Need a quick note?"*).
    2. **Chat Input Box (Center):** Clean single-line English text input (`flex-1`).
    3. **Voice Bullet Button (Right):** Compact circular microphone toggle button for Speech-to-Text.

```text
[ Idle: ~5 cm × 0.5 cm ]
        (  •  MochiBar  )

[ Active Drop-Down: ~1.0–1.5 cm height ]
  [ Mascot ]  [  Type a note or command...        ]  ( Mic )
```

*Note: Full Dashboard, Calendar, Schedule Editor (AM/PM), and BYOK Settings open in a **separate** `main-dashboard` window so the top pill stays razor-compact.*

---

## 3. Chibi Mascot Design & Animation State Machine

* **Visual Identity:** Cute cream-peach chibi **cat-fox** wearing a soft knit **sage-green beanie** and a **terracotta/coral scarf**. Warm, cozy, hand-drawn storybook vibe. **Strictly NO robot parts, NO headphones/headsets, NO wings, NO sci-fi clichés.**
* **Asset Strategy:** Slice the 6-pose sprite sheet into individual transparent PNG/WebP frames (or convert to **Rive** `.riv` / **Lottie** `.json` for crisp vector scaling). Place them in `src/assets/mascot/`:
  * `idle.png`
  * `poke_ask.png`
  * `listen.png`
  * `write_note.png`
  * `reminder_ring.png`
  * `sleep_hidden.png`

### TypeScript State Machine (`src/types/mascot.ts`)

```ts
export type MascotState =
  | "IDLE"          // Collapsed pill (0.5 cm): slow breathing loop
  | "POKE_ASK"      // User clicked mascot: head tilt + "?" speech bubble
  | "LISTEN"        // Voice bullet active: attentive pose + gentle pulse
  | "WRITE_NOTE"    // AI tool call executing/saving note: writing bounce
  | "REMINDER_RING" // Boot digest or H-5h alert: excited bell ring bounce
  | "SLEEP_HIDDEN"; // Quiet mode / hidden on boot: curled asleep fade
```

### Framer Motion Physics Mapping (`src/components/Mascot.tsx`)

```tsx
import { motion } from "motion/react";

const MASCOT_VARIANTS = {
  IDLE: {
    scaleY: [1, 1.04, 1],
    transition: { duration: 3.2, repeat: Infinity, ease: "easeInOut" },
  },
  POKE_ASK: {
    rotate: [0, -7, 5, 0],
    scale: [1, 1.08, 1],
    transition: { duration: 0.45, ease: "easeOut" },
  },
  LISTEN: {
    scale: [1, 1.05, 1],
    y: [0, -1.5, 0],
    transition: { duration: 0.85, repeat: Infinity, ease: "easeInOut" },
  },
  WRITE_NOTE: {
    rotate: [-2, 2, -2],
    transition: { duration: 0.5, repeat: Infinity, ease: "easeInOut" },
  },
  REMINDER_RING: {
    y: [0, -4, 0],
    rotate: [-6, 6, -4, 4, 0],
    transition: { duration: 0.6, repeat: 3, ease: "easeInOut" },
  },
  SLEEP_HIDDEN: {
    opacity: 0.75,
    scale: 0.96,
    transition: { duration: 0.5 },
  },
};
```

---

## 4. Database Design (Production SQLite — WAL Mode)

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,                     -- UUID v4
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  due_date TEXT NOT NULL,                  -- ISO Date: 'YYYY-MM-DD'
  due_time TEXT,                           -- Nullable 24h: 'HH:mm' (NULL if user omitted time)
  status TEXT DEFAULT 'active',            -- 'active' | 'completed' | 'archived'
  boot_notified_date TEXT,                 -- 'YYYY-MM-DD' (prevents duplicate boot alerts)
  pre_deadline_notified INTEGER DEFAULT 0, -- 0 = false, 1 = true
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_notes_due_date ON notes(due_date);
CREATE INDEX IF NOT EXISTS idx_notes_status ON notes(status);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- Standard keys:
-- 'ai_provider'        -> 'ollama' | 'openai' | 'gemini' | 'anthropic' | 'openrouter' | 'custom'
-- 'api_endpoint'       -> e.g., 'http://localhost:11434/v1/chat/completions'
-- 'model_name'         -> e.g., 'llama3.2' | 'gpt-4o-mini' | 'gemini-2.5-flash'
-- 'boot_reminder_days' -> '1' (Daily) | '5' (5 days before) | '7' (1 week before)
-- 'pre_deadline_hours' -> '5' (default) | '3' | '1'
-- 'show_pill_on_boot'  -> 'true' | 'false'
-- 'mascot_position'    -> 'left' | 'right'
-- 'voice_engine'       -> 'web_speech' | 'whisper_local'
-- Note: API Keys ('api_key') are stored ONLY in the OS Keyring, NOT in SQLite.
```

---

## 5. AI Tool Calling & Dual-Layer Notification Engine

### A. Strict Tool-Calling Schema (Zero-Hallucination Rule)
```json
{
  "name": "create_note_with_schedule",
  "description": "Creates a local note with a required due date and an optional time. Never invent or guess a time if the user did not specify one.",
  "parameters": {
    "type": "object",
    "properties": {
      "title": { "type": "string", "description": "Concise 3-6 word summary in English." },
      "content": { "type": "string", "description": "Full note content in English." },
      "due_date": { "type": "string", "description": "Resolved ISO date YYYY-MM-DD relative to today." },
      "due_time": {
        "type": ["string", "null"],
        "description": "24-hour HH:mm string (e.g., '21:00' for 9 PM, '03:00' for 3 AM). MUST be null if omitted."
      }
    },
    "required": ["title", "content", "due_date", "due_time"]
  }
}
```
* **UI Rule:** If `due_time` is `null`, the Dashboard displays `Time not set`. Opening **Edit** presents Hour (`1–12`), Minute (`00–59`), and Period (`AM/PM`) dropdowns **blank by default**.

### B. Dual-Layer Native Notification Engine (Rust `tokio` Daemon)
1. **Layer 1 — Boot / Startup Digest:** Runs 15s after login; sends **one grouped native toast** for active notes within `boot_reminder_days` (`1`, `5`, or `7` days) and flips the mascot to `REMINDER_RING`.
2. **Layer 2 — Pre-Deadline Alert:** Checks every 60s for active notes where `due_time IS NOT NULL` and `now >= (due_date + due_time) - pre_deadline_hours` (default **5 hours before**, e.g., 9:00 PM due → 4:00 PM alert).

---

## 6. Recommended Skills, Tools & GitHub Repositories for OpenCode

Install or reference these proven tools/patterns so your AI coding agent builds clean, reliable code without drifting:

### AI Agent Rules, Anti-Hallucination & Tool Calling
* **`jxnl/instructor`** (`https://github.com/jxnl/instructor`) — Enforces strict JSON schema outputs and auto-retries when an LLM returns malformed date/time fields.
* **`vercel/ai`** (`https://github.com/vercel/ai`) — Unified tool-calling interface compatible with OpenAI, Gemini, OpenRouter, and local Ollama.
* **`colinhacks/zod`** (`https://github.com/colinhacks/zod`) — Runtime schema validation before any AI payload touches SQLite.
* **`modelcontextprotocol/servers`** (`https://github.com/modelcontextprotocol/servers`) — Safe sandboxing patterns for local filesystem/DB tool calls.
* **`AGENTS.md` / `OPENCODE.md` Pattern** — Keep this blueprint in the repo root so OpenCode always respects exact dimensions, mascot states, and database contracts.

### UI, Animations, Mascot & Desktop Engineering
* **`shadcn-ui/ui`** (`https://github.com/shadcn-ui/ui`) — Accessible AM/PM dropdowns, modals, toggles, and settings forms.
* **`motiondivision/motion`** (`https://github.com/motiondivision/motion`) — Spring physics for the `0.5 cm` → `1.0–1.5 cm` dropdown pill and mascot micro-animations.
* **`lucide-icons/lucide`** (`https://github.com/lucide-icons/lucide`) — Minimalist icons for the voice bullet button and dashboard actions.
* **Rive (`rive-app/rive-react`) or Lottie (`lottie-react`)** — Upgrade path to turn the 6 chibi mascot poses into crisp, interactive vector state machines.
* **Tauri Plugins (`tauri-apps/plugins-workspace`)** — Official plugins for `autostart`, `notification`, `sql`, `global-shortcut`, and `updater`.
* **Local Offline Voice (`tazz4843/whisper-rs`)** — Rust bindings for Whisper.cpp so users can run 100% offline speech-to-text.

---

## 7. Copy-Paste Master Prompt for OpenCode

> "Act as a Senior Staff Desktop Engineer. Build **MochiBar** strictly following `MOCHIBAR_PRODUCTION_BLUEPRINT.md`. Use **Tauri v2 (Rust) + React 19 + TypeScript + Tailwind CSS v4 + shadcn/ui + Motion + SQLite (WAL)**. Store Cloud API keys securely in the **OS Keyring**. Enforce 100% English UI and 12-hour **AM/PM** time display. Implement: (1) a frameless, transparent, always-on-top `pill-overlay` at top-center with exact compact dimensions (**idle `~5 cm × 0.5 cm`**, **expanded dropdown `~1.0–1.5 cm` height**) containing **only** the interactive mini chibi mascot, single-line chat input box, and circular voice bullet button; (2) the 6-state `MascotState` animation machine (`IDLE`, `POKE_ASK`, `LISTEN`, `WRITE_NOTE`, `REMINDER_RING`, `SLEEP_HIDDEN`) using Framer Motion physics; (3) boot visibility toggle (`show_pill_on_boot`) and system tray residence; (4) unified BYOK OpenAI-compatible client (Cloud APIs & local Ollama); (5) Zod-validated tool calling where `due_time` MUST be `null` when omitted, plus a Dashboard Edit modal with blank AM/PM dropdowns; and (6) a Rust `tokio` background scheduler for the dual-layer native notification engine (grouped Boot Digest + X-hour Pre-Deadline alerts)."