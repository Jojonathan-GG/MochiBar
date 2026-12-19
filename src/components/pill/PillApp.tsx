import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  AlertCircle,
  BellRing,
  CheckCircle2,
  Info,
  Mic,
  Sparkles,
} from "lucide-react";

import { Mascot } from "@/components/Mascot";
import { useVoice } from "@/hooks/useVoice";
import { DEFAULT_SETTINGS, MASCOT_HINTS, PILL } from "@/lib/constants";
import { aiNoteToolArgsSchema } from "@/lib/schemas";
import {
  EVENTS,
  api,
  focusCurrentWindow,
  isTauri,
  onEvent,
} from "@/lib/tauri";
import { formatDueLabel, todayISO } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { MascotState } from "@/types/mascot";
import type {
  BubbleTone,
  DigestPayload,
  ReminderPayload,
  VoiceEngine,
} from "@/types/notes";

interface Bubble {
  text: string;
  tone: BubbleTone;
  tag?: "voice" | "thinking" | "ring";
}

type TimerName = "collapse" | "bubble" | "poke" | "ring";

interface PillSize {
  width: number;
  height: number;
}

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Something went wrong. Please try again.";
}

function ToneIcon({ bubble }: { bubble: Bubble }) {
  const base = "mt-0.5 size-4 shrink-0";
  if (bubble.tag === "ring") {
    return <BellRing className={cn(base, "text-terracotta-200")} strokeWidth={2.2} />;
  }
  switch (bubble.tone) {
    case "success":
      return <CheckCircle2 className={cn(base, "text-sage-300")} strokeWidth={2.2} />;
    case "error":
      return <AlertCircle className={cn(base, "text-red-300")} strokeWidth={2.2} />;
    case "hint":
      return <Sparkles className={cn(base, "text-terracotta-200")} strokeWidth={2.2} />;
    default:
      return <Info className={cn(base, "text-cream-200")} strokeWidth={2.2} />;
  }
}

/**
 * The razor-compact top-center overlay.
 *
 * - Idle: 190×22 collapsed capsule showing the mascot peeking out.
 * - Active: 372×50 single-row bar with ONLY mascot, input, and mic.
 * - Bubble: 372×132 when Mochi replies, asks, listens, or rings a reminder.
 */
