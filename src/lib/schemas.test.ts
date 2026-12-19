import { describe, expect, it } from "vitest";

import { aiNoteToolArgsSchema, noteInputSchema } from "./schemas";

const valid = {
  title: "  Call Mom  ",
  content: "Ask about the weekend plan.",
  due_date: "2026-12-19",
  due_time: "21:00",
};

describe("noteInputSchema", () => {
  it("accepts a timed note and trims title and content", () => {
    const parsed = noteInputSchema.parse(valid);
    expect(parsed).toEqual({
      title: "Call Mom",
      content: "Ask about the weekend plan.",
      due_date: "2026-12-19",
      due_time: "21:00",
    });
  });

  it("requires due_time to be explicitly null when there is no time", () => {
    const parsed = noteInputSchema.parse({ ...valid, due_time: null });
    expect(parsed.due_time).toBeNull();
    const { due_time: _omitted, ...withoutTime } = valid;
    void _omitted;
    expect(noteInputSchema.safeParse(withoutTime).success).toBe(false);
  });

  it("rejects non-24-hour or malformed time strings", () => {
    for (const due_time of ["9:00 PM", "21:00 PM", "24:00", "21:60", "9:00", ""]) {
      expect(noteInputSchema.safeParse({ ...valid, due_time }).success).toBe(false);
    }
  });

  it("rejects non-existent calendar dates", () => {
    expect(noteInputSchema.safeParse({ ...valid, due_date: "2026-02-29" }).success).toBe(
      false,
    );
    expect(noteInputSchema.safeParse({ ...valid, due_date: "2024-02-29" }).success).toBe(
      true,
    );
    expect(noteInputSchema.safeParse({ ...valid, due_date: "12/19/2026" }).success).toBe(
      false,
    );
  });

  it("rejects empty title or content", () => {
    expect(noteInputSchema.safeParse({ ...valid, title: "   " }).success).toBe(false);
    expect(noteInputSchema.safeParse({ ...valid, content: "" }).success).toBe(false);
  });

  it("exposes the same strict schema for the AI tool arguments", () => {
    expect(aiNoteToolArgsSchema.safeParse(valid).success).toBe(true);
    expect(
      aiNoteToolArgsSchema.safeParse({
        title: "Untimed",
        content: "No time needed",
        due_date: "2026-12-19",
        due_time: null,
      }).success,
    ).toBe(true);
    // A model that "forgot" the schedule decision must be rejected.
    expect(
      aiNoteToolArgsSchema.safeParse({
        title: "Forgot the time",
        content: "Oops",
        due_date: "2026-12-19",
      }).success,
    ).toBe(false);
    expect(
      aiNoteToolArgsSchema.safeParse({
        title: "Hallucinated format",
        content: "Oops",
        due_date: "2026-12-19",
        due_time: "9 PM",
      }).success,
    ).toBe(false);
  });
});
