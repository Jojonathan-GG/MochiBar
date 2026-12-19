/**
 * MochiBar mascot state machine.
 *
 * - IDLE          Collapsed pill (0.5 cm): slow breathing loop
 * - POKE_ASK      User clicked mascot: head tilt + "?" speech bubble
 * - LISTEN        Voice bullet active: attentive pose + gentle pulse
 * - WRITE_NOTE    AI tool call executing/saving note: writing bounce
 * - REMINDER_RING Boot digest or H-5h alert: excited bell ring bounce
 * - SLEEP_HIDDEN  Quiet mode / hidden on boot: curled asleep fade
 */
export type MascotState =
  | "IDLE"
  | "POKE_ASK"
  | "LISTEN"
  | "WRITE_NOTE"
  | "REMINDER_RING"
  | "SLEEP_HIDDEN";

/** Sprite frame filename (inside `src/assets/mascot/`) for each state. */
export const MASCOT_SPRITE_FILES: Record<MascotState, string> = {
  IDLE: "idle.png",
  POKE_ASK: "poke_ask.png",
  LISTEN: "listen.png",
  WRITE_NOTE: "write_note.png",
  REMINDER_RING: "reminder_ring.png",
  SLEEP_HIDDEN: "sleep_hidden.png",
};

export const MASCOT_STATES: MascotState[] = [
  "IDLE",
  "POKE_ASK",
  "LISTEN",
  "WRITE_NOTE",
  "REMINDER_RING",
  "SLEEP_HIDDEN",
];
