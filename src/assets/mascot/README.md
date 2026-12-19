# Mascot sprites (drop-in slot)

The mascot currently renders from the hand-drawn vector fallback in
`src/components/MascotArt.tsx` (a cream-peach cat-fox with a sage knit beanie and a
terracotta scarf — no robots, headphones, wings, or sci-fi elements).

When the illustrated sprite sheet is ready, slice it into six transparent PNGs and drop
them in this folder using these exact names:

| File               | State           | Pose                                            |
| ------------------ | --------------- | ----------------------------------------------- |
| `idle.png`         | `IDLE`          | calm, slow breathing loop                       |
| `poke_ask.png`     | `POKE_ASK`      | head tilt + “?” bubble                          |
| `listen.png`       | `LISTEN`        | attentive, ears perked up                       |
| `write_note.png`   | `WRITE_NOTE`    | writing a note / little notepad                 |
| `reminder_ring.png`| `REMINDER_RING` | excited bell ring                               |
| `sleep_hidden.png` | `SLEEP_HIDDEN`  | curled up asleep, quiet mode                    |

Recommended: square 512×512 (or 1024×1024) transparent PNG, character centred with a
small margin. `src/components/Mascot.tsx` discovers the files automatically via
`import.meta.glob` — no code changes needed.
