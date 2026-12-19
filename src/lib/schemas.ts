import { z } from "zod";

import { isValidISODate } from "./time";

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Due date must use YYYY-MM-DD format.")
  .refine(isValidISODate, "Due date is not a real calendar date.");

const time24Schema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must use 24-hour HH:mm format.");

/**
 * Canonical note payload schema (used by both the editor and AI tool calls).
 *
 * Zero-hallucination guarantee: `due_time` is REQUIRED to be present as either a
 * valid 24-hour `HH:mm` string or `null`. An omitted key fails validation, so a
 * model can never "forget" to decide whether the user gave a time.
 */
export const noteInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title cannot be empty.")
    .max(160, "Title must be 160 characters or fewer."),
  content: z
    .string()
    .trim()
    .min(1, "Note content cannot be empty.")
    .max(10_000, "Note content must be 10,000 characters or fewer."),
  due_date: isoDateSchema,
  due_time: time24Schema.nullable(),
});

export type NoteInput = z.infer<typeof noteInputSchema>;

/** Runtime validation applied to `create_note_with_schedule` arguments before SQLite. */
export const aiNoteToolArgsSchema = noteInputSchema;

export function firstZodIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input.";
}
