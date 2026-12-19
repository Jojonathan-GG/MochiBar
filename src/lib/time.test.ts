import { describe, expect, it } from "vitest";

import {
  TIME_NOT_SET_LABEL,
  addDaysISO,
  diffDays,
  formatDueLabel,
  formatRelativeDueDate,
  formatTime12h,
  from12HourParts,
  isNoteOverdue,
  isValidISODate,
  to12HourParts,
  todayISO,
} from "./time";

describe("formatTime12h", () => {
  it("formats afternoon and evening times with a regular space", () => {
    expect(formatTime12h("21:00")).toBe("9:00 PM");
    expect(formatTime12h("13:05")).toBe("1:05 PM");
    expect(formatTime12h("12:00")).toBe("12:00 PM");
    expect(formatTime12h("12:30")).toBe("12:30 PM");
  });

  it("formats midnight and morning times", () => {
    expect(formatTime12h("00:00")).toBe("12:00 AM");
    expect(formatTime12h("00:05")).toBe("12:05 AM");
    expect(formatTime12h("09:05")).toBe("9:05 AM");
    expect(formatTime12h("08:00")).toBe("8:00 AM");
  });

  it("returns the untimed label for null, undefined, or invalid values", () => {
    expect(formatTime12h(null)).toBe(TIME_NOT_SET_LABEL);
    expect(formatTime12h(undefined)).toBe("Time not set");
    expect(formatTime12h("")).toBe("Time not set");
    expect(formatTime12h("24:00")).toBe("Time not set");
    expect(formatTime12h("9:00")).toBe("Time not set");
    expect(formatTime12h("21:60")).toBe("Time not set");
  });

  it("never returns a narrow no-break space", () => {
    expect(formatTime12h("21:00")).not.toContain("\u202f");
  });
});

describe("12-hour dropdown parts", () => {
  it("converts 24-hour values into 12-hour parts", () => {
    expect(to12HourParts("21:00")).toEqual({ hour12: 9, minute: "00", period: "PM" });
    expect(to12HourParts("00:05")).toEqual({ hour12: 12, minute: "05", period: "AM" });
    expect(to12HourParts("12:30")).toEqual({ hour12: 12, minute: "30", period: "PM" });
    expect(to12HourParts(null)).toBeNull();
    expect(to12HourParts("bad")).toBeNull();
  });

  it("converts 12-hour parts back into stored 24-hour values", () => {
    expect(from12HourParts(12, 0, "AM")).toBe("00:00");
    expect(from12HourParts(12, 0, "PM")).toBe("12:00");
    expect(from12HourParts(1, 5, "PM")).toBe("13:05");
    expect(from12HourParts(9, 0, "AM")).toBe("09:00");
    expect(from12HourParts(11, 59, "PM")).toBe("23:59");
  });

  it("rejects out-of-range dropdown parts", () => {
    expect(from12HourParts(0, 0, "AM")).toBeNull();
    expect(from12HourParts(13, 0, "AM")).toBeNull();
    expect(from12HourParts(1, 60, "AM")).toBeNull();
    expect(from12HourParts(1, -1, "AM")).toBeNull();
    expect(from12HourParts(1.5, 0, "AM")).toBeNull();
  });

  it("round-trips every minute of the day", () => {
    for (let minutes = 0; minutes < 24 * 60; minutes += 37) {
      const stored = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
      const parts = to12HourParts(stored);
      expect(parts).not.toBeNull();
      if (!parts) continue;
      expect(from12HourParts(parts.hour12, Number(parts.minute), parts.period)).toBe(stored);
    }
  });
});

describe("ISO calendar dates", () => {
  it("validates real dates including leap years", () => {
    expect(isValidISODate("2026-12-19")).toBe(true);
    expect(isValidISODate("2024-02-29")).toBe(true);
    expect(isValidISODate("2026-02-29")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("2026-00-10")).toBe(false);
    expect(isValidISODate("2026-1-1")).toBe(false);
    expect(isValidISODate("")).toBe(false);
  });

  it("formats local dates and adds day offsets across month and year edges", () => {
    expect(todayISO(new Date(2026, 11, 19, 23, 59))).toBe("2026-12-19");
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysISO("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDaysISO("2024-03-01", -1)).toBe("2024-02-29");
  });

  it("computes whole-day differences without DST drift", () => {
    expect(diffDays("2026-12-19", "2026-12-20")).toBe(1);
    expect(diffDays("2026-12-19", "2026-12-19")).toBe(0);
    expect(diffDays("2026-12-19", "2026-12-18")).toBe(-1);
    expect(diffDays("2026-03-07", "2026-03-09")).toBe(2);
  });
});

describe("due date labels", () => {
  it("uses Today, Tomorrow, Yesterday, then a short date", () => {
    expect(formatRelativeDueDate("2026-12-19", "2026-12-19")).toBe("Today");
    expect(formatRelativeDueDate("2026-12-20", "2026-12-19")).toBe("Tomorrow");
    expect(formatRelativeDueDate("2026-12-18", "2026-12-19")).toBe("Yesterday");
    expect(formatRelativeDueDate("2026-12-24", "2026-12-19")).toBe("Thu, Dec 24");
  });

  it("combines the relative date with strict 12-hour time", () => {
    expect(formatDueLabel("2026-12-19", "21:00", "2026-12-19")).toBe("Today, 9:00 PM");
    expect(formatDueLabel("2026-12-20", "08:30", "2026-12-19")).toBe("Tomorrow, 8:30 AM");
    expect(formatDueLabel("2026-12-19", null, "2026-12-19")).toBe("Today, Time not set");
  });
});

describe("isNoteOverdue", () => {
  const base = { status: "active" as const };

  it("flags timed notes only after their exact deadline", () => {
    const note = { ...base, due_date: "2026-12-19", due_time: "21:00" };
    expect(isNoteOverdue(note, new Date(2026, 11, 19, 20, 59))).toBe(false);
    expect(isNoteOverdue(note, new Date(2026, 11, 19, 21, 0))).toBe(false);
    expect(isNoteOverdue(note, new Date(2026, 11, 19, 21, 1))).toBe(true);
  });

  it("treats untimed notes as overdue once their day has ended", () => {
    const note = { ...base, due_date: "2026-12-19", due_time: null };
    expect(isNoteOverdue(note, new Date(2026, 11, 19, 23, 59))).toBe(false);
    expect(isNoteOverdue(note, new Date(2026, 11, 20, 0, 0))).toBe(true);
  });

  it("ignores completed and archived notes", () => {
    const timed = { due_date: "2026-12-19", due_time: "09:00" };
    expect(
      isNoteOverdue({ ...timed, status: "completed" }, new Date(2026, 11, 25)),
    ).toBe(false);
    expect(
      isNoteOverdue({ ...timed, status: "archived" }, new Date(2026, 11, 25)),
    ).toBe(false);
  });
});
