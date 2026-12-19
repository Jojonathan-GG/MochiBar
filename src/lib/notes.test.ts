import { describe, expect, it } from "vitest";

import {
  countByStatus,
  filterNotes,
  groupNotesByDate,
  sortNotesForDisplay,
  statusLabel,
} from "./notes";
import type { Note, NoteStatus } from "@/types/notes";

let sequence = 0;

function note(overrides: Partial<Note> = {}): Note {
  sequence += 1;
  const status: NoteStatus = overrides.status ?? "active";
  return {
    id: overrides.id ?? `note-${sequence}`,
    title: overrides.title ?? `Note ${sequence}`,
    content: overrides.content ?? "Some content",
    due_date: overrides.due_date ?? "2026-12-19",
    due_time: overrides.due_time === undefined ? "09:00" : overrides.due_time,
    status,
    boot_notified_date: null,
    pre_deadline_notified: false,
    created_at: "2026-12-19T00:00:00Z",
    updated_at: "2026-12-19T00:00:00Z",
  };
}

describe("countByStatus", () => {
  it("counts notes in each status bucket", () => {
    const notes = [
      note({ status: "active" }),
      note({ status: "active" }),
      note({ status: "completed" }),
      note({ status: "archived" }),
      note({ status: "archived" }),
      note({ status: "archived" }),
    ];
    expect(countByStatus(notes)).toEqual({ active: 2, completed: 1, archived: 3 });
  });
});

describe("filterNotes", () => {
  const notes = [
    note({ title: "Call Mom", content: "Ask about Sunday lunch", status: "active" }),
    note({ title: "Buy oat milk", content: "The barista edition", status: "completed" }),
    note({ title: "Dentist", content: "Bring insurance card", status: "archived" }),
  ];

  it("filters by status tab", () => {
    expect(filterNotes(notes, "active", "").map((item) => item.title)).toEqual(["Call Mom"]);
    expect(filterNotes(notes, "completed", "").map((item) => item.title)).toEqual([
      "Buy oat milk",
    ]);
    expect(filterNotes(notes, "archived", "").map((item) => item.title)).toEqual([
      "Dentist",
    ]);
    expect(filterNotes(notes, "all", "")).toHaveLength(3);
  });

  it("searches title and content case-insensitively", () => {
    expect(filterNotes(notes, "all", "MOM").map((item) => item.title)).toEqual(["Call Mom"]);
    expect(filterNotes(notes, "all", "insurance").map((item) => item.title)).toEqual([
      "Dentist",
    ]);
    expect(filterNotes(notes, "active", "insurance")).toHaveLength(0);
    expect(filterNotes(notes, "all", "   ")).toHaveLength(3);
  });
});

describe("sortNotesForDisplay", () => {
  it("orders active first, then completed, then archived", () => {
    const notes = [
      note({ title: "Archived", status: "archived", due_date: "2026-12-01" }),
      note({ title: "Completed", status: "completed", due_date: "2026-12-01" }),
      note({ title: "Active", status: "active", due_date: "2026-12-31" }),
    ];
    expect(sortNotesForDisplay(notes).map((item) => item.title)).toEqual([
      "Active",
      "Completed",
      "Archived",
    ]);
  });

  it("orders by due date, then time, placing untimed notes last within a day", () => {
    const notes = [
      note({ title: "Later day", due_date: "2026-12-21", due_time: "08:00" }),
      note({ title: "Untimed", due_date: "2026-12-19", due_time: null }),
      note({ title: "Evening", due_date: "2026-12-19", due_time: "21:00" }),
      note({ title: "Morning", due_date: "2026-12-19", due_time: "08:30" }),
      note({ title: "Earlier day", due_date: "2026-12-18", due_time: "23:00" }),
    ];
    expect(sortNotesForDisplay(notes).map((item) => item.title)).toEqual([
      "Earlier day",
      "Morning",
      "Evening",
      "Untimed",
      "Later day",
    ]);
  });

  it("breaks schedule ties alphabetically and does not mutate the input", () => {
    const notes = [
      note({ title: "Zebra", due_date: "2026-12-19", due_time: "09:00" }),
      note({ title: "Apple", due_date: "2026-12-19", due_time: "09:00" }),
    ];
    const original = notes.map((item) => item.title);
    expect(sortNotesForDisplay(notes).map((item) => item.title)).toEqual(["Apple", "Zebra"]);
    expect(notes.map((item) => item.title)).toEqual(original);
  });
});

describe("groupNotesByDate", () => {
  it("groups notes by their due date in chronological order", () => {
    const notes = [
      note({ title: "Late", due_date: "2026-12-20", due_time: "18:00" }),
      note({ title: "Early", due_date: "2026-12-20", due_time: "08:00" }),
      note({ title: "Other day", due_date: "2026-12-19", due_time: "12:00" }),
    ];
    const grouped = groupNotesByDate(notes);
    expect(Object.keys(grouped).sort()).toEqual(["2026-12-19", "2026-12-20"]);
    expect(grouped["2026-12-20"].map((item) => item.title)).toEqual(["Early", "Late"]);
  });
});

describe("statusLabel", () => {
  it("returns English labels", () => {
    expect(statusLabel("active")).toBe("Active");
    expect(statusLabel("completed")).toBe("Completed");
    expect(statusLabel("archived")).toBe("Archived");
  });
});
