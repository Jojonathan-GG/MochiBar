import { useEffect, useState, type ReactNode } from "react";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  LoaderCircle,
  Mic,
  Monitor,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  BOOT_DIGEST_OPTIONS,
  PRE_DEADLINE_OPTIONS,
  PROVIDER_PRESETS,
  getProviderPreset,
} from "@/lib/constants";
import { api } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import type { AiProvider, SettingsMap, VoiceEngine } from "@/types/notes";

export interface SettingsPageProps {
  settings: SettingsMap;
  keyStatus: Record<string, boolean>;
  onUpdateSetting: (key: string, value: string) => Promise<void>;
  onKeysChanged: () => Promise<void> | void;
}

type FeedbackTone = "success" | "error" | "info";
type FeedbackState = { tone: FeedbackTone; text: string } | null;

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Something went wrong. Please try again.";
}

function Feedback({ feedback }: { feedback: FeedbackState }) {
  if (!feedback) return null;
  const tone =
    feedback.tone === "success"
      ? "border-sage-200 bg-sage-50 text-sage-700"
      : feedback.tone === "error"
        ? "border-red-200 bg-red-50 text-red-700"
        : "border-cream-300 bg-cream-100 text-cocoa-600";
  const Icon =
    feedback.tone === "success"
      ? CheckCircle2
      : feedback.tone === "error"
        ? AlertCircle
        : Info;
  return (
    <div
      role={feedback.tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs leading-relaxed font-medium",
        tone,
      )}
    >
      <Icon className="mt-0.5 size-3.5 shrink-0" />
      <span className="min-w-0 break-words">{feedback.text}</span>
    </div>
  );
}

function SettingRow({
  label,
  description,
  htmlFor,
  wide = true,
  children,
}: {
  label: string;
  description: string;
  htmlFor?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 flex-1 space-y-1">
        <Label htmlFor={htmlFor} className="text-[13px]">
          {label}
        </Label>
        <p className="text-xs leading-relaxed text-cocoa-500">{description}</p>
      </div>
      <div className={cn("shrink-0", wide ? "w-full sm:w-[248px]" : "")}>
        {children}
      </div>
    </div>
  );
}

function SectionHeading({
  icon,
  title,
  description,
  accent,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  accent: string;
}) {
  return (
    <CardHeader className="flex-row items-start gap-3 space-y-0">
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-2xl", accent)}>
        {icon}
      </span>
      <div className="min-w-0 space-y-1">
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </div>
    </CardHeader>
  );
}

