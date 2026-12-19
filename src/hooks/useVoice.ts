import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/tauri";
import type { VoiceEngine } from "@/types/notes";

interface UseVoiceOptions {
  engine: VoiceEngine;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onListeningChange?: (listening: boolean) => void;
}

export interface UseVoiceResult {
  listening: boolean;
  /** Live interim transcript ("Listening…" / partial words / "Transcribing…"). */
  interim: string;
  start: () => void;
  stop: () => void;
  toggle: () => void;
}

const MAX_RECORDING_MS = 30_000;
const TARGET_SAMPLE_RATE = 16_000;

function voiceErrorMessage(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access was blocked. Allow microphone permission and try again.";
    case "no-speech":
      return "I didn't catch that. Tap the mic and try again.";
    case "audio-capture":
      return "No microphone was found. Check your audio input device.";
    case "network":
      return "Speech recognition needs an internet connection. You can also try the offline Whisper engine in Settings.";
    default:
      return `Voice input hit a snag (${code}). Please try again.`;
  }
}

function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Something went wrong with voice input. Please try again.";
}

/** Decodes a recorded clip, mixes to mono, and resamples to 16 kHz for Whisper. */
async function blobTo16kMono(blob: Blob): Promise<Float32Array> {
  const AudioCtor = window.AudioContext ?? window.webkitAudioContext;
  if (!AudioCtor) throw new Error("Audio decoding is not available on this system.");
  const context = new AudioCtor();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await context.decodeAudioData(arrayBuffer.slice(0));
    const length = Math.max(1, Math.ceil(decoded.duration * TARGET_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, length, TARGET_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0).slice();
  } finally {
    await context.close().catch(() => undefined);
  }
}

interface ActiveRecording {
  recorder: MediaRecorder;
  stream: MediaStream;
  timer: number;
}

/**
 * Dual-mode voice input:
 * - `web_speech`: instant browser SpeechRecognition (online)
 * - `whisper_local`: records a clip and sends 16 kHz mono samples to Rust/whisper.cpp
 */
export function useVoice({
  engine,
  onFinal,
  onError,
  onListeningChange,
}: UseVoiceOptions): UseVoiceResult {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");

  const callbacksRef = useRef({ onFinal, onError, onListeningChange });
  callbacksRef.current = { onFinal, onError, onListeningChange };
  const engineRef = useRef(engine);
  engineRef.current = engine;

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const recorderRef = useRef<ActiveRecording | null>(null);
  const mountedRef = useRef(true);

  const emitListening = useCallback((value: boolean) => {
    if (!mountedRef.current) return;
    setListening(value);
    callbacksRef.current.onListeningChange?.(value);
  }, []);

  const stopRecognition = useCallback(() => {
    const recognition = recognitionRef.current;
    if (!recognition) return;
    try {
      recognition.stop();
    } catch {
      /* already stopped */
    }
  }, []);

  const stopRecorder = useCallback(() => {
    const active = recorderRef.current;
    if (!active) return;
    window.clearTimeout(active.timer);
    recorderRef.current = null;
    if (active.recorder.state !== "inactive") {
      try {
        active.recorder.stop();
      } catch {
        active.stream.getTracks().forEach((track) => track.stop());
      }
    }
  }, []);

  const stop = useCallback(() => {
    stopRecognition();
    stopRecorder();
  }, [stopRecognition, stopRecorder]);

  const transcribeRecording = useCallback(async (blob: Blob) => {
    try {
      if (mountedRef.current) setInterim("Transcribing…");
      const samples = await blobTo16kMono(blob);
      if (samples.length === 0) throw new Error("No audio was captured.");
      const text = await api.transcribeAudio(Array.from(samples));
      const trimmed = text.trim();
      if (trimmed) {
        callbacksRef.current.onFinal(trimmed);
      } else {
        callbacksRef.current.onError(
          "I couldn't make out any speech. Try again a little closer to the mic.",
        );
      }
    } catch (error) {
      callbacksRef.current.onError(errorMessage(error));
    } finally {
      if (mountedRef.current) setInterim("");
    }
  }, []);

  const startWebSpeech = useCallback(() => {
    const RecognitionCtor = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!RecognitionCtor) {
      callbacksRef.current.onError(
        "Voice input isn't supported by this system's web engine. Try the offline Whisper engine in Settings.",
      );
      return;
    }
    if (recognitionRef.current) return;

    const recognition = new RecognitionCtor();
    recognition.lang = "en-US";
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => emitListening(true);

    recognition.onresult = (event) => {
      let finalText = "";
      let draft = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) finalText += transcript;
        else draft += transcript;
      }
      if (mountedRef.current) setInterim(draft.trim());
      const cleaned = finalText.trim();
      if (cleaned) callbacksRef.current.onFinal(cleaned);
    };

    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      callbacksRef.current.onError(voiceErrorMessage(event.error));
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      if (mountedRef.current) setInterim("");
      emitListening(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      callbacksRef.current.onError("Voice input is already starting. Give it a second and try again.");
    }
  }, [emitListening]);

  const startWhisper = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      callbacksRef.current.onError("Microphone recording isn't available on this system.");
      return;
    }
    if (recorderRef.current) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      let timer = 0;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };

      recorder.onerror = () => {
        callbacksRef.current.onError("Something went wrong while recording. Please try again.");
      };

      recorder.onstop = () => {
        window.clearTimeout(timer);
        stream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        emitListening(false);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size > 0) {
          void transcribeRecording(blob);
        } else if (mountedRef.current) {
          setInterim("");
        }
      };

      timer = window.setTimeout(() => {
        if (recorder.state !== "inactive") recorder.stop();
      }, MAX_RECORDING_MS);

      recorderRef.current = { recorder, stream, timer };
      recorder.start();
      emitListening(true);
      setInterim("Listening…");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        callbacksRef.current.onError(
          "Microphone access was blocked. Allow microphone permission and try again.",
        );
      } else if (name === "NotFoundError") {
        callbacksRef.current.onError("No microphone was found. Check your audio input device.");
      } else {
        callbacksRef.current.onError(
          "Could not start the microphone. Check your audio input device and try again.",
        );
      }
    }
  }, [emitListening, transcribeRecording]);

  const start = useCallback(() => {
    if (engineRef.current === "whisper_local") {
      void startWhisper();
    } else {
      startWebSpeech();
    }
  }, [startWebSpeech, startWhisper]);

  const toggle = useCallback(() => {
    if (recognitionRef.current || recorderRef.current) stop();
    else start();
  }, [start, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        try {
          recognition.abort();
        } catch {
          /* already stopped */
        }
      }
      const active = recorderRef.current;
      recorderRef.current = null;
      if (active) {
        window.clearTimeout(active.timer);
        try {
          if (active.recorder.state !== "inactive") active.recorder.stop();
        } catch {
          /* ignore */
        }
        active.stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return { listening, interim, start, stop, toggle };
}
