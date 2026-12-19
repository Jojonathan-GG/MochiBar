import { invoke } from "@tauri-apps/api/core";
import { listen, type Event, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import type {
  AiOutcome,
  DigestPayload,
  NewNoteInput,
  Note,
  NoteStatus,
  ReminderPayload,
  SettingsMap,
  UpdateNoteInput,
} from "@/types/notes";

/** Event names emitted by the Rust backend. Keep in sync with `src-tauri/src`. */
export const EVENTS = {
  NOTES_CHANGED: "mochibar://notes-changed",
  SETTINGS_CHANGED: "mochibar://settings-changed",
  KEYS_CHANGED: "mochibar://keys-changed",
  DIGEST: "mochibar://digest",
  REMINDER_RING: "mochibar://reminder-ring",
  PILL_TOGGLE: "mochibar://pill-toggle",
  PILL_SHOWN: "mochibar://pill-shown",
} as const;

/** True when running inside the Tauri webview (false in a plain browser tab). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Typed wrappers around every Rust command. */
export const api = {
  // Notes
  listNotes: () => invoke<Note[]>("list_notes"),
  createNote: (input: NewNoteInput) => invoke<Note>("create_note", { input }),
  updateNote: (input: UpdateNoteInput) => invoke<Note>("update_note", { input }),
  setNoteStatus: (id: string, status: NoteStatus) =>
    invoke<Note>("set_note_status", { id, status }),
  deleteNote: (id: string) => invoke<void>("delete_note", { id }),

  // Settings
  getSettings: () => invoke<SettingsMap>("get_settings"),
  setSetting: (key: string, value: string) =>
    invoke<string>("set_setting", { key, value }),

  // Keyring
  getApiKeyStatus: () => invoke<Record<string, boolean>>("get_api_key_status"),
  setApiKey: (provider: string, apiKey: string) =>
    invoke<void>("set_api_key", { provider, apiKey }),
  deleteApiKey: (provider: string) => invoke<void>("delete_api_key", { provider }),

  // AI
  aiProcessCommand: (text: string) => invoke<AiOutcome>("ai_process_command", { text }),
  testAiConnection: () => invoke<string>("ai_test_connection"),

  // Voice
  transcribeAudio: (samples: number[]) =>
    invoke<string>("transcribe_audio", { samples }),

  // Window
  resizePill: (width: number, height: number) =>
    invoke<void>("resize_pill", { width, height }),
};

/** Brings the current window to the foreground (used when expanding the pill). */
export async function focusCurrentWindow(): Promise<void> {
  if (!isTauri()) return;
  try {
    await getCurrentWindow().setFocus();
  } catch {
    // Focus is best-effort; the window may already be focused.
  }
}

/** Safe typed event listener that is a no-op outside Tauri and returns an unlisten fn. */
export function onEvent<T>(
  eventName: string,
  handler: (payload: T, event: Event<T>) => void,
): () => void {
  if (!isTauri()) return () => {};
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  void listen<T>(eventName, (event) => handler(event.payload, event))
    .then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    })
    .catch(() => {
      // Listener registration can fail while the window is tearing down.
    });
  return () => {
    disposed = true;
    if (unlisten) unlisten();
  };
}

export type { DigestPayload, ReminderPayload };
