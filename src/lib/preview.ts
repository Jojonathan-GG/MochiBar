import { DEFAULT_SETTINGS, PROVIDER_PRESETS } from "./constants";
import { firstZodIssue, noteInputSchema, type NoteInput } from "./schemas";
import { addDaysISO, todayISO, WEEKDAY_NAMES } from "./time";
import type {
  AiOutcome,
  NewNoteInput,
  Note,
  NoteStatus,
  SettingsMap,
  UpdateNoteInput,
} from "@/types/notes";

/**
 * Browser-only preview backend.
 *
 * The real app talks to Rust through Tauri commands (SQLite, OS keyring,
 * provider HTTP calls). When the frontend is opened in a plain browser tab —
 * for example to capture screenshots or host a static demo — `tauri.ts` routes
 * every command here instead. State lives in `localStorage`, and the AI call
 * is replaced by a tiny English reminder parser. None of this code runs inside
 * the Tauri webview.
 */

const STORAGE_KEY = "mochibar.preview.v1";

interface PreviewState {
  notes: Note[];
  settings: SettingsMap;
  keys: Record<string, boolean>;
}

let memoryState: PreviewState | null = null;

function isoNow(): string {
  return new Date().toISOString();
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `preview-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function seedNotes(): Note[] {
  const today = todayISO();
  const now = isoNow();
  const seed = (
    title: string,
    content: string,
    due_date: string,
    due_time: string | null,
    status: NoteStatus,
  ): Note => ({
    id: makeId(),
    title,
    content,
    due_date,
    due_time,
    status,
    boot_notified_date: null,
    pre_deadline_notified: false,
    created_at: now,
    updated_at: now,
  });

  return [
    seed(
      "Call Mom about Sunday lunch",
      "Ask if she wants me to bring the peach pie. She mentioned trying that new bakery on Maple Street.",
      today,
      "18:00",
      "active",
    ),
    seed(
      "Finish MochiBar launch checklist",
      "Polish the README preview, tag v0.1.0, and write the release notes for the first public build.",
      today,
      "21:00",
      "active",
    ),
    seed(
      "Buy oat milk and honey",
      "The barista edition for Sunday pancakes — grab a small jar of wildflower honey too.",
      addDaysISO(today, 1),
      "08:30",
      "active",
    ),
    seed(
      "Dentist appointment",
      "Bring the insurance card and arrive ten minutes early for paperwork.",
      addDaysISO(today, 2),
      "10:00",
      "active",
    ),
    seed(
      "Pay rent",
      "Transfer before the 1st. No specific time needed — just don't forget!",
      addDaysISO(today, 5),
      null,
      "active",
    ),
    seed(
      "Water the balcony plants",
      "Done! The basil is thriving after its weekend drink.",
      addDaysISO(today, -1),
      "08:00",
      "completed",
    ),
    seed(
      "Old reading list",
      "Archived after finishing the cozy mystery stack.",
      addDaysISO(today, -4),
      null,
      "archived",
    ),
  ];
}

function seedState(): PreviewState {
  return {
    notes: seedNotes(),
    settings: {
      ...DEFAULT_SETTINGS,
      ai_provider: "openai",
      api_endpoint: "https://api.openai.com/v1/chat/completions",
      model_name: "gpt-4o-mini",
      boot_reminder_days: "5",
      pre_deadline_hours: "3",
      show_pill_on_boot: "true",
      mascot_position: "left",
      voice_engine: "web_speech",
      autostart: "false",
      whisper_model_path: "",
    },
    keys: {
      openai: true,
    },
  };
}

function loadState(): PreviewState {
  if (memoryState) return memoryState;
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PreviewState>;
        if (Array.isArray(parsed.notes) && parsed.settings && parsed.keys) {
          memoryState = {
            notes: parsed.notes,
            settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
            keys: parsed.keys,
          };
          return memoryState;
        }
      }
    } catch {
      // Corrupt or unavailable storage: start from fresh demo data.
    }
  }
  memoryState = seedState();
  saveState();
  return memoryState;
}

function saveState(): void {
  if (!memoryState || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryState));
  } catch {
    // Storage can be unavailable (private mode); memory state still works.
  }
}

function normalizeInput(input: NewNoteInput): NoteInput {
  const parsed = noteInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error(firstZodIssue(parsed.error));
  }
  return parsed.data;
}

function sortNotes(notes: Note[]): Note[] {
  const rank: Record<NoteStatus, number> = { active: 0, completed: 1, archived: 2 };
  return [...notes].sort((a, b) => {
    if (a.status !== b.status) return rank[a.status] - rank[b.status];
    if (a.due_date !== b.due_date) return a.due_date.localeCompare(b.due_date);
    if (a.due_time !== b.due_time) {
      if (a.due_time === null) return 1;
      if (b.due_time === null) return -1;
      return a.due_time.localeCompare(b.due_time);
    }
    return a.title.localeCompare(b.title);
  });
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

function listNotes(): Note[] {
  return sortNotes(loadState().notes);
}

function createNote(input: NewNoteInput): Note {
  const data = normalizeInput(input);
  const state = loadState();
  const now = isoNow();
  const note: Note = {
    ...data,
    id: makeId(),
    status: "active",
    boot_notified_date: null,
    pre_deadline_notified: false,
    created_at: now,
    updated_at: now,
  };
  state.notes = [...state.notes, note];
  saveState();
  return note;
}

function updateNote(input: UpdateNoteInput): Note {
  const state = loadState();
  const existing = state.notes.find((note) => note.id === input.id);
  if (!existing) throw new Error("That note no longer exists.");
  const data = normalizeInput(input);
  const scheduleChanged =
    existing.due_date !== data.due_date || existing.due_time !== data.due_time;
  const updated: Note = {
    ...existing,
    ...data,
    boot_notified_date: scheduleChanged ? null : existing.boot_notified_date,
    pre_deadline_notified: scheduleChanged ? false : existing.pre_deadline_notified,
    updated_at: isoNow(),
  };
  state.notes = state.notes.map((note) => (note.id === updated.id ? updated : note));
  saveState();
  return updated;
}

function setNoteStatus(id: string, status: NoteStatus): Note {
  if (status !== "active" && status !== "completed" && status !== "archived") {
    throw new Error("Unknown note status.");
  }
  const state = loadState();
  const existing = state.notes.find((note) => note.id === id);
  if (!existing) throw new Error("That note no longer exists.");
  const updated: Note = {
    ...existing,
    status,
    boot_notified_date: status === "active" ? null : existing.boot_notified_date,
    pre_deadline_notified: status === "active" ? false : existing.pre_deadline_notified,
    updated_at: isoNow(),
  };
  state.notes = state.notes.map((note) => (note.id === id ? updated : note));
  saveState();
  return updated;
}

function deleteNote(id: string): void {
  const state = loadState();
  if (!state.notes.some((note) => note.id === id)) {
    throw new Error("That note no longer exists.");
  }
  state.notes = state.notes.filter((note) => note.id !== id);
  saveState();
}

// ---------------------------------------------------------------------------
// Settings & demo key status
// ---------------------------------------------------------------------------

const PROVIDER_IDS: ReadonlySet<string> = new Set(
  PROVIDER_PRESETS.map((preset) => preset.id),
);

function validateSetting(key: string, value: string): string {
  if (key === "api_key") {
    throw new Error("API keys are never stored in settings. Use the keyring instead.");
  }
  if (!(key in DEFAULT_SETTINGS)) {
    throw new Error(`Unknown setting “${key}”.`);
  }
  const trimmed = value.trim();
  switch (key) {
    case "ai_provider":
      if (!PROVIDER_IDS.has(trimmed)) throw new Error("Unknown AI provider.");
      return trimmed;
    case "api_endpoint":
      if (trimmed && !/^https?:\/\//i.test(trimmed)) {
        throw new Error("Endpoint must start with http:// or https://.");
      }
      return trimmed;
    case "model_name":
      if (trimmed.length > 200) throw new Error("Model name is too long.");
      return trimmed;
    case "boot_reminder_days":
      if (!["1", "5", "7"].includes(trimmed)) {
        throw new Error("Boot reminder window must be 1, 5, or 7 days.");
      }
      return trimmed;
    case "pre_deadline_hours":
      if (!["5", "3", "1"].includes(trimmed)) {
        throw new Error("Pre-deadline alert must be 5, 3, or 1 hour before.");
      }
      return trimmed;
    case "show_pill_on_boot":
    case "autostart":
      if (trimmed !== "true" && trimmed !== "false") {
        throw new Error("This toggle must be true or false.");
      }
      return trimmed;
    case "mascot_position":
      if (trimmed !== "left" && trimmed !== "right") {
        throw new Error("Mascot position must be left or right.");
      }
      return trimmed;
    case "voice_engine":
      if (trimmed !== "web_speech" && trimmed !== "whisper_local") {
        throw new Error("Voice engine must be web_speech or whisper_local.");
      }
      return trimmed;
    case "whisper_model_path":
      if (trimmed.length > 1000) throw new Error("Whisper model path is too long.");
      return trimmed;
    default:
      return trimmed;
  }
}

function getSettings(): SettingsMap {
  return { ...loadState().settings };
}

function setSetting(key: string, value: string): string {
  const normalized = validateSetting(key, value);
  const state = loadState();
  state.settings = { ...state.settings, [key]: normalized };
  saveState();
  return normalized;
}

function getApiKeyStatus(): Record<string, boolean> {
  return { ...loadState().keys };
}

function setApiKey(provider: string, apiKey: string): void {
  if (!PROVIDER_IDS.has(provider)) throw new Error("Unknown AI provider.");
  if (!apiKey.trim()) throw new Error("Please enter an API key first.");
  const state = loadState();
  state.keys = { ...state.keys, [provider]: true };
  saveState();
}

function deleteApiKey(provider: string): void {
  if (!PROVIDER_IDS.has(provider)) throw new Error("Unknown AI provider.");
  const state = loadState();
  state.keys = { ...state.keys, [provider]: false };
  saveState();
}

// ---------------------------------------------------------------------------
// Tiny offline demo "AI": understands simple English reminders
// ---------------------------------------------------------------------------

const WEEKDAY_PATTERN = WEEKDAY_NAMES.join("|");

function nextWeekdayISO(targetIndex: number, today: string): string {
  const [year, month, day] = today.split("-").map(Number);
  // JS `getDay()` is Sunday = 0, matching the order of `WEEKDAY_NAMES`.
  const currentIndex = new Date(year, month - 1, day, 12).getDay();
  // Same weekday means "next" occurrence, a full week ahead.
  const delta = (targetIndex - currentIndex + 7) % 7 || 7;
  return addDaysISO(today, delta);
}

function parseSchedule(text: string, today: string): { date: string; time: string | null; matched: boolean } {
  const lower = text.toLowerCase();
  let date = today;
  let matched = false;

  if (/\bday after tomorrow\b/.test(lower)) {
    date = addDaysISO(today, 2);
    matched = true;
  } else if (/\btomorrow\b/.test(lower)) {
    date = addDaysISO(today, 1);
    matched = true;
  } else if (/\b(today|tonight)\b/.test(lower)) {
    date = today;
    matched = true;
  } else if (/\bnext week\b/.test(lower)) {
    date = addDaysISO(today, 7);
    matched = true;
  } else {
    const weekday = new RegExp(`\\b(next|on)\\s+(${WEEKDAY_PATTERN})\\b`, "i").exec(text);
    if (weekday) {
      date = nextWeekdayISO(WEEKDAY_NAMES.indexOf(weekday[2] as (typeof WEEKDAY_NAMES)[number]), today);
      matched = true;
    }
  }

  let time: string | null = null;
  const twelve = /\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i.exec(text);
  if (twelve) {
    const rawHour = Number(twelve[1]);
    const minute = Number(twelve[2] ?? "0");
    if (rawHour >= 1 && rawHour <= 12 && minute >= 0 && minute <= 59) {
      const isPm = twelve[3].toLowerCase().startsWith("p");
      const hour24 = (rawHour % 12) + (isPm ? 12 : 0);
      time = `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      matched = true;
    }
  } else {
    const twentyFour = /\bat\s+(\d{1,2}):(\d{2})\b/.exec(text);
    if (twentyFour) {
      const hour = Number(twentyFour[1]);
      const minute = Number(twentyFour[2]);
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
        matched = true;
      }
    }
  }

  return { date, time, matched };
}

