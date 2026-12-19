import { useMemo, useState, type ReactNode } from "react";
import {
  Archive,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  TriangleAlert,
} from "lucide-react";

import { MascotArt } from "@/components/MascotArt";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  NOTE_FILTERS,
  countByStatus,
  filterNotes,
  sortNotesForDisplay,
  type NoteFilter,
} from "@/lib/notes";
import {
  formatDueLabel,
  formatRelativeDueDate,
  isNoteOverdue,
  todayISO,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Note, NoteStatus } from "@/types/notes";

export interface NotesPageProps {
  notes: Note[];
  loading: boolean;
  onNew: () => void;
  onEdit: (note: Note) => void;
  onSetStatus: (note: Note, status: NoteStatus) => Promise<void> | void;
  onDelete: (note: Note) => Promise<void> | void;
}

function statusTone(status: NoteStatus): "active" | "completed" | "archived" {
  return status;
}

const STATUS_LABELS: Record<NoteStatus, string> = {
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

function StatCard({
  label,
  value,
  icon,
  accent,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  accent: string;
}) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-white/70 bg-white/60 px-3.5 py-3 shadow-[0_12px_30px_-22px_rgba(74,51,38,0.4)] backdrop-blur-sm">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", accent)}>
        {icon}
      </span>
      <div className="min-w-0">
        <div className="text-xl leading-none font-bold text-cocoa-900">{value}</div>
        <div className="mt-1 truncate text-[11px] font-semibold tracking-wide text-cocoa-400 uppercase">
          {label}
        </div>
      </div>
    </div>
  );
}

