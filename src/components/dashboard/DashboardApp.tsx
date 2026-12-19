import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Info,
  Plus,
  Settings,
  StickyNote,
} from "lucide-react";

import { MascotArt } from "@/components/MascotArt";
import { CalendarPage } from "@/components/dashboard/CalendarPage";
import { NoteEditorDialog } from "@/components/dashboard/NoteEditorDialog";
import { NotesPage } from "@/components/dashboard/NotesPage";
import { SettingsPage } from "@/components/dashboard/SettingsPage";
import { Button } from "@/components/ui/button";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import type { NoteInput } from "@/lib/schemas";
import { EVENTS, api, isTauri, onEvent } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import type { Note, NoteStatus, SettingsMap } from "@/types/notes";

type Page = "notes" | "calendar" | "settings";

interface EditorState {
  open: boolean;
  note: Note | null;
  date?: string;
}

interface ToastState {
  id: number;
  tone: "success" | "error" | "info";
  text: string;
}

const PAGE_META: Record<Page, { title: string; subtitle: string }> = {
  notes: {
    title: "Notes",
    subtitle: "Everything Mochi is keeping for you, in one calm place.",
  },
  calendar: {
    title: "Calendar",
    subtitle: "See your schedule at a glance and plan gently ahead.",
  },
  settings: {
    title: "Settings",
    subtitle: "Tune how Mochi thinks, listens, and reminds you.",
  },
};

const NAV_ITEMS: { id: Page; label: string; icon: typeof StickyNote }[] = [
  { id: "notes", label: "Notes", icon: StickyNote },
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "settings", label: "Settings", icon: Settings },
];

function errorText(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return "Something went wrong. Please try again.";
}

