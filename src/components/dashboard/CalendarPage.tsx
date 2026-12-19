import { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  TriangleAlert,
} from "lucide-react";

import { MascotArt } from "@/components/MascotArt";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  WEEKDAY_HEADERS,
  buildMonthGrid,
  monthOfISODate,
  monthTitle,
  shiftMonth,
} from "@/lib/calendar";
import { groupNotesByDate } from "@/lib/notes";
import {
  MONTH_NAMES,
  formatISODate,
  formatLongDate,
  formatTime12h,
  isNoteOverdue,
  todayISO,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import type { Note, NoteStatus } from "@/types/notes";

export interface CalendarPageProps {
  notes: Note[];
  loading: boolean;
  onNewForDate: (date: string) => void;
  onEdit: (note: Note) => void;
}

const STATUS_LABELS: Record<NoteStatus, string> = {
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

const DOT_CLASSES: Record<NoteStatus, string> = {
  active: "bg-terracotta-500",
  completed: "bg-sage-500",
  archived: "bg-cocoa-300",
};

function firstOfMonthISO(year: number, monthIndex: number): string {
  return formatISODate(new Date(year, monthIndex, 1, 12));
}

export function CalendarPage({
  notes,
  loading,
  onNewForDate,
  onEdit,
}: CalendarPageProps) {
  const today = todayISO();
  const initial = monthOfISODate(today);
  const [view, setView] = useState<{ year: number; monthIndex: number }>(initial);
  const [selectedDate, setSelectedDate] = useState(today);

  const cells = useMemo(
    () => buildMonthGrid(view.year, view.monthIndex),
    [view.year, view.monthIndex],
  );
  const grouped = useMemo(() => groupNotesByDate(notes), [notes]);
  const selectedNotes = grouped[selectedDate] ?? [];

  const goToMonth = (delta: number) => {
    const next = shiftMonth(view.year, view.monthIndex, delta);
    setView(next);
    const now = new Date();
    if (next.year === now.getFullYear() && next.monthIndex === now.getMonth()) {
      setSelectedDate(todayISO(now));
    } else {
      setSelectedDate(firstOfMonthISO(next.year, next.monthIndex));
    }
  };

  const goToToday = () => {
    const now = new Date();
    setView({ year: now.getFullYear(), monthIndex: now.getMonth() });
    setSelectedDate(todayISO(now));
  };

  const viewHasToday =
    view.year === Number(today.slice(0, 4)) &&
    view.monthIndex === Number(today.slice(5, 7)) - 1;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section className="rounded-3xl border border-white/70 bg-white/60 p-5 shadow-[0_20px_50px_-34px_rgba(74,51,38,0.45)] backdrop-blur-sm">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-sage-100 text-sage-600">
              <CalendarDays className="size-[18px]" />
            </span>
            <h3 className="text-lg font-bold tracking-tight text-cocoa-900">
              {monthTitle(view.year, view.monthIndex, MONTH_NAMES)}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={goToToday}
              disabled={viewHasToday && selectedDate === today}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Previous month"
              onClick={() => goToMonth(-1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="Next month"
              onClick={() => goToMonth(1)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 42 }).map((_, index) => (
              <div
                key={index}
                className="h-[62px] animate-pulse rounded-2xl bg-cream-100/80"
              />
            ))}
          </div>
        ) : (
          <>
            <div className="mb-1.5 grid grid-cols-7 gap-1.5">
              {WEEKDAY_HEADERS.map((label) => (
                <div
                  key={label}
                  className={cn(
                    "pb-1 text-center text-[11px] font-bold tracking-wide uppercase",
                    label === "Sun" || label === "Sat"
                      ? "text-terracotta-500/80"
                      : "text-cocoa-400",
                  )}
                >
                  {label}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {cells.map((cell) => {
                const dayNotes = grouped[cell.date] ?? [];
                const isToday = cell.date === today;
                const isSelected = cell.date === selectedDate;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    onClick={() => {
                      setSelectedDate(cell.date);
                      if (!cell.inMonth) {
                        const parsed = monthOfISODate(cell.date);
                        setView(parsed);
                      }
                    }}
                    aria-label={`${formatLongDate(cell.date)}${dayNotes.length ? `, ${dayNotes.length} note${dayNotes.length === 1 ? "" : "s"}` : ""}`}
                    aria-pressed={isSelected}
                    className={cn(
                      "relative flex h-[62px] flex-col items-stretch rounded-2xl border p-1.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-terracotta-400/50 focus-visible:outline-none",
                      isSelected
                        ? "border-terracotta-400 bg-terracotta-50 shadow-[0_8px_18px_-12px_rgba(167,84,59,0.65)]"
                        : cell.inMonth
                          ? "border-transparent bg-white/55 hover:border-cream-300 hover:bg-white/90"
                          : "border-transparent bg-cream-100/35 text-cocoa-300 hover:bg-white/50",
                    )}
                  >
                    <span className="flex items-center justify-between">
                      <span
                        className={cn(
                          "grid size-6 place-items-center rounded-full text-xs font-semibold",
                          isToday
                            ? "bg-sage-600 text-white shadow-sm"
                            : cell.inMonth
                              ? "text-cocoa-700"
                              : "text-cocoa-300",
                        )}
                      >
                        {cell.day}
                      </span>
                      {dayNotes.length > 0 ? (
                        <span className="rounded-full bg-cream-200/80 px-1.5 text-[10px] leading-4 font-bold text-cocoa-500">
                          {dayNotes.length}
                        </span>
                      ) : null}
                    </span>
                    <span className="mt-auto flex items-center gap-1 pl-1">
                      {dayNotes.slice(0, 3).map((note) => (
                        <span
                          key={note.id}
                          className={cn(
                            "size-1.5 rounded-full",
                            DOT_CLASSES[note.status],
                          )}
                        />
                      ))}
                      {dayNotes.length > 3 ? (
                        <span className="text-[9px] leading-none font-bold text-cocoa-400">
                          +{dayNotes.length - 3}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-cream-200/80 pt-3 text-[11px] font-medium text-cocoa-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-terracotta-500" /> Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-sage-500" /> Completed
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-1.5 rounded-full bg-cocoa-300" /> Archived
              </span>
            </div>
          </>
        )}
      </section>

      <aside className="rounded-3xl border border-white/70 bg-white/60 p-5 shadow-[0_20px_50px_-34px_rgba(74,51,38,0.45)] backdrop-blur-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-cocoa-400 uppercase">
              Selected day
            </p>
            <h3 className="mt-1 text-[15px] leading-snug font-bold text-cocoa-900">
              {formatLongDate(selectedDate)}
            </h3>
            {selectedDate === today ? (
              <Badge tone="active" className="mt-2">
                Today
              </Badge>
            ) : null}
          </div>
        </div>

        <Button
          className="mt-4 w-full"
          size="sm"
          onClick={() => onNewForDate(selectedDate)}
        >
          <Plus className="size-4" />
          Add note for this day
        </Button>

        {selectedNotes.length === 0 ? (
          <div className="mt-5 flex flex-col items-center rounded-2xl border border-dashed border-cream-300 bg-cream-50/60 px-4 py-6 text-center">
            <MascotArt state="SLEEP_HIDDEN" className="size-20 opacity-90" />
            <p className="mt-2 text-xs leading-relaxed font-medium text-cocoa-500">
              Nothing scheduled for this day. A little breathing room!
            </p>
          </div>
        ) : (
          <ul className="mt-4 space-y-2">
            {selectedNotes.map((note) => {
              const overdue = isNoteOverdue(note);
              return (
                <li key={note.id}>
                  <button
                    type="button"
                    onClick={() => onEdit(note)}
                    className={cn(
                      "w-full rounded-2xl border bg-white/70 px-3.5 py-3 text-left transition-all hover:border-cream-300 hover:bg-white focus-visible:ring-2 focus-visible:ring-terracotta-400/50 focus-visible:outline-none",
                      overdue ? "border-red-200/80" : "border-white/80",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[13px] leading-snug font-bold text-cocoa-900">
                        {note.title}
                      </span>
                      <Badge tone={note.status}>{STATUS_LABELS[note.status]}</Badge>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-medium text-cocoa-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3 text-terracotta-500" />
                        {formatTime12h(note.due_time)}
                      </span>
                      {overdue ? (
                        <span className="inline-flex items-center gap-1 text-red-600">
                          <TriangleAlert className="size-3" />
                          Overdue
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-cocoa-500">
                      {note.content}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
