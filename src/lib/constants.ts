import type { AiProvider, SettingsMap } from "@/types/notes";

/**
 * Pill overlay dimensions in logical pixels (96 DPI).
 * Mirrored by `PILL_IDLE_WIDTH` / `PILL_IDLE_HEIGHT` in `src-tauri/src/lib.rs`.
 */
export const PILL = {
  /** Idle (collapsed): ~5 cm × 0.5 cm. */
  IDLE: { width: 190, height: 22 },
  /** Active drop-down: compact single-row bar, 46–58 px tall. */
  ACTIVE: { width: 372, height: 50 },
  /** Active + short AI/hint bubble below the bar. */
  BUBBLE: { width: 372, height: 132 },
  TOP_MARGIN: 6,
} as const;

export interface ProviderPreset {
  id: AiProvider;
  label: string;
  endpoint: string;
  defaultModel: string;
  needsKey: boolean;
  hint: string;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: "ollama",
    label: "Ollama (Local)",
    endpoint: "http://localhost:11434/v1/chat/completions",
    defaultModel: "llama3.2",
    needsKey: false,
    hint: "Free, private, and fully local. Keep Ollama running (`ollama serve`) and pull a tool-capable model (`ollama pull llama3.2`).",
  },
  {
    id: "openai",
    label: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    defaultModel: "gpt-4o-mini",
    needsKey: true,
    hint: "Uses the OpenAI Chat Completions API with function calling.",
  },
  {
    id: "gemini",
    label: "Google Gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    defaultModel: "gemini-2.5-flash",
    needsKey: true,
    hint: "Uses Gemini's OpenAI-compatible endpoint with function calling.",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    endpoint: "https://api.anthropic.com/v1/messages",
    defaultModel: "claude-sonnet-4-5",
    needsKey: true,
    hint: "Uses the Anthropic Messages API with native tool use.",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    defaultModel: "openai/gpt-4o-mini",
    needsKey: true,
    hint: "One key for many models. Pick any tool-capable model.",
  },
  {
    id: "custom",
    label: "Custom (OpenAI-compatible)",
    endpoint: "",
    defaultModel: "",
    needsKey: false,
    hint: "Point to any OpenAI-compatible /chat/completions endpoint (LM Studio, vLLM, a gateway…).",
  },
];

export function getProviderPreset(id: string): ProviderPreset {
  return PROVIDER_PRESETS.find((preset) => preset.id === id) ?? PROVIDER_PRESETS[0];
}

/** Mirrors `SETTING_DEFAULTS` in `src-tauri/src/db.rs`. */
export const DEFAULT_SETTINGS: SettingsMap = {
  ai_provider: "ollama",
  api_endpoint: "http://localhost:11434/v1/chat/completions",
  model_name: "llama3.2",
  boot_reminder_days: "1",
  pre_deadline_hours: "5",
  show_pill_on_boot: "true",
  mascot_position: "left",
  voice_engine: "web_speech",
  autostart: "false",
  whisper_model_path: "",
};

export const BOOT_DIGEST_OPTIONS = [
  { value: "1", label: "Today only (daily)" },
  { value: "5", label: "Next 5 days" },
  { value: "7", label: "Next 7 days (1 week)" },
] as const;

export const PRE_DEADLINE_OPTIONS = [
  { value: "5", label: "5 hours before (recommended)" },
  { value: "3", label: "3 hours before" },
  { value: "1", label: "1 hour before" },
] as const;

export const MASCOT_HINTS = [
  "Need a quick note? Try “Remind me to call Mom tomorrow at 6 PM”.",
  "Need a quick note? Try “Buy oat milk today at 8 PM”.",
  "Need a quick note? Try “Dentist appointment next Friday at 10 AM”.",
  "Need a quick note? Try “Pay rent on the 1st” — no time needed.",
] as const;

export const HOUR_OPTIONS = Array.from({ length: 12 }, (_, index) => String(index + 1));
export const MINUTE_OPTIONS = Array.from({ length: 60 }, (_, index) =>
  String(index).padStart(2, "0"),
);
export const PERIOD_OPTIONS = ["AM", "PM"] as const;
