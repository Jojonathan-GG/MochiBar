import type { Note } from "@/types/notes";

/**
 * Date & time helpers.
 *
 * Contract: times are STORED as 24-hour `HH:mm` and always DISPLAYED in English
 * 12-hour AM/PM format. Untimed notes (`null`) display as "Time not set".
 * Everything here is pure and timezone-independent (local calendar dates only).
 */

export const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const TIME_NOT_SET_LABEL = "Time not set";

const TIME_24_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export interface Time24Parts {
  hour: number;
  minute: number;
}

export interface Time12Parts {
  hour12: number;
  minute: string;
  period: "AM" | "PM";
}

export function parseTime24(value: string): Time24Parts | null {
  const match = TIME_24_RE.exec(value.trim());
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/** Converts stored 24-hour `HH:mm` into 12-hour dropdown parts (hour 1–12, minute "00"–"59"). */
export function to12HourParts(value: string | null | undefined): Time12Parts | null {
  if (!value) return null;
  const parsed = parseTime24(value);
  if (!parsed) return null;
  return {
    hour12: parsed.hour % 12 === 0 ? 12 : parsed.hour % 12,
    minute: pad2(parsed.minute),
    period: parsed.hour >= 12 ? "PM" : "AM",
  };
}

/** Converts 12-hour dropdown parts back to stored 24-hour `HH:mm`. Returns null for invalid input. */
export function from12HourParts(
  hour12: number,
  minute: number,
  period: "AM" | "PM",
): string | null {
  if (!Number.isInteger(hour12) || hour12 < 1 || hour12 > 12) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return null;
  if (period !== "AM" && period !== "PM") return null;
  let hour24 = hour12 % 12;
  if (period === "PM") hour24 += 12;
  return `${pad2(hour24)}:${pad2(minute)}`;
}

/**
 * Strict 12-hour English time: `"21:00"` → `"9:00 PM"`, `"00:05"` → `"12:05 AM"`.
 * Null/undefined/invalid values render as `"Time not set"`.
 */
export function formatTime12h(value: string | null | undefined): string {
  const parsed = value ? parseTime24(value) : null;
  if (!parsed) return TIME_NOT_SET_LABEL;
  const hour12 = parsed.hour % 12 === 0 ? 12 : parsed.hour % 12;
  const period = parsed.hour >= 12 ? "PM" : "AM";
  return `${hour12}:${pad2(parsed.minute)} ${period}`;
}

export function isValidISODate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day, 12);
  return (
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  );
}

/** Parses `YYYY-MM-DD` as local noon (avoids DST edge cases). Returns null if invalid. */
export function parseISODate(value: string): Date | null {
  if (!isValidISODate(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

/** Formats a Date's local calendar day as `YYYY-MM-DD`. */
export function formatISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayISO(now: Date = new Date()): string {
  return formatISODate(now);
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  date.setDate(date.getDate() + days);
  return formatISODate(date);
}

/** Whole-day difference `to - from` using calendar dates (DST-safe). */
export function diffDays(fromISO: string, toISO: string): number {
  const from = parseISODate(fromISO);
  const to = parseISODate(toISO);
  if (!from || !to) return 0;
  const fromUtc = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const toUtc = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((toUtc - fromUtc) / 86_400_000);
}

/** e.g. `"Sat, Dec 19"`. */
export function formatShortDate(iso: string): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  return `${WEEKDAY_NAMES[date.getDay()].slice(0, 3)}, ${MONTH_NAMES[date.getMonth()].slice(0, 3)} ${date.getDate()}`;
}

/** e.g. `"Saturday, December 19, 2026"`. */
export function formatLongDate(iso: string): string {
  const date = parseISODate(iso);
  if (!date) return iso;
  return `${WEEKDAY_NAMES[date.getDay()]}, ${MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** `Today`, `Tomorrow`, `Yesterday`, or a short date relative to `today`. */
export function formatRelativeDueDate(iso: string, today: string = todayISO()): string {
  if (!isValidISODate(iso) || !isValidISODate(today)) return iso;
  const difference = diffDays(today, iso);
  if (difference === 0) return "Today";
  if (difference === 1) return "Tomorrow";
  if (difference === -1) return "Yesterday";
  return formatShortDate(iso);
}

/** e.g. `"Today, 9:00 PM"` or `"Tomorrow, Time not set"`. */
export function formatDueLabel(
  dueDate: string,
  dueTime: string | null | undefined,
  today: string = todayISO(),
): string {
  return `${formatRelativeDueDate(dueDate, today)}, ${formatTime12h(dueTime)}`;
}

/** Combines a local ISO date and 24h time into a local Date (for overdue checks). */
export function dueDateTime(dueDate: string, dueTime: string): Date | null {
  const date = parseISODate(dueDate);
  const time = parseTime24(dueTime);
  if (!date || !time) return null;
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    time.hour,
    time.minute,
    0,
    0,
  );
}

/** Active note whose deadline has passed. Untimed notes become overdue after their day ends. */
export function isNoteOverdue(
  note: Pick<Note, "due_date" | "due_time" | "status">,
  now: Date = new Date(),
): boolean {
  if (note.status !== "active") return false;
  if (!isValidISODate(note.due_date)) return false;
  if (note.due_time) {
    const deadline = dueDateTime(note.due_date, note.due_time);
    return deadline ? now.getTime() > deadline.getTime() : false;
  }
  return note.due_date < todayISO(now);
}