export function PillApp() {
  const [expanded, setExpanded] = useState(false);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const [mascotState, setMascotState] = useState<MascotState>("IDLE");
  const [animationKey, setAnimationKey] = useState(0);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [size, setSize] = useState<PillSize>({ ...PILL.IDLE });
  const [voiceEngine, setVoiceEngine] = useState<VoiceEngine>("web_speech");
  const [mascotPosition, setMascotPosition] = useState<"left" | "right">("left");
  const [hintIndex, setHintIndex] = useState(0);

  const expandedRef = useRef(false);
  const bubbleRef = useRef<Bubble | null>(null);
  const thinkingRef = useRef(false);
  const listeningRef = useRef(false);
  const ringActiveRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const timers = useRef<Partial<Record<TimerName, number>>>({});

  // -------------------------------------------------------------------------
  // Timers & window sizing
  // -------------------------------------------------------------------------

  const clearTimer = useCallback((name: TimerName) => {
    const id = timers.current[name];
    if (id !== undefined) {
      window.clearTimeout(id);
      delete timers.current[name];
    }
  }, []);

  const clearAllTimers = useCallback(() => {
    for (const id of Object.values(timers.current)) {
      if (id !== undefined) window.clearTimeout(id);
    }
    timers.current = {};
  }, []);

  const applySize = useCallback((next: PillSize) => {
    setSize({ width: next.width, height: next.height });
    if (isTauri()) {
      void api.resizePill(next.width, next.height).catch(() => undefined);
    }
  }, []);

  const focusInput = useCallback((delay = 40) => {
    window.setTimeout(() => {
      const element = inputRef.current;
      if (!element) return;
      element.focus();
      if (!element.value) return;
      // Place the caret at the end for quick follow-up edits.
      const end = element.value.length;
      try {
        element.setSelectionRange(end, end);
      } catch {
        /* ignore */
      }
    }, delay);
  }, []);

  // -------------------------------------------------------------------------
  // Bubble & expansion state machine
  // -------------------------------------------------------------------------

  const dismissBubble = useCallback(() => {
    clearTimer("bubble");
    if (!bubbleRef.current) return;
    bubbleRef.current = null;
    setBubble(null);
    if (expandedRef.current) applySize(PILL.ACTIVE);
  }, [applySize, clearTimer]);

  const collapseNow = useCallback(() => {
    clearTimer("collapse");
    clearTimer("bubble");
    if (thinkingRef.current || listeningRef.current) return;
    bubbleRef.current = null;
    setBubble(null);
    expandedRef.current = false;
    setExpanded(false);
    setMascotState("IDLE");
    applySize(PILL.IDLE);
  }, [applySize, clearTimer]);

  const collapseSoon = useCallback(
    (delay = 280) => {
      if (thinkingRef.current || listeningRef.current) return;
      clearTimer("collapse");
      timers.current.collapse = window.setTimeout(() => {
        delete timers.current.collapse;
        collapseNow();
      }, delay);
    },
    [clearTimer, collapseNow],
  );

  const expand = useCallback(() => {
    clearTimer("collapse");
    if (!expandedRef.current) {
      expandedRef.current = true;
      setExpanded(true);
      applySize(bubbleRef.current ? PILL.BUBBLE : PILL.ACTIVE);
      focusCurrentWindow();
      focusInput(70);
    } else {
      focusInput(10);
    }
  }, [applySize, clearTimer, focusInput]);

  const showBubble = useCallback(
    (
      text: string,
      tone: BubbleTone,
      tag?: Bubble["tag"],
      options?: { autoHideMs?: number },
    ) => {
      clearTimer("collapse");
      clearTimer("bubble");
      const next: Bubble = { text, tone, tag };
      bubbleRef.current = next;
      setBubble(next);
      expandedRef.current = true;
      setExpanded(true);
      applySize(PILL.BUBBLE);
      if (options?.autoHideMs) {
        timers.current.bubble = window.setTimeout(() => {
          delete timers.current.bubble;
          if (bubbleRef.current === next) dismissBubble();
        }, options.autoHideMs);
      }
    },
    [applySize, clearTimer, dismissBubble],
  );

  /** Native reminder / digest: ring the bell, show the message, then settle. */
  const showRing = useCallback(
    (text: string) => {
      clearAllTimers();
      ringActiveRef.current = true;
      const next: Bubble = { text, tone: "info", tag: "ring" };
      bubbleRef.current = next;
      setBubble(next);
      expandedRef.current = true;
      setExpanded(true);
      setMascotState("REMINDER_RING");
      setAnimationKey((key) => key + 1);
      applySize(PILL.BUBBLE);
      timers.current.ring = window.setTimeout(() => {
        delete timers.current.ring;
        ringActiveRef.current = false;
        if (bubbleRef.current?.tag === "ring") {
          bubbleRef.current = null;
          setBubble(null);
          if (expandedRef.current) applySize(PILL.ACTIVE);
        }
        if (!thinkingRef.current && !listeningRef.current) setMascotState("IDLE");
        if (expandedRef.current) collapseSoon(1600);
      }, 6500);
    },
    [applySize, clearAllTimers, collapseSoon],
  );

  // -------------------------------------------------------------------------
  // Voice input (Web Speech API or offline Whisper)
  // -------------------------------------------------------------------------

  const {
    listening,
    interim,
    toggle: toggleVoice,
    stop: stopVoice,
  } = useVoice({
    engine: voiceEngine,
    onFinal: (text) => {
      setInput((previous) => {
        const trimmed = previous.trim();
        return trimmed ? `${trimmed} ${text}` : text;
      });
      if (bubbleRef.current?.tag === "voice") {
        clearTimer("bubble");
        bubbleRef.current = null;
        setBubble(null);
        if (expandedRef.current) applySize(PILL.ACTIVE);
      }
      focusInput(40);
    },
    onError: (message) => {
      showBubble(message, "error");
      if (!thinkingRef.current) {
        setMascotState("POKE_ASK");
        setAnimationKey((key) => key + 1);
      }
    },
  });

  useEffect(() => {
    const wasListening = listeningRef.current;
    listeningRef.current = listening;

    if (listening) {
      clearTimer("collapse");
      clearTimer("bubble");
      expandedRef.current = true;
      setExpanded(true);
      setMascotState("LISTEN");
      const next: Bubble = {
        text: interim || "Listening…",
        tone: "hint",
        tag: "voice",
      };
      bubbleRef.current = next;
      setBubble(next);
      applySize(PILL.BUBBLE);
    } else if (wasListening) {
      if (bubbleRef.current?.tag === "voice") {
        bubbleRef.current = null;
        setBubble(null);
        if (expandedRef.current) applySize(PILL.ACTIVE);
      }
      if (!thinkingRef.current) setMascotState("IDLE");
    }
  }, [listening, interim, applySize, clearTimer]);

  // -------------------------------------------------------------------------
  // Notes & AI command submission
  // -------------------------------------------------------------------------

  const submit = useCallback(async () => {
    const text = input.trim();
    if (!text || thinkingRef.current) return;

    clearTimer("collapse");
    clearTimer("bubble");
    expandedRef.current = true;
    setExpanded(true);
    thinkingRef.current = true;
    setThinking(true);
    setMascotState("WRITE_NOTE");

    const thinkingBubble: Bubble = {
      text: "Mochi is thinking…",
      tone: "hint",
      tag: "thinking",
    };
    bubbleRef.current = thinkingBubble;
    setBubble(thinkingBubble);
    applySize(PILL.BUBBLE);

    try {
      const outcome = await api.aiProcessCommand(text);
      if (outcome.kind === "tool_call") {
        if (outcome.name !== "create_note_with_schedule") {
          showBubble(
            "Mochi tried to use an unknown tool, so nothing was saved. Please try again.",
            "error",
          );
          return;
        }
        const parsed = aiNoteToolArgsSchema.safeParse(outcome.arguments);
        if (!parsed.success) {
          showBubble(
            "Mochi's note was missing a clear schedule, so nothing was saved. Try rephrasing with a day and time.",
            "error",
          );
          return;
        }
        const note = await api.createNote(parsed.data);
        setInput("");
        const when = formatDueLabel(note.due_date, note.due_time, todayISO());
        showBubble(`Saved “${note.title}” — ${when}.`, "success");
        if (!listeningRef.current) setMascotState("IDLE");
      } else {
        const reply = outcome.text.trim() || "Mochi has nothing to add.";
        showBubble(reply, "info");
        if (!listeningRef.current) setMascotState("IDLE");
      }
    } catch (error) {
      showBubble(errorText(error), "error");
      if (!listeningRef.current) {
        setMascotState("POKE_ASK");
        setAnimationKey((key) => key + 1);
      }
    } finally {
      thinkingRef.current = false;
      setThinking(false);
    }
  }, [applySize, clearTimer, input, showBubble]);

  const handlePoke = useCallback(() => {
    if (!expandedRef.current) expand();
    clearTimer("collapse");
    clearTimer("poke");
    setMascotState("POKE_ASK");
    setAnimationKey((key) => key + 1);
    const hint = MASCOT_HINTS[hintIndex % MASCOT_HINTS.length];
    setHintIndex((index) => index + 1);
    showBubble(hint, "hint");
    timers.current.poke = window.setTimeout(() => {
      delete timers.current.poke;
      if (!thinkingRef.current && !listeningRef.current) setMascotState("IDLE");
    }, 1200);
  }, [clearTimer, expand, hintIndex, showBubble]);

  // -------------------------------------------------------------------------
  // Settings, events, focus, keyboard
  // -------------------------------------------------------------------------

  const loadSettings = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const fetched = await api.getSettings();
      const merged = { ...DEFAULT_SETTINGS, ...fetched };
      setVoiceEngine(
        merged.voice_engine === "whisper_local" ? "whisper_local" : "web_speech",
      );
      setMascotPosition(merged.mascot_position === "right" ? "right" : "left");
    } catch {
      // Keep defaults if settings cannot be read yet.
    }
  }, []);

  const handleWindowBlur = useCallback(() => {
    if (!expandedRef.current) return;
    if (thinkingRef.current || listeningRef.current || ringActiveRef.current) return;
    collapseSoon(280);
  }, [collapseSoon]);

  const handleToggleShortcut = useCallback(() => {
    if (expandedRef.current) {
      if (!thinkingRef.current && !listeningRef.current) collapseNow();
    } else {
      expand();
    }
  }, [collapseNow, expand]);

  useEffect(() => {
    void loadSettings();
    const offs = [
      onEvent(EVENTS.SETTINGS_CHANGED, () => {
        void loadSettings();
      }),
      onEvent(EVENTS.PILL_TOGGLE, () => handleToggleShortcut()),
      onEvent(EVENTS.PILL_SHOWN, () => expand()),
      onEvent<DigestPayload>(EVENTS.DIGEST, (payload) => {
        const details = payload.body.replace(/\s*\n\s*/g, " · ");
        showRing(`${payload.title}: ${details}`);
      }),
      onEvent<ReminderPayload>(EVENTS.REMINDER_RING, (payload) => {
        showRing(payload.body);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [expand, handleToggleShortcut, loadSettings, showRing]);

  useEffect(() => {
    if (isTauri()) {
      let disposed = false;
      let unlisten: (() => void) | undefined;
      void getCurrentWindow()
        .onFocusChanged(({ payload: focused }) => {
          if (!focused) handleWindowBlur();
        })
        .then((fn) => {
          if (disposed) fn();
          else unlisten = fn;
        })
        .catch(() => undefined);
      return () => {
        disposed = true;
        unlisten?.();
      };
    }
    window.addEventListener("blur", handleWindowBlur);
    return () => window.removeEventListener("blur", handleWindowBlur);
  }, [handleWindowBlur]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (!expandedRef.current) return;
      event.preventDefault();
      if (listeningRef.current) {
        stopVoice();
        return;
      }
      if (thinkingRef.current) return;
      if (ringActiveRef.current) {
        clearTimer("ring");
        ringActiveRef.current = false;
      }
      collapseSoon(120);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [clearTimer, collapseSoon, stopVoice]);

  useEffect(() => {
    const store = timers.current;
    return () => {
      for (const id of Object.values(store)) {
        if (id !== undefined) window.clearTimeout(id);
      }
    };
  }, []);

  // Keep refs aligned when state is changed from events while blurred.
  useEffect(() => {
    expandedRef.current = expanded;
  }, [expanded]);
  useEffect(() => {
    bubbleRef.current = bubble;
  }, [bubble]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  const mascotButton = (
    <button
      type="button"
      onClick={handlePoke}
      aria-label="Poke Mochi for a hint"
      title="Poke Mochi"
      className="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 transition-all hover:bg-white/20 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-300/60"
    >
      <Mascot state={mascotState} size={32} animationKey={animationKey} />
    </button>
  );

  const inputForm = (
    <form
      className="flex min-w-0 flex-1 items-center"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <input
        ref={inputRef}
        value={input}
        onChange={(event) => setInput(event.target.value)}
        disabled={thinking}
        type="text"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-label="Type a note or command for Mochi"
        placeholder={
          listening ? interim || "Listening…" : "Type a note or command…"
        }
        className="h-8 min-w-0 flex-1 rounded-full border border-white/10 bg-white/10 px-3.5 text-[13px] font-medium text-cream-50 outline-none transition-colors placeholder:text-cream-200/55 focus:border-terracotta-300/55 focus:bg-white/15 disabled:opacity-70"
      />
    </form>
  );

  const micButton = (
    <button
      type="button"
      onClick={() => {
        if (!expandedRef.current) expand();
        toggleVoice();
      }}
      disabled={thinking}
      aria-label={listening ? "Stop listening" : "Start voice input"}
      aria-pressed={listening}
      title={
        listening
          ? "Stop listening"
          : voiceEngine === "whisper_local"
            ? "Record a voice note (offline Whisper)"
            : "Talk to Mochi (voice input)"
      }
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-300/60 disabled:opacity-50",
        listening
          ? "pill-listening bg-terracotta-500 text-white"
          : "bg-white/10 text-cream-100 hover:bg-white/20",
      )}
    >
      <Mic className="size-[17px]" strokeWidth={2.2} />
    </button>
  );

  return (
    <div
      className="relative mx-auto select-none overflow-hidden bg-transparent"
      style={{ width: size.width, height: size.height }}
    >
      {!expanded ? (
        <button
          type="button"
          onClick={() => expand()}
          aria-label="Open MochiBar"
          className="glass-pill glass-idle flex h-full w-full items-center justify-center gap-1.5 rounded-full px-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-300/60"
        >
          <Mascot
            state={mascotState}
            size={20}
            animationKey={animationKey}
            className="translate-y-[1px]"
          />
          <span className="text-[10.5px] font-semibold tracking-[0.16em] text-cream-100/90 uppercase">
            MochiBar
          </span>
        </button>
      ) : (
        <div
          className="soft-pop relative"
          style={{ width: PILL.ACTIVE.width, height: size.height }}
        >
          <div className="glass-pill flex h-[50px] w-[372px] items-center gap-1.5 rounded-full px-2">
            {mascotPosition === "left" ? (
              <>
                {mascotButton}
                {inputForm}
                {micButton}
              </>
            ) : (
              <>
                {inputForm}
                {micButton}
                {mascotButton}
              </>
            )}
          </div>

          <AnimatePresence>
            {bubble ? (
              <motion.div
                key="bubble"
                role="status"
                aria-live="polite"
                initial={{ opacity: 0, y: -6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                className="glass-pill absolute top-[56px] left-0 flex h-[76px] w-[372px] items-start gap-2.5 overflow-hidden rounded-[22px] px-3.5 py-2.5"
              >
                <ToneIcon bubble={bubble} />
                <p className="line-clamp-3 text-[12.5px] leading-[1.38] font-medium text-cream-50">
                  {bubble.text}
                </p>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
