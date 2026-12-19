import type { Note, NoteStatus } from "@/types/notes";

export type NoteFilter = "all" | "active" | "completed" | "archived";

export const NOTE_FILTERS: readonly { value: NoteFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export function countByStatus(notes: Note[]): Record<NoteStatus, number> {
  const counts: Record<NoteStatus, number> = { active: 0, completed: 0, archived: 0 };
  for (const note of notes) {
    if (note.status in counts) counts[note.status] += 1;
  }
  return counts;
}

/** Filters notes by status tab and a case-insensitive search across title + content. */
export function filterNotes(notes: Note[], filter: NoteFilter, query: string): Note[] {
  const needle = query.trim().toLowerCase();
  return notes.filter((note) => {
    if (filter !== "all" && note.status !== filter) return false;
    if (!needle) return true;
    return (
      note.title.toLowerCase().includes(needle) ||
      note.content.toLowerCase().includes(needle)
    );
  });
}

function statusRank(status: NoteStatus): number {
  if (status === "active") return 0;
  if (status === "completed") return 1;
  return 2;
}

function compareSchedule(a: Note, b: Note): number {
  if (a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1;
  if (a.due_time === b.due_time) return 0;
  if (a.due_time === null) return 1; // untimed notes sit after timed notes that day
  if (b.due_time === null) return -1;
  return a.due_time < b.due_time ? -1 : 1;
}

/**
 * Display order: active notes first (earliest deadline first, timed before untimed),
 * then completed, then archived. Each group is chronological by schedule.
 */
export function sortNotesForDisplay(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => {
    const rank = statusRank(a.status) - statusRank(b.status);
    if (rank !== 0) return rank;
    const schedule = compareSchedule(a, b);
    if (schedule !== 0) return schedule;
    return a.title.localeCompare(b.title, "en");
  });
}

/** Groups notes by `due_date`, keeping chronological order inside each day. */
export function groupNotesByDate(notes: Note[]): Record<string, Note[]> {
  const grouped: Record<string, Note[]> = {};
  for (const note of sortNotesForDisplay(notes)) {
    (grouped[note.due_date] ??= []).push(note);
  }
  return grouped;
}

export function statusLabel(status: NoteStatus): string {
  switch (status) {
    case "active":
      return "Active";
    case "completed":
      return "Completed";
    case "archived":
      return "Archived";
  }
}
