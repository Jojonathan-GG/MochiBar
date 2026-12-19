import { describe, expect, it } from "vitest";

import {
  WEEKDAY_HEADERS,
  buildMonthGrid,
  monthOfISODate,
  monthTitle,
  shiftMonth,
} from "./calendar";
import { MONTH_NAMES } from "./time";

describe("buildMonthGrid", () => {
  it("builds a fixed 42-cell grid starting on Sunday", () => {
    const cells = buildMonthGrid(2026, 11); // December 2026 starts on Tuesday
    expect(cells).toHaveLength(42);
    expect(WEEKDAY_HEADERS[0]).toBe("Sun");
    expect(WEEKDAY_HEADERS).toHaveLength(7);
    expect(cells[0]).toEqual({ date: "2026-11-29", day: 29, inMonth: false });
    expect(cells[1].date).toBe("2026-11-30");
    expect(cells[2]).toEqual({ date: "2026-12-01", day: 1, inMonth: true });
    expect(cells[32]).toEqual({ date: "2026-12-31", day: 31, inMonth: true });
    expect(cells[33]).toEqual({ date: "2027-01-01", day: 1, inMonth: false });
    expect(cells[41]).toEqual({ date: "2027-01-09", day: 9, inMonth: false });
  });

  it("starts directly on the 1st when the month begins on Sunday", () => {
    const cells = buildMonthGrid(2026, 10); // November 2026 starts on Sunday
    expect(cells[0]).toEqual({ date: "2026-11-01", day: 1, inMonth: true });
    expect(cells.filter((cell) => cell.inMonth)).toHaveLength(30);
    expect(cells[41]).toEqual({ date: "2026-12-12", day: 12, inMonth: false });
  });

  it("handles February in leap and non-leap years", () => {
    const leap = buildMonthGrid(2024, 1);
    expect(leap.filter((cell) => cell.inMonth)).toHaveLength(29);
    const common = buildMonthGrid(2026, 1);
    expect(common.filter((cell) => cell.inMonth)).toHaveLength(28);
    expect(common.some((cell) => cell.date === "2026-02-29")).toBe(false);
  });

  it("every cell is a unique consecutive date", () => {
    const cells = buildMonthGrid(2026, 11);
    const unique = new Set(cells.map((cell) => cell.date));
    expect(unique.size).toBe(42);
    const parsed = cells.map((cell) => new Date(`${cell.date}T12:00:00`).getTime());
    for (let index = 1; index < parsed.length; index += 1) {
      expect(parsed[index] - parsed[index - 1]).toBe(86_400_000);
    }
  });
});

describe("calendar helpers", () => {
  it("shifts months across year boundaries", () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, monthIndex: 0 });
    expect(shiftMonth(2027, 0, -1)).toEqual({ year: 2026, monthIndex: 11 });
    expect(shiftMonth(2026, 11, -12)).toEqual({ year: 2025, monthIndex: 11 });
  });

  it("formats English month titles", () => {
    expect(monthTitle(2026, 11, MONTH_NAMES)).toBe("December 2026");
    expect(monthTitle(2027, 0, MONTH_NAMES)).toBe("January 2027");
  });

  it("derives the viewed month from an ISO date, with a fallback", () => {
    expect(monthOfISODate("2026-12-19")).toEqual({ year: 2026, monthIndex: 11 });
    expect(monthOfISODate("not-a-date", new Date(2026, 4, 10))).toEqual({
      year: 2026,
      monthIndex: 4,
    });
  });
});