export function SettingsPage({
  settings,
  keyStatus,
  onUpdateSetting,
  onKeysChanged,
}: SettingsPageProps) {
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  const rawProvider = settings.ai_provider ?? "ollama";
  const provider = (PROVIDER_PRESETS.some((item) => item.id === rawProvider)
    ? rawProvider
    : "ollama") as AiProvider;
  const preset = getProviderPreset(provider);

  const [endpoint, setEndpoint] = useState(settings.api_endpoint ?? "");
  const [model, setModel] = useState(settings.model_name ?? "");
  const [aiMessage, setAiMessage] = useState<FeedbackState>(null);
  const [testing, setTesting] = useState(false);

  const [keyInput, setKeyInput] = useState("");
  const [keyVisible, setKeyVisible] = useState(false);
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyMessage, setKeyMessage] = useState<FeedbackState>(null);
  const keySaved = Boolean(keyStatus[provider]);

  const [whisperPath, setWhisperPath] = useState(settings.whisper_model_path ?? "");

  useEffect(() => {
    setEndpoint(settings.api_endpoint ?? "");
    setModel(settings.model_name ?? "");
  }, [settings.api_endpoint, settings.model_name]);

  useEffect(() => {
    setWhisperPath(settings.whisper_model_path ?? "");
  }, [settings.whisper_model_path]);

  useEffect(() => {
    setKeyInput("");
    setKeyVisible(false);
    setKeyMessage(null);
    setAiMessage(null);
  }, [provider]);

  const save = async (key: string, value: string) => {
    setFeedback(null);
    try {
      await onUpdateSetting(key, value);
    } catch (error) {
      setFeedback({ tone: "error", text: errorText(error) });
    }
  };

  const handleProviderChange = async (nextId: string) => {
    const nextPreset = getProviderPreset(nextId);
    setAiMessage(null);
    try {
      await onUpdateSetting("ai_provider", nextId);
      if (nextId !== "custom") {
        await onUpdateSetting("api_endpoint", nextPreset.endpoint);
        await onUpdateSetting("model_name", nextPreset.defaultModel);
      }
    } catch (error) {
      setAiMessage({ tone: "error", text: errorText(error) });
    }
  };

  const commitAiField = async (key: "api_endpoint" | "model_name", value: string) => {
    const trimmed = value.trim();
    if (trimmed === (settings[key] ?? "")) return;
    try {
      await onUpdateSetting(key, trimmed);
    } catch (error) {
      setAiMessage({ tone: "error", text: errorText(error) });
    }
  };

  const handleTest = async () => {
    if (testing) return;
    setTesting(true);
    setAiMessage(null);
    try {
      const trimmedEndpoint = endpoint.trim();
      const trimmedModel = model.trim();
      if (trimmedEndpoint !== (settings.api_endpoint ?? "")) {
        await onUpdateSetting("api_endpoint", trimmedEndpoint);
      }
      if (trimmedModel !== (settings.model_name ?? "")) {
        await onUpdateSetting("model_name", trimmedModel);
      }
      const message = await api.testAiConnection();
      setAiMessage({
        tone: "success",
        text: message || "Connection works! Mochi is ready to help.",
      });
    } catch (error) {
      setAiMessage({ tone: "error", text: errorText(error) });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveKey = async () => {
    const trimmed = keyInput.trim();
    if (!trimmed) {
      setKeyMessage({ tone: "error", text: "Paste an API key first." });
      return;
    }
    setKeyBusy(true);
    setKeyMessage(null);
    try {
      await api.setApiKey(provider, trimmed);
      setKeyInput("");
      await onKeysChanged();
      setKeyMessage({
        tone: "success",
        text: `API key saved for ${preset.label} in your OS keyring.`,
      });
    } catch (error) {
      setKeyMessage({ tone: "error", text: errorText(error) });
    } finally {
      setKeyBusy(false);
    }
  };

  const handleRemoveKey = async () => {
    setKeyBusy(true);
    setKeyMessage(null);
    try {
      await api.deleteApiKey(provider);
      setKeyInput("");
      await onKeysChanged();
      setKeyMessage({
        tone: "info",
        text: `API key removed for ${preset.label}.`,
      });
    } catch (error) {
      setKeyMessage({ tone: "error", text: errorText(error) });
    } finally {
      setKeyBusy(false);
    }
  };

  const bootDays = BOOT_DIGEST_OPTIONS.some(
    (option) => option.value === settings.boot_reminder_days,
  )
    ? (settings.boot_reminder_days as string)
    : "1";
  const preHours = PRE_DEADLINE_OPTIONS.some(
    (option) => option.value === settings.pre_deadline_hours,
  )
    ? (settings.pre_deadline_hours as string)
    : "5";
  const mascotPosition = settings.mascot_position === "right" ? "right" : "left";
  const voiceEngine: VoiceEngine =
    settings.voice_engine === "whisper_local" ? "whisper_local" : "web_speech";
  const showPillOnBoot = settings.show_pill_on_boot !== "false";
  const autostart = settings.autostart === "true";

  return (
    <div className="space-y-5">
      <Feedback feedback={feedback} />

      {/* ---------------------------------------------------------------- AI */}
      <Card>
        <SectionHeading
          icon={<Sparkles className="size-5 text-terracotta-600" />}
          accent="bg-terracotta-100"
          title="AI assistant (bring your own key)"
          description="Mochi turns plain English into scheduled notes. Pick a provider and paste your own credentials — requests go straight from your computer to the provider."
        />
        <CardContent className="space-y-5">
          <SettingRow
            label="Provider"
            description={preset.hint}
            htmlFor="ai-provider"
          >
            <Select value={provider} onValueChange={(value) => void handleProviderChange(value)}>
              <SelectTrigger id="ai-provider" aria-label="AI provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PROVIDER_PRESETS.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ai-endpoint">API endpoint</Label>
              <Input
                id="ai-endpoint"
                value={endpoint}
                onChange={(event) => setEndpoint(event.target.value)}
                onBlur={() => void commitAiField("api_endpoint", endpoint)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                placeholder="https://api.example.com/v1/chat/completions"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ai-model">Model</Label>
              <Input
                id="ai-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                onBlur={() => void commitAiField("model_name", model)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
                placeholder="e.g. llama3.2"
                spellCheck={false}
                autoComplete="off"
                autoCapitalize="off"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-cream-200 bg-cream-50/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="size-4 text-cocoa-500" />
                <h4 className="text-[13px] font-bold text-cocoa-800">
                  API key
                  {preset.needsKey ? null : (
                    <span className="ml-1.5 text-[11px] font-medium text-cocoa-400">
                      (optional for this provider)
                    </span>
                  )}
                </h4>
              </div>
              {keySaved ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-sage-200 bg-sage-100 px-2.5 py-0.5 text-[11px] font-semibold text-sage-700">
                  <CheckCircle2 className="size-3" />
                  Saved in keyring
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-cream-300 bg-cream-100 px-2.5 py-0.5 text-[11px] font-semibold text-cocoa-500">
                  Not saved
                </span>
              )}
            </div>

            <form
              className="mt-3 flex flex-col gap-2 sm:flex-row"
              onSubmit={(event) => {
                event.preventDefault();
                void handleSaveKey();
              }}
            >
              <div className="relative min-w-0 flex-1">
                <Input
                  type={keyVisible ? "text" : "password"}
                  value={keyInput}
                  onChange={(event) => setKeyInput(event.target.value)}
                  placeholder={
                    keySaved
                      ? "Paste a new key to replace the saved one"
                      : `Paste your ${preset.label} API key`
                  }
                  aria-label={`${preset.label} API key`}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setKeyVisible((visible) => !visible)}
                  aria-label={keyVisible ? "Hide API key" : "Show API key"}
                  className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-cocoa-400 transition-colors hover:bg-cream-200 hover:text-cocoa-700 focus-visible:ring-2 focus-visible:ring-terracotta-400/50 focus-visible:outline-none"
                >
                  {keyVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              <div className="flex gap-2">
                <Button type="submit" size="default" disabled={keyBusy || !keyInput.trim()}>
                  {keyBusy ? <LoaderCircle className="size-4 animate-spin" /> : null}
                  Save key
                </Button>
                {keySaved ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void handleRemoveKey()}
                    disabled={keyBusy}
                  >
                    Remove
                  </Button>
                ) : null}
              </div>
            </form>

            <div className="mt-3 space-y-2">
              <Feedback feedback={keyMessage} />
              <p className="text-[11px] leading-relaxed text-cocoa-400">
                Keys live in your operating system's credential vault (keyring), never
                in the notes database. MochiBar has no servers and never sees your key.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-relaxed text-cocoa-500">
              Endpoint and model save automatically when you leave the field. Run a
              quick test to confirm the provider, model, and key work together.
            </p>
            <Button
              variant="sage"
              onClick={() => void handleTest()}
              disabled={testing}
              className="shrink-0"
            >
              {testing ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Cpu className="size-4" />
              )}
              {testing ? "Testing…" : "Test connection"}
            </Button>
          </div>
          <Feedback feedback={aiMessage} />
        </CardContent>
      </Card>

      {/* --------------------------------------------------------- Reminders */}
      <Card>
        <SectionHeading
          icon={<BellRing className="size-5 text-sage-600" />}
          accent="bg-sage-100"
          title="Reminders"
          description="MochiBar gently reminds you in two layers, using regular native desktop notifications — no accounts, no cloud."
        />
        <CardContent className="space-y-6">
          <SettingRow
            label="Startup digest window"
            description="About 15 seconds after launch, MochiBar groups upcoming notes into one calm toast. Choose how far ahead to look."
            htmlFor="boot-days"
          >
            <Select value={bootDays} onValueChange={(value) => void save("boot_reminder_days", value)}>
              <SelectTrigger id="boot-days" aria-label="Startup digest window">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BOOT_DIGEST_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>

          <div className="h-px bg-cream-200/80" />

          <SettingRow
            label="Pre-deadline alert"
            description="A second heads-up before a timed note is due. MochiBar checks every minute and rings the pill with a matching native notification."
            htmlFor="pre-hours"
          >
            <Select value={preHours} onValueChange={(value) => void save("pre_deadline_hours", value)}>
              <SelectTrigger id="pre-hours" aria-label="Pre-deadline alert timing">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRE_DEADLINE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>

          <p className="flex items-start gap-2 rounded-2xl border border-cream-200 bg-cream-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-cocoa-500">
            <Info className="mt-0.5 size-3.5 shrink-0 text-cocoa-400" />
            Notes without a time still appear in the startup digest. Pre-deadline alerts
            only apply to notes that have a specific time.
          </p>
        </CardContent>
      </Card>

      {/* ---------------------------------------------------- Pill & startup */}
      <Card>
        <SectionHeading
          icon={<Monitor className="size-5 text-terracotta-600" />}
          accent="bg-peach-100"
          title="Pill & startup"
          description="A tiny glassy capsule at the top-center of your screen. Keep it out of the way, or summon it whenever you need it."
        />
        <CardContent className="space-y-6">
          <SettingRow
            label="Show pill on startup"
            description="Reveal the little pill when MochiBar launches. You can also show or hide it any time from the system tray."
            htmlFor="show-pill"
            wide={false}
          >
            <Switch
              id="show-pill"
              aria-label="Show pill on startup"
              checked={showPillOnBoot}
              onCheckedChange={(checked) => void save("show_pill_on_boot", String(checked))}
            />
          </SettingRow>

          <div className="h-px bg-cream-200/80" />

          <SettingRow
            label="Mascot position"
            description="Choose which edge of the active pill Mochi sits on. The input stays in the center and the mic stays easy to reach."
            htmlFor="mascot-position"
          >
            <Select
              value={mascotPosition}
              onValueChange={(value) => void save("mascot_position", value)}
            >
              <SelectTrigger id="mascot-position" aria-label="Mascot position">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="left">Left edge</SelectItem>
                <SelectItem value="right">Right edge</SelectItem>
              </SelectContent>
            </Select>
          </SettingRow>

          <div className="h-px bg-cream-200/80" />

          <SettingRow
            label="Launch at login"
            description="Start MochiBar automatically when you sign in to your computer. It stays quietly in the system tray."
            htmlFor="autostart"
            wide={false}
          >
            <Switch
              id="autostart"
              aria-label="Launch at login"
              checked={autostart}
              onCheckedChange={(checked) => void save("autostart", String(checked))}
            />
          </SettingRow>

          <p className="flex items-start gap-2 rounded-2xl border border-cream-200 bg-cream-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-cocoa-500">
            <Info className="mt-0.5 size-3.5 shrink-0 text-cocoa-400" />
            Press <kbd className="rounded-md border border-cream-300 bg-white px-1.5 py-0.5 font-sans text-[10px] font-semibold text-cocoa-600">Alt + Space</kbd>{" "}
            anywhere to open or collapse the pill. Closing windows keeps MochiBar in the tray;
            use the tray menu to quit.
          </p>
        </CardContent>
      </Card>

      {/* ------------------------------------------------------------- Voice */}
      <Card>
        <SectionHeading
          icon={<Mic className="size-5 text-sage-600" />}
          accent="bg-sage-100"
          title="Voice"
          description="Talk to Mochi instead of typing. Pick the instant browser engine or the optional offline Whisper engine."
        />
        <CardContent className="space-y-6">
          <SettingRow
            label="Voice engine"
            description={
              voiceEngine === "web_speech"
                ? "Web Speech uses your system/browser speech recognition and needs an internet connection on most systems. It starts instantly with no model download."
                : "Whisper local records a short clip, resamples it to 16 kHz, and transcribes it fully offline with whisper.cpp."
            }
            htmlFor="voice-engine"
          >
            <Select
              value={voiceEngine}
              onValueChange={(value) => void save("voice_engine", value)}
            >
              <SelectTrigger id="voice-engine" aria-label="Voice engine">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="web_speech">Web Speech (online, instant)</SelectItem>
                <SelectItem value="whisper_local">Whisper local (offline build)</SelectItem>
              </SelectContent>
            </Select>
          </SettingRow>

          {voiceEngine === "whisper_local" ? (
            <>
              <div className="h-px bg-cream-200/80" />
              <div className="grid gap-2">
                <Label htmlFor="whisper-path">Whisper model file</Label>
                <Input
                  id="whisper-path"
                  value={whisperPath}
                  onChange={(event) => setWhisperPath(event.target.value)}
                  onBlur={() => {
                    const trimmed = whisperPath.trim();
                    if (trimmed !== (settings.whisper_model_path ?? "")) {
                      void save("whisper_model_path", trimmed);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  placeholder="C:\models\ggml-base.en.bin"
                  spellCheck={false}
                  autoComplete="off"
                />
                <p className="text-[11px] leading-relaxed text-cocoa-400">
                  Path to a whisper.cpp GGML model file. Offline transcription must be
                  compiled in with the optional{" "}
                  <code className="rounded bg-cream-200/80 px-1 py-0.5 font-mono text-[10px] text-cocoa-600">
                    whisper-local
                  </code>{" "}
                  Cargo feature; without it MochiBar will let you know and you can
                  switch back to Web Speech here.
                </p>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>

      <p className="px-1 pb-2 text-center text-[11px] leading-relaxed text-cocoa-400">
        MochiBar stores your notes in a local SQLite database on this computer. Nothing
        leaves your machine except the AI requests you configure — and reminders are
        always generated locally.
      </p>
    </div>
  );
}
