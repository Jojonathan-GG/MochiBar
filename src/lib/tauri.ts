import { invoke } from "@tauri-apps/api/core";
import { listen, type Event, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

import { previewApi } from "./preview";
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

/** Runs a browser-preview fallback and surfaces sync throws as rejected promises. */
function preview<T>(run: () => T): Promise<T> {
  return Promise.resolve().then(run);
}

/** Typed wrappers around every Rust command (with a browser-preview fallback). */
export const api = {
  // Notes
  listNotes: () =>
    isTauri() ? invoke<Note[]>("list_notes") : preview(() => previewApi.listNotes()),
  createNote: (input: NewNoteInput) =>
    isTauri()
      ? invoke<Note>("create_note", { input })
      : preview(() => previewApi.createNote(input)),
  updateNote: (input: UpdateNoteInput) =>
    isTauri()
      ? invoke<Note>("update_note", { input })
      : preview(() => previewApi.updateNote(input)),
  setNoteStatus: (id: string, status: NoteStatus) =>
    isTauri()
      ? invoke<Note>("set_note_status", { id, status })
      : preview(() => previewApi.setNoteStatus(id, status)),
  deleteNote: (id: string) =>
    isTauri()
      ? invoke<void>("delete_note", { id })
      : preview(() => previewApi.deleteNote(id)),

  // Settings
  getSettings: () =>
    isTauri()
      ? invoke<SettingsMap>("get_settings")
      : preview(() => previewApi.getSettings()),
  setSetting: (key: string, value: string) =>
    isTauri()
      ? invoke<string>("set_setting", { key, value })
      : preview(() => previewApi.setSetting(key, value)),

  // Keyring
  getApiKeyStatus: () =>
    isTauri()
      ? invoke<Record<string, boolean>>("get_api_key_status")
      : preview(() => previewApi.getApiKeyStatus()),
  setApiKey: (provider: string, apiKey: string) =>
    isTauri()
      ? invoke<void>("set_api_key", { provider, apiKey })
      : preview(() => previewApi.setApiKey(provider, apiKey)),
  deleteApiKey: (provider: string) =>
    isTauri()
      ? invoke<void>("delete_api_key", { provider })
      : preview(() => previewApi.deleteApiKey(provider)),

  // AI
  aiProcessCommand: (text: string) =>
    isTauri()
      ? invoke<AiOutcome>("ai_process_command", { text })
      : preview(() => previewApi.aiProcessCommand(text)),
  testAiConnection: () =>
    isTauri()
      ? invoke<string>("ai_test_connection")
      : preview(() => previewApi.testAiConnection()),

  // Voice
  transcribeAudio: (samples: number[]) =>
    isTauri()
      ? invoke<string>("transcribe_audio", { samples })
      : preview(() => previewApi.transcribeAudio()),

  // Window
  resizePill: (width: number, height: number) =>
    isTauri() ? invoke<void>("resize_pill", { width, height }) : Promise.resolve(),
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
