import { describe, expect, it } from "vitest";

import { previewApi } from "./preview";
import { addDaysISO, isValidISODate, todayISO } from "./time";

describe("browser-preview AI parser", () => {
  it("turns a simple reminder into the strict tool call shape", () => {
    const text = "Remind me to call Mom tomorrow at 6 PM";
    expect(previewApi.aiProcessCommand(text)).toEqual({
      kind: "tool_call",
      name: "create_note_with_schedule",
      arguments: {
        title: "Call Mom",
        content: `Saved from: “${text}”`,
        due_date: addDaysISO(todayISO(), 1),
        due_time: "18:00",
      },
    });
  });

  it("parses today, morning times, and midnights in 24-hour form", () => {
    expect(previewApi.aiProcessCommand("Buy oat milk today at 8:30 AM")).toMatchObject({
      kind: "tool_call",
      arguments: { title: "Buy oat milk", due_date: todayISO(), due_time: "08:30" },
    });
    expect(previewApi.aiProcessCommand("Read one chapter tomorrow at 12 AM")).toMatchObject({
      arguments: { due_time: "00:00" },
    });
    expect(previewApi.aiProcessCommand("Call the bank today at 12 PM")).toMatchObject({
      arguments: { due_time: "12:00" },
    });
  });

  it("keeps untimed notes untimed (explicit null) and resolves weekdays", () => {
    expect(previewApi.aiProcessCommand("Pay rent")).toMatchObject({
      kind: "tool_call",
      arguments: { title: "Pay rent", due_date: todayISO(), due_time: null },
    });

    const weekday = previewApi.aiProcessCommand("Dentist next Friday at 10 AM");
    expect(weekday.kind).toBe("tool_call");
    if (weekday.kind !== "tool_call") return;
    const args = weekday.arguments as { due_date: string; due_time: string; title: string };
    expect(args.title).toBe("Dentist");
    expect(args.due_time).toBe("10:00");
    expect(isValidISODate(args.due_date)).toBe(true);
    const [year, month, day] = args.due_date.split("-").map(Number);
    expect(new Date(year, month - 1, day, 12).getDay()).toBe(5);
    expect(args.due_date > todayISO()).toBe(true);
  });

  it("replies without a tool call for greetings", () => {
    const outcome = previewApi.aiProcessCommand("hello");
    expect(outcome.kind).toBe("message");
  });
});

describe("browser-preview notes store", () => {
  it("creates, updates, completes, and deletes a note with validation", () => {
    const created = previewApi.createNote({
      title: "Preview test note",
      content: "Hello from the browser demo",
      due_date: todayISO(),
      due_time: null,
    });
    expect(created).toMatchObject({ status: "active", due_time: null });
    expect(previewApi.listNotes().some((note) => note.id === created.id)).toBe(true);

    const updated = previewApi.updateNote({
      id: created.id,
      title: "Preview test note edited",
      content: "Now with a time",
      due_date: addDaysISO(todayISO(), 1),
      due_time: "07:15",
    });
    expect(updated.due_time).toBe("07:15");
    expect(updated.title).toBe("Preview test note edited");

    const completed = previewApi.setNoteStatus(created.id, "completed");
    expect(completed.status).toBe("completed");

    previewApi.deleteNote(created.id);
    expect(previewApi.listNotes().some((note) => note.id === created.id)).toBe(false);
    expect(() => previewApi.deleteNote(created.id)).toThrow(/no longer exists/i);
  });

  it("rejects empty titles and malformed schedules", () => {
    expect(() =>
      previewApi.createNote({
        title: "   ",
        content: "Oops",
        due_date: todayISO(),
        due_time: null,
      }),
    ).toThrow(/Title cannot be empty/);
    expect(() =>
      previewApi.createNote({
        title: "Bad date",
        content: "Oops",
        due_date: "2026-02-29",
        due_time: null,
      }),
    ).toThrow(/real calendar date/);
  });
});

describe("browser-preview settings & keyring demo", () => {
  it("validates whitelisted settings and rejects api_key", () => {
    expect(previewApi.setSetting("boot_reminder_days", "7")).toBe("7");
    expect(() => previewApi.setSetting("boot_reminder_days", "3")).toThrow();
    expect(() => previewApi.setSetting("pre_deadline_hours", "2")).toThrow();
    expect(() => previewApi.setSetting("mascot_position", "top")).toThrow();
    expect(() => previewApi.setSetting("api_endpoint", "ftp://example.com")).toThrow();
    expect(() => previewApi.setSetting("api_key", "sk-secret")).toThrow(/keyring/i);
    expect(() => previewApi.setSetting("unknown_key", "x")).toThrow();
  });

  it("tracks demo key presence without ever exposing a key", () => {
    previewApi.setApiKey("anthropic", "sk-demo");
    expect(previewApi.getApiKeyStatus().anthropic).toBe(true);
    previewApi.deleteApiKey("anthropic");
    expect(previewApi.getApiKeyStatus().anthropic).toBe(false);
    expect(() => previewApi.setApiKey("anthropic", "   ")).toThrow(/API key/i);
    expect(() => previewApi.setApiKey("unknown", "sk-demo")).toThrow(/Unknown AI provider/);
  });
});
