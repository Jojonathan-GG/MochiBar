import {
  formatISODate,
  isValidISODate,
  parseISODate,
} from "./time";

export interface CalendarCell {
  /** ISO date `YYYY-MM-DD`. */
  date: string;
  day: number;
  inMonth: boolean;
}

export const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * Builds a fixed 6-week (42-cell) month grid starting on Sunday, matching the
 * English (US) calendar convention used throughout the UI.
 */
export function buildMonthGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1, 12);
  const start = new Date(year, monthIndex, 1 - firstOfMonth.getDay(), 12);
  const cells: CalendarCell[] = [];
  for (let index = 0; index < 42; index += 1) {
    const date = new Date(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + index,
      12,
    );
    cells.push({
      date: formatISODate(date),
      day: date.getDate(),
      inMonth: date.getMonth() === monthIndex,
    });
  }
  return cells;
}

export function shiftMonth(
  year: number,
  monthIndex: number,
  delta: number,
): { year: number; monthIndex: number } {
  const date = new Date(year, monthIndex + delta, 1, 12);
  return { year: date.getFullYear(), monthIndex: date.getMonth() };
}

export function monthTitle(year: number, monthIndex: number, monthNames: readonly string[]): string {
  return `${monthNames[monthIndex]} ${year}`;
}

export function monthOfISODate(iso: string, fallback: Date = new Date()): { year: number; monthIndex: number } {
  const date = isValidISODate(iso) ? parseISODate(iso) : null;
  const target = date ?? fallback;
  return { year: target.getFullYear(), monthIndex: target.getMonth() };
}