function buildTitle(text: string): string {
  let title = text.trim();
  title = title.replace(
    /^(please\s+)?(remind me to|remind me|remember to|remember|add a note to|add a note|note to|note|save a note to|save a note|save)\s+/i,
    "",
  );
  title = title.replace(/\bday after tomorrow\b/gi, " ");
  title = title.replace(/\b(today|tonight|tomorrow|next week)\b/gi, " ");
  title = title.replace(new RegExp(`\\b(next|on)\\s+(${WEEKDAY_PATTERN})\\b`, "gi"), " ");
  title = title.replace(/\bat\s+\d{1,2}(?::\d{2})?\s*(a\.?m\.?|p\.?m\.?)?\b/gi, " ");
  title = title.replace(/\s+/g, " ").replace(/^[\s,.;:–—-]+|[\s,.;:–—-]+$/g, "");
  if (!title) return "Quick note";
  const capped = title.length > 160 ? `${title.slice(0, 157).trimEnd()}…` : title;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}

function previewAiProcessCommand(text: string): AiOutcome {
  const trimmed = text.trim();
  if (!trimmed) {
    return { kind: "message", text: "Tell Mochi what to remember." };
  }
  if (/^(hi|hello|hey|help)\b[!?.]*$/i.test(trimmed)) {
    return {
      kind: "message",
      text: "Hi! I'm Mochi. In this browser preview I understand simple reminders like “Remind me to call Mom tomorrow at 6 PM”.",
    };
  }

  const today = todayISO();
  const schedule = parseSchedule(trimmed, today);
  const title = buildTitle(trimmed);
  const content = `Saved from: “${trimmed}”`;

  return {
    kind: "tool_call",
    name: "create_note_with_schedule",
    arguments: {
      title,
      content,
      due_date: schedule.date,
      due_time: schedule.time,
    },
  };
}

function testAiConnection(): string {
  return "Connected! (Browser preview uses a local demo responder — the desktop app calls your real provider.)";
}

function transcribeAudio(): never {
  throw new Error(
    "Voice transcription is available in the MochiBar desktop app. This browser preview only shows the interface.",
  );
}

/** Backend-shaped functions consumed by `src/lib/tauri.ts` when outside Tauri. */
export const previewApi = {
  listNotes,
  createNote,
  updateNote,
  setNoteStatus,
  deleteNote,
  getSettings,
  setSetting,
  getApiKeyStatus,
  setApiKey,
  deleteApiKey,
  aiProcessCommand: previewAiProcessCommand,
  testAiConnection,
  transcribeAudio,
};
