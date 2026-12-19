export type NoteStatus = "active" | "completed" | "archived";

export interface Note {
  id: string;
  title: string;
  content: string;
  /** ISO date `YYYY-MM-DD`. */
  due_date: string;
  /** Stored 24-hour `HH:mm`, or `null` when the user omitted a time. */
  due_time: string | null;
  status: NoteStatus;
  boot_notified_date: string | null;
  pre_deadline_notified: boolean;
  created_at: string;
  updated_at: string;
}

export interface NewNoteInput {
  title: string;
  content: string;
  due_date: string;
  due_time: string | null;
}

export interface UpdateNoteInput extends NewNoteInput {
  id: string;
}

export type SettingsMap = Record<string, string>;

export type AiProvider =
  | "ollama"
  | "openai"
  | "gemini"
  | "anthropic"
  | "openrouter"
  | "custom";

export type VoiceEngine = "web_speech" | "whisper_local";

/** Mirrors `AiOutcome` in `src-tauri/src/ai.rs`. */
export type AiOutcome =
  | { kind: "tool_call"; name: string; arguments: unknown }
  | { kind: "message"; text: string };

/** Emitted by the Rust scheduler for Layer 2 pre-deadline alerts. */
export interface ReminderPayload {
  id: string;
  title: string;
  due_date: string;
  due_time: string;
  label: string;
  body: string;
  kind: string;
}

/** Emitted by the Rust scheduler for the Layer 1 grouped boot digest. */
export interface DigestPayload {
  count: number;
  title: string;
  body: string;
  today: string;
}

export type BubbleTone = "info" | "success" | "error" | "hint";
