import { useEffect } from "react";
import { motion, useAnimationControls, type Variants } from "motion/react";

import { MascotArt } from "@/components/MascotArt";
import { cn } from "@/lib/utils";
import { MASCOT_SPRITE_FILES, type MascotState } from "@/types/mascot";

/**
 * Sprite frames are picked up automatically from `src/assets/mascot/*.png`.
 * If a frame is missing, the hand-drawn <MascotArt /> vector is rendered instead.
 */
const SPRITE_MODULES = import.meta.glob("../assets/mascot/*.png", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

function spriteUrlFor(state: MascotState): string | undefined {
  return SPRITE_MODULES[`../assets/mascot/${MASCOT_SPRITE_FILES[state]}`];
}

/** Framer Motion physics mapping from the production blueprint (§3). */
export const MASCOT_VARIANTS: Variants = {
  IDLE: {
    scaleY: [1, 1.04, 1],
    rotate: 0,
    scale: 1,
    y: 0,
    opacity: 1,
    transition: { duration: 3.2, repeat: Infinity, ease: "easeInOut" },
  },
  POKE_ASK: {
    rotate: [0, -7, 5, 0],
    scale: [1, 1.08, 1],
    y: 0,
    opacity: 1,
    transition: { duration: 0.45, ease: "easeOut" },
  },
  LISTEN: {
    scale: [1, 1.05, 1],
    y: [0, -1.5, 0],
    rotate: 0,
    opacity: 1,
    transition: { duration: 0.85, repeat: Infinity, ease: "easeInOut" },
  },
  WRITE_NOTE: {
    rotate: [-2, 2, -2],
    scale: 1,
    y: 0,
    opacity: 1,
    transition: { duration: 0.5, repeat: Infinity, ease: "easeInOut" },
  },
  REMINDER_RING: {
    y: [0, -4, 0],
    rotate: [-6, 6, -4, 4, 0],
    scale: 1,
    opacity: 1,
    transition: { duration: 0.6, repeat: 3, ease: "easeInOut" },
  },
  SLEEP_HIDDEN: {
    opacity: 0.75,
    scale: 0.96,
    rotate: 0,
    y: 0,
    transition: { duration: 0.5 },
  },
};

export interface MascotProps {
  state: MascotState;
  /** Pixel size of the square mascot box. */
  size?: number;
  /** Bump this to replay a one-shot state (e.g. POKE_ASK) when clicked repeatedly. */
  animationKey?: number;
  className?: string;
}

export function Mascot({ state, size = 32, animationKey = 0, className }: MascotProps) {
  const controls = useAnimationControls();

  useEffect(() => {
    void controls.start(state);
  }, [state, animationKey, controls]);

  const sprite = spriteUrlFor(state);

  return (
    <motion.div
      data-slot="mascot"
      data-state={state}
      className={cn("pointer-events-none inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: size, height: size }}
      animate={controls}
      initial={false}
      aria-hidden="true"
    >
      {sprite ? (
        <img
          src={sprite}
          alt=""
          draggable={false}
          className="h-full w-full object-contain"
        />
      ) : (
        <MascotArt state={state} className="h-full w-full" />
      )}
    </motion.div>
  );
}