export function DashboardApp() {
  const [page, setPage] = useState<Page>("notes");
  const [notes, setNotes] = useState<Note[]>([]);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsMap>({ ...DEFAULT_SETTINGS });
  const [keyStatus, setKeyStatus] = useState<Record<string, boolean>>({});
  const [editor, setEditor] = useState<EditorState>({ open: false, note: null });
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const toastSeq = useRef(0);

  const notify = useCallback(
    (text: string, tone: ToastState["tone"] = "success") => {
      toastSeq.current += 1;
      setToast({ id: toastSeq.current, tone, text });
      if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 4200);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (toastTimer.current !== undefined) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const refreshNotes = useCallback(async () => {
    try {
      const data = await api.listNotes();
      setNotes(data);
      setNotesError(null);
    } catch (error) {
      setNotesError(errorText(error));
    } finally {
      setNotesLoading(false);
    }
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await api.getSettings();
      setSettings({ ...DEFAULT_SETTINGS, ...data });
    } catch {
      // Keep the current settings if they cannot be read right now.
    }
  }, []);

  const refreshKeys = useCallback(async () => {
    try {
      const data = await api.getApiKeyStatus();
      setKeyStatus(data);
    } catch {
      // Keyring may be unavailable (e.g. locked session); status stays unknown.
    }
  }, []);

  useEffect(() => {
    if (!isTauri()) {
      setNotesLoading(false);
      return;
    }
    void Promise.all([refreshNotes(), refreshSettings(), refreshKeys()]);
    const offs = [
      onEvent(EVENTS.NOTES_CHANGED, () => {
        void refreshNotes();
      }),
      onEvent(EVENTS.SETTINGS_CHANGED, () => {
        void refreshSettings();
      }),
      onEvent(EVENTS.KEYS_CHANGED, () => {
        void refreshKeys();
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [refreshNotes, refreshSettings, refreshKeys]);

  const openNew = useCallback((date?: string) => {
    setEditor({ open: true, note: null, date });
  }, []);

  const openEdit = useCallback((note: Note) => {
    setEditor({ open: true, note, date: note.due_date });
  }, []);

  const handleSetStatus = useCallback(
    async (note: Note, status: NoteStatus) => {
      try {
        const updated = await api.setNoteStatus(note.id, status);
        setNotes((previous) =>
          previous.map((item) => (item.id === updated.id ? updated : item)),
        );
        notify(
          status === "completed"
            ? "Nice work — note completed."
            : status === "archived"
              ? "Note archived."
              : "Note reopened.",
          "success",
        );
      } catch (error) {
        notify(errorText(error), "error");
      }
    },
    [notify],
  );

  const handleDelete = useCallback(
    async (note: Note) => {
      try {
        await api.deleteNote(note.id);
        setNotes((previous) => previous.filter((item) => item.id !== note.id));
        notify("Note deleted.", "info");
      } catch (error) {
        notify(errorText(error), "error");
      }
    },
    [notify],
  );

  const handleSaveNote = useCallback(
    async (input: NoteInput, noteId?: string) => {
      if (noteId) {
        const updated = await api.updateNote({ id: noteId, ...input });
        setNotes((previous) =>
          previous.map((item) => (item.id === updated.id ? updated : item)),
        );
        notify("Note updated.", "success");
      } else {
        const created = await api.createNote(input);
        setNotes((previous) => [...previous, created]);
        notify("Note saved — Mochi will remember.", "success");
      }
    },
    [notify],
  );

  const handleUpdateSetting = useCallback(async (key: string, value: string) => {
    const saved = await api.setSetting(key, value);
    setSettings((previous) => ({ ...previous, [key]: saved }));
  }, []);

  const sidebarCounts = useMemo(() => {
    let active = 0;
    for (const note of notes) {
      if (note.status === "active") active += 1;
    }
    return { active };
  }, [notes]);

  const meta = PAGE_META[page];

  return (
    <>
      <div className="dashboard-surface flex h-screen w-screen overflow-hidden text-cocoa-800">
        {/* Sidebar */}
        <aside className="flex w-[252px] shrink-0 flex-col border-r border-white/70 bg-white/35 px-5 py-6 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-1">
            <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-terracotta-100 to-peach-100 shadow-inner ring-1 ring-white/70">
              <MascotArt state="IDLE" className="size-10" />
            </div>
            <div className="min-w-0">
              <div className="text-lg leading-none font-extrabold tracking-tight text-cocoa-900">
                MochiBar
              </div>
              <div className="mt-1.5 text-[11px] font-medium text-cocoa-500">
                Cozy notes, gently kept
              </div>
            </div>
          </div>

          <nav className="mt-8 space-y-1.5" aria-label="Main navigation">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = page === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => setPage(id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-all focus-visible:ring-2 focus-visible:ring-terracotta-400/50 focus-visible:outline-none",
                    active
                      ? "bg-white/85 text-cocoa-900 shadow-[0_10px_24px_-18px_rgba(74,51,38,0.55)] ring-1 ring-cream-200"
                      : "text-cocoa-500 hover:bg-white/55 hover:text-cocoa-800",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-xl transition-colors",
                      active
                        ? "bg-terracotta-100 text-terracotta-600"
                        : "bg-cream-100/80 text-cocoa-400",
                    )}
                  >
                    <Icon className="size-4" />
                  </span>
                  <span className="flex-1 text-left">{label}</span>
                  {id === "notes" && sidebarCounts.active > 0 ? (
                    <span className="rounded-full bg-terracotta-100 px-2 py-0.5 text-[10px] font-bold text-terracotta-700">
                      {sidebarCounts.active}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto space-y-3">
            <div className="rounded-3xl border border-white/70 bg-gradient-to-b from-white/75 to-cream-100/60 p-4 text-center shadow-[0_16px_36px_-28px_rgba(74,51,38,0.5)]">
              <MascotArt state="REMINDER_RING" className="mx-auto size-20" />
              <p className="mt-1 text-xs leading-relaxed font-semibold text-cocoa-700">
                A little nudge, right on time.
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-cocoa-500">
                Notes stay on this device. Mochi rings right in your pill when
                something is coming up.
              </p>
            </div>
            <div className="flex items-center justify-between px-1 text-[11px] font-medium text-cocoa-400">
              <span className="inline-flex items-center gap-1.5">
                <kbd className="rounded-md border border-cream-300 bg-white/80 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-cocoa-600">
                  Alt + Space
                </kbd>
                pill
              </span>
              <span>v0.1.0</span>
            </div>
          </div>
        </aside>

        {/* Main */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-4 px-8 pt-7 pb-5">
            <div className="min-w-0">
              <h1 className="text-[26px] leading-none font-extrabold tracking-tight text-cocoa-900">
                {meta.title}
              </h1>
              <p className="mt-2.5 text-sm text-cocoa-500">{meta.subtitle}</p>
            </div>
            <Button onClick={() => openNew()} className="shrink-0">
              <Plus className="size-4" />
              New note
            </Button>
          </header>

          <div className="soft-scroll min-h-0 flex-1 overflow-y-auto px-8 pb-10">
            <div className="mx-auto w-full max-w-[1080px]">
              {notesError ? (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-xs font-medium text-red-700">
                  <span className="flex min-w-0 items-start gap-2">
                    <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
                    <span className="break-words">
                      Couldn't load notes: {notesError}
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setNotesLoading(true);
                      void refreshNotes();
                    }}
                  >
                    Retry
                  </Button>
                </div>
              ) : null}

              {page === "notes" ? (
                <NotesPage
                  notes={notes}
                  loading={notesLoading}
                  onNew={() => openNew()}
                  onEdit={openEdit}
                  onSetStatus={handleSetStatus}
                  onDelete={handleDelete}
                />
              ) : page === "calendar" ? (
                <CalendarPage
                  notes={notes}
                  loading={notesLoading}
                  onNewForDate={(date) => openNew(date)}
                  onEdit={openEdit}
                />
              ) : (
                <div className="max-w-[840px]">
                  <SettingsPage
                    settings={settings}
                    keyStatus={keyStatus}
                    onUpdateSetting={handleUpdateSetting}
                    onKeysChanged={refreshKeys}
                  />
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      <NoteEditorDialog
        open={editor.open}
        onOpenChange={(open) => setEditor((previous) => ({ ...previous, open }))}
        note={editor.note}
        defaultDate={editor.date}
        onSave={handleSaveNote}
      />

      <AnimatePresence>
        {toast ? (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className={cn(
              "fixed right-6 bottom-6 z-[80] flex max-w-sm items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs leading-relaxed font-semibold shadow-xl shadow-cocoa-900/15 backdrop-blur-md",
              toast.tone === "error"
                ? "border-red-200 bg-red-50/95 text-red-700"
                : toast.tone === "info"
                  ? "border-cream-300 bg-cream-50/95 text-cocoa-700"
                  : "border-sage-200 bg-sage-50/95 text-sage-700",
            )}
          >
            {toast.tone === "error" ? (
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
            ) : toast.tone === "info" ? (
              <Info className="mt-0.5 size-4 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
            )}
            <span className="min-w-0 break-words">{toast.text}</span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