export function NotesPage({
  notes,
  loading,
  onNew,
  onEdit,
  onSetStatus,
  onDelete,
}: NotesPageProps) {
  const [filter, setFilter] = useState<NoteFilter>("all");
  const [query, setQuery] = useState("");

  const today = todayISO();
  const counts = useMemo(() => countByStatus(notes), [notes]);
  const visibleNotes = useMemo(
    () => sortNotesForDisplay(filterNotes(notes, filter, query)),
    [notes, filter, query],
  );
  const dueToday = useMemo(
    () =>
      notes.filter(
        (note) =>
          note.status === "active" &&
          note.due_date === today &&
          !isNoteOverdue(note),
      ).length,
    [notes, today],
  );
  const overdue = useMemo(
    () => notes.filter((note) => isNoteOverdue(note)).length,
    [notes],
  );

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={index}
              className="h-[66px] animate-pulse rounded-2xl border border-white/70 bg-white/50"
            />
          ))}
        </div>
        <div className="h-10 w-full animate-pulse rounded-full bg-white/50" />
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div
              key={index}
              className="h-28 animate-pulse rounded-3xl border border-white/70 bg-white/50"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Active"
          value={counts.active}
          accent="bg-sage-100 text-sage-600"
          icon={<StickyNote className="size-[18px]" />}
        />
        <StatCard
          label="Due today"
          value={dueToday}
          accent="bg-terracotta-100 text-terracotta-600"
          icon={<Clock className="size-[18px]" />}
        />
        <StatCard
          label="Overdue"
          value={overdue}
          accent="bg-red-50 text-red-500"
          icon={<TriangleAlert className="size-[18px]" />}
        />
        <StatCard
          label="Completed"
          value={counts.completed}
          accent="bg-peach-100 text-cocoa-600"
          icon={<CheckCircle2 className="size-[18px]" />}
        />
      </div>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-cocoa-400" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search notes…"
            aria-label="Search notes"
            className="rounded-full bg-white/75 pl-10"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter notes">
          {NOTE_FILTERS.map((item) => {
            const active = filter === item.value;
            const count = item.value === "all" ? notes.length : counts[item.value];
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(item.value)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all focus-visible:ring-2 focus-visible:ring-terracotta-400/50 focus-visible:outline-none",
                  active
                    ? "border-terracotta-300 bg-terracotta-500 text-white shadow-sm shadow-terracotta-700/20"
                    : "border-white/70 bg-white/55 text-cocoa-600 hover:bg-white/85 hover:text-cocoa-900",
                )}
              >
                {item.label}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] leading-none",
                    active ? "bg-white/20 text-white" : "bg-cream-200/80 text-cocoa-500",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {notes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-cream-300 bg-white/45 px-6 py-14 text-center">
          <div className="grid size-32 place-items-center rounded-full bg-gradient-to-b from-cream-100 to-peach-100 shadow-inner">
            <MascotArt state="IDLE" className="size-24" />
          </div>
          <h3 className="mt-5 text-lg font-bold text-cocoa-900">
            Mochi is ready for the first note
          </h3>
          <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-cocoa-500">
            Capture a thought, a to-do, or a little reminder. You can type here, or
            ask Mochi right from the pill with{" "}
            <kbd className="rounded-md border border-cream-300 bg-cream-100 px-1.5 py-0.5 font-sans text-[11px] font-semibold text-cocoa-600">
              Alt + Space
            </kbd>
            .
          </p>
          <Button className="mt-5" onClick={onNew}>
            <Plus className="size-4" />
            New note
          </Button>
        </div>
      ) : visibleNotes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-cream-300 bg-white/45 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-cocoa-700">No notes match this view.</p>
          <p className="mt-1 text-xs text-cocoa-500">
            Try another filter or clear your search.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              setFilter("all");
              setQuery("");
            }}
          >
            Show all notes
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {visibleNotes.map((note) => {
            const noteOverdue = isNoteOverdue(note);
            return (
              <li key={note.id}>
                <article
                  className={cn(
                    "group rounded-3xl border bg-white/65 p-5 shadow-[0_16px_36px_-28px_rgba(74,51,38,0.45)] backdrop-blur-sm transition-all hover:bg-white/80",
                    noteOverdue
                      ? "border-red-200/80"
                      : "border-white/70 hover:border-cream-300",
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[15px] leading-snug font-bold text-cocoa-900">
                          {note.title}
                        </h3>
                        <Badge tone={statusTone(note.status)}>
                          {STATUS_LABELS[note.status]}
                        </Badge>
                        {noteOverdue ? (
                          <Badge tone="overdue">
                            <TriangleAlert className="size-3" />
                            Overdue
                          </Badge>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-cocoa-500">
                        <span className="inline-flex items-center gap-1.5">
                          <Clock className="size-3.5 text-terracotta-500" />
                          {formatDueLabel(note.due_date, note.due_time, today)}
                        </span>
                        <span className="text-cream-400">·</span>
                        <span className="text-cocoa-400">
                          {formatRelativeDueDate(note.due_date, today)}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-sm leading-relaxed text-cocoa-600 whitespace-pre-line">
                        {note.content}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 self-end sm:self-start">
                      {note.status === "active" ? (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-sage-600 hover:bg-sage-100 hover:text-sage-700"
                          title="Mark as completed"
                          aria-label={`Mark “${note.title}” as completed`}
                          onClick={() => void onSetStatus(note, "completed")}
                        >
                          <Check className="size-4" />
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-cocoa-500 hover:bg-cream-200 hover:text-cocoa-800"
                          title="Reopen note"
                          aria-label={`Reopen “${note.title}”`}
                          onClick={() => void onSetStatus(note, "active")}
                        >
                          <RotateCcw className="size-4" />
                        </Button>
                      )}
                      {note.status !== "archived" ? (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-cocoa-500 hover:bg-cream-200 hover:text-cocoa-800"
                          title="Archive note"
                          aria-label={`Archive “${note.title}”`}
                          onClick={() => void onSetStatus(note, "archived")}
                        >
                          <Archive className="size-4" />
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-cocoa-500 hover:bg-cream-200 hover:text-cocoa-800"
                        title="Edit note"
                        aria-label={`Edit “${note.title}”`}
                        onClick={() => onEdit(note)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        variant="ghost-danger"
                        size="icon-sm"
                        title="Delete note"
                        aria-label={`Delete “${note.title}”`}
                        onClick={() => {
                          if (window.confirm(`Delete “${note.title}”? This cannot be undone.`)) {
                            void onDelete(note);
                          }
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
