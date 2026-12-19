import { useEffect, useState, type FormEvent } from "react";
import { Clock, LoaderCircle, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  HOUR_OPTIONS,
  MINUTE_OPTIONS,
  PERIOD_OPTIONS,
} from "@/lib/constants";
import { firstZodIssue, noteInputSchema, type NoteInput } from "@/lib/schemas";
import {
  TIME_NOT_SET_LABEL,
  formatTime12h,
  from12HourParts,
  to12HourParts,
  todayISO,
} from "@/lib/time";
import type { Note } from "@/types/notes";

/** Radix Select forbids empty-string item values, so "blank" uses a sentinel. */
const BLANK = "__blank__";

export interface NoteEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Existing note to edit, or `null` to create a new one. */
  note: Note | null;
  /** Initial due date for a new note (defaults to today). */
  defaultDate?: string;
  onSave: (input: NoteInput, noteId?: string) => Promise<void>;
}

function errorMessage(error: unknown): string {
  if (typeof error === "string") return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Could not save the note. Please try again.";
}

/**
 * Note editor with strict 12-hour AM/PM time controls.
 *
 * - Hour (1–12), Minute (00–59), and Period (AM/PM) start blank for new notes.
 * - All three blank  → stored `due_time = null` ("Time not set").
 * - Partially filled → validation error, nothing is saved.
 * - Fully filled    → converted to stored 24-hour `HH:mm` (never displayed raw).
 */
export function NoteEditorDialog({
  open,
  onOpenChange,
  note,
  defaultDate,
  onSave,
}: NoteEditorDialogProps) {
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [hour, setHour] = useState("");
  const [minute, setMinute] = useState("");
  const [period, setPeriod] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const parts = to12HourParts(note?.due_time);
    setTitle(note?.title ?? "");
    setContent(note?.content ?? "");
    setDueDate(note?.due_date ?? defaultDate ?? todayISO());
    setHour(parts ? String(parts.hour12) : "");
    setMinute(parts ? parts.minute : "");
    setPeriod(parts ? parts.period : "");
    setError(null);
    setSaving(false);
  }, [open, note, defaultDate]);

  const blankCount = [hour, minute, period].filter((value) => !value).length;
  const allBlank = blankCount === 3;
  const partial = blankCount > 0 && blankCount < 3;

  let timePreview = TIME_NOT_SET_LABEL;
  if (!allBlank && !partial) {
    const converted = from12HourParts(
      Number(hour),
      Number(minute),
      period as "AM" | "PM",
    );
    if (converted) timePreview = formatTime12h(converted);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (partial) {
      setError(
        "Pick an hour, minute, and AM/PM — or leave all three blank for “Time not set”.",
      );
      return;
    }

    let dueTime: string | null = null;
    if (!allBlank) {
      dueTime = from12HourParts(
        Number(hour),
        Number(minute),
        period as "AM" | "PM",
      );
      if (!dueTime) {
        setError(
          "That time isn't valid. Choose an hour from 1–12 and a minute from 00–59.",
        );
        return;
      }
    }

    const parsed = noteInputSchema.safeParse({
      title,
      content,
      due_date: dueDate,
      due_time: dueTime,
    });
    if (!parsed.success) {
      setError(firstZodIssue(parsed.error));
      return;
    }

    setSaving(true);
    try {
      await onSave(parsed.data, note?.id);
      onOpenChange(false);
    } catch (saveError) {
      setError(errorMessage(saveError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!saving ? onOpenChange(next) : undefined)}>
      <DialogContent className="max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-full bg-terracotta-100 text-terracotta-600">
              <Sparkles className="size-4" />
            </span>
            {note ? "Edit note" : "New note"}
          </DialogTitle>
          <DialogDescription>
            {note
              ? "Update the note or adjust when Mochi should gently remind you."
              : "Write a note and choose when it should come back to you."}
          </DialogDescription>
        </DialogHeader>

        <form className="grid gap-4" onSubmit={handleSubmit} noValidate>
          <div className="grid gap-2">
            <Label htmlFor="note-title">Title</Label>
            <Input
              id="note-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. Call Mom"
              maxLength={160}
              autoFocus
              autoComplete="off"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="note-content">Note</Label>
            <Textarea
              id="note-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="Add the details you want to remember…"
              rows={4}
              maxLength={10_000}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
            <div className="grid content-start gap-2">
              <Label htmlFor="note-due-date">Due date</Label>
              <Input
                id="note-due-date"
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </div>

            <fieldset className="grid gap-2">
              <legend className="mb-2 flex items-center gap-1.5 text-[13px] leading-none font-semibold text-cocoa-700">
                <Clock className="size-3.5 text-cocoa-400" />
                Time <span className="font-normal text-cocoa-400">(optional)</span>
              </legend>
              <div className="grid grid-cols-3 gap-2">
                <div className="grid gap-1">
                  <span className="text-[11px] font-medium text-cocoa-400">Hour</span>
                  <Select
                    value={hour || BLANK}
                    onValueChange={(value) => setHour(value === BLANK ? "" : value)}
                  >
                    <SelectTrigger
                      aria-label="Hour"
                      className={!hour ? "text-cocoa-400" : undefined}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={BLANK}>—</SelectItem>
                      {HOUR_OPTIONS.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1">
                  <span className="text-[11px] font-medium text-cocoa-400">Minute</span>
                  <Select
                    value={minute || BLANK}
                    onValueChange={(value) => setMinute(value === BLANK ? "" : value)}
                  >
                    <SelectTrigger
                      aria-label="Minute"
                      className={!minute ? "text-cocoa-400" : undefined}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={BLANK}>—</SelectItem>
                      {MINUTE_OPTIONS.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1">
                  <span className="text-[11px] font-medium text-cocoa-400">Period</span>
                  <Select
                    value={period || BLANK}
                    onValueChange={(value) => setPeriod(value === BLANK ? "" : value)}
                  >
                    <SelectTrigger
                      aria-label="AM or PM"
                      className={!period ? "text-cocoa-400" : undefined}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={BLANK}>—</SelectItem>
                      {PERIOD_OPTIONS.map((value) => (
                        <SelectItem key={value} value={value}>
                          {value}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </fieldset>
          </div>

          <div
            className={
              partial
                ? "flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800"
                : "flex items-start gap-2 rounded-2xl border border-cream-200 bg-cream-100/70 px-3.5 py-2.5 text-xs leading-relaxed text-cocoa-500"
            }
          >
            <Clock className="mt-0.5 size-3.5 shrink-0" />
            {partial ? (
              <span>
                Choose all three time fields (hour, minute, and AM/PM) — or leave all
                three blank for “{TIME_NOT_SET_LABEL}”.
              </span>
            ) : (
              <span>
                Shown as <strong className="font-semibold text-cocoa-700">{timePreview}</strong>.
                Leave all three blank if this note doesn't need a time.
              </span>
            )}
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed font-medium text-red-700"
            >
              {error}
            </div>
          ) : null}

          <DialogFooter className="pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" />
                  Saving…
                </>
              ) : note ? (
                "Save changes"
              ) : (
                "Add note"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
