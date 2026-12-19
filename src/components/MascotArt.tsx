import type { MascotState } from "@/types/mascot";
import { cn } from "@/lib/utils";

/**
 * Hand-drawn vector placeholder for the MochiBar mascot: a cream-peach chibi
 * cat-fox wearing a sage knit beanie and a terracotta scarf.
 * Strictly no robot parts, no headphones, no wings, no sci-fi clichés.
 *
 * When final artwork lands in `src/assets/mascot/*.png`, <Mascot /> automatically
 * prefers those sprite frames and this vector art becomes the graceful fallback.
 */
export function MascotArt({
  state = "IDLE",
  className,
}: {
  state?: MascotState;
  className?: string;
}) {
  const tilt =
    state === "POKE_ASK" ? -7 : state === "WRITE_NOTE" ? 3 : state === "LISTEN" ? -2 : 0;
  const sleeping = state === "SLEEP_HIDDEN";

  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label="Mochi, the MochiBar cat-fox mascot"
      className={cn("block select-none overflow-visible", className)}
      xmlns="http://www.w3.org/2000/svg"
    >
      {/* Tail (behind the body) */}
      <g>
        <path
          d="M88 88 C 106 82 118 96 108 108 C 103 113 95 111 96 105 C 98 98 96 95 88 95 Z"
          fill="#F1C49C"
        />
        <circle cx="105" cy="105" r="5.2" fill="#FFF5E9" />
      </g>

      {/* Small cozy body */}
      <ellipse cx="60" cy="103" rx="21" ry="14" fill="#F6D3AF" />
      <ellipse cx="60" cy="107" rx="12" ry="7" fill="#FFEBD5" opacity="0.85" />

      {/* Scarf band + hanging tail */}
      <path d="M74 88 L 89 92 L 86 110 L 74 105 Z" fill="#BE624A" />
      <path d="M77 103 L 86 105 M 76 107 L 85 109" stroke="#9C4B36" strokeWidth="1.4" strokeLinecap="round" />
      <rect x="36" y="82" width="48" height="11" rx="5.5" fill="#D9836A" />
      <path d="M42 85.5 H 78" stroke="#F2A98F" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />

      {/* Tilted head group (ears, head, beanie, face) */}
      <g transform={`rotate(${tilt} 60 74)`}>
        {/* Cat-fox ears */}
        <path d="M35 46 L 29 19 L 53 33 Z" fill="#F8D9B9" />
        <path d="M37 40 L 34 26 L 46 33 Z" fill="#EFA58E" />
        <path d="M85 46 L 91 19 L 67 33 Z" fill="#F8D9B9" />
        <path d="M83 40 L 86 26 L 74 33 Z" fill="#EFA58E" />

        {/* Head + fluffy cheek tufts */}
        <ellipse cx="60" cy="64" rx="33" ry="28.5" fill="#F9DFC3" />
        <path d="M30 63 L 19 70 L 32 72 Z" fill="#F9DFC3" />
        <path d="M90 63 L 101 70 L 88 72 Z" fill="#F9DFC3" />

        {/* Knit beanie dome, folded ribbed brim, pom-pom */}
        <path d="M32 52 C 32 23 88 23 88 52 Z" fill="#89A583" />
        <path d="M60 31 C 52 35 48 42 47 48 M 60 31 C 68 35 72 42 73 48" stroke="#7A9774" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.7" />
        <circle cx="60" cy="24" r="5.6" fill="#FFF2E0" />
        <rect x="30" y="46" width="60" height="11.5" rx="5.75" fill="#6C8A67" />
        {[39, 48, 57, 66, 75, 83].map((x) => (
          <path key={x} d={`M${x} 49 V 54.5`} stroke="#587555" strokeWidth="1.7" strokeLinecap="round" />
        ))}

        {/* Blush */}
        <ellipse cx="39" cy="70.5" rx="5.2" ry="2.9" fill="#F3A58D" opacity="0.72" />
        <ellipse cx="81" cy="70.5" rx="5.2" ry="2.9" fill="#F3A58D" opacity="0.72" />

        {/* Eyes */}
        {sleeping ? (
          <>
            <path d="M42 64 Q 47 68 52 64" stroke="#3B2A22" strokeWidth="2.1" strokeLinecap="round" fill="none" />
            <path d="M68 64 Q 73 68 78 64" stroke="#3B2A22" strokeWidth="2.1" strokeLinecap="round" fill="none" />
          </>
        ) : state === "REMINDER_RING" ? (
          <>
            <path d="M42 64 Q 47 58.5 52 64" stroke="#3B2A22" strokeWidth="2.3" strokeLinecap="round" fill="none" />
            <path d="M68 64 Q 73 58.5 78 64" stroke="#3B2A22" strokeWidth="2.3" strokeLinecap="round" fill="none" />
          </>
        ) : state === "WRITE_NOTE" ? (
          <>
            <ellipse cx="47" cy="64" rx="3.6" ry="3.9" fill="#3B2A22" />
            <ellipse cx="73" cy="64" rx="3.6" ry="3.9" fill="#3B2A22" />
            <circle cx="48.2" cy="62.6" r="1.2" fill="#FFFDF8" />
            <circle cx="74.2" cy="62.6" r="1.2" fill="#FFFDF8" />
            <path d="M42 56.5 L 51 57.5 M 69 57.5 L 78 56.5" stroke="#B98A6B" strokeWidth="1.5" strokeLinecap="round" />
          </>
        ) : (
          <>
            <ellipse cx="47" cy="63.5" rx={state === "LISTEN" ? 4.4 : 4} ry={state === "LISTEN" ? 5.5 : 5} fill="#3B2A22" />
            <ellipse cx="73" cy="63.5" rx={state === "LISTEN" ? 4.4 : 4} ry={state === "LISTEN" ? 5.5 : 5} fill="#3B2A22" />
            <circle cx="48.4" cy="61.7" r="1.45" fill="#FFFDF8" />
            <circle cx="74.4" cy="61.7" r="1.45" fill="#FFFDF8" />
            <circle cx="45.8" cy="65.4" r="0.75" fill="#FFFDF8" opacity="0.8" />
            <circle cx="71.8" cy="65.4" r="0.75" fill="#FFFDF8" opacity="0.8" />
          </>
        )}

        {/* Nose + mouth */}
        <ellipse cx="60" cy="69.2" rx="2.2" ry="1.6" fill="#7A4B3A" />
        {sleeping ? (
          <ellipse cx="60" cy="74" rx="2" ry="2.2" fill="none" stroke="#7A4B3A" strokeWidth="1.4" />
        ) : (
          <path
            d="M56 72.2 Q 58 75.2 60 72.2 Q 62 75.2 64 72.2"
            stroke="#7A4B3A"
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
          />
        )}

        {/* Whiskers */}
        <g stroke="#D9AF8E" strokeWidth="1.3" strokeLinecap="round" opacity="0.85">
          <path d="M27 67 L 18 65.2" />
          <path d="M27 71 L 18 72.6" />
          <path d="M93 67 L 102 65.2" />
          <path d="M93 71 L 102 72.6" />
        </g>
      </g>

      {/* Pose-specific accents */}
      {state === "POKE_ASK" && (
        <g>
          <circle cx="101" cy="24" r="11" fill="#FFF3E2" stroke="#E7B79E" strokeWidth="1.2" />
          <text
            x="101"
            y="29"
            textAnchor="middle"
            fontSize="16"
            fontWeight="800"
            fill="#B5674F"
            fontFamily="inherit"
          >
            ?
          </text>
        </g>
      )}

      {state === "LISTEN" && (
        <g stroke="#FFDDB0" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M15 46 Q 8 58 15 70" />
          <path d="M9 40 Q -1 58 9 76" opacity="0.65" />
          <path d="M105 46 Q 112 58 105 70" />
          <path d="M111 40 Q 121 58 111 76" opacity="0.65" />
        </g>
      )}

      {state === "WRITE_NOTE" && (
        <g>
          {/* Little notepad + pencil */}
          <g transform="rotate(6 92 98)">
            <rect x="82" y="88" width="24" height="21" rx="4" fill="#FFF7EC" stroke="#DDBFA3" strokeWidth="1.4" />
            <path d="M87 95 H 100 M 87 100 H 97" stroke="#D9AE8F" strokeWidth="1.6" strokeLinecap="round" />
          </g>
          <g transform="rotate(38 101 84)">
            <rect x="98" y="74" width="5" height="16" rx="1.6" fill="#E6A24A" />
            <path d="M98 90 L 100.5 96 L 103 90 Z" fill="#F3D3B3" />
            <path d="M100.5 94 L 100.5 96" stroke="#5B3B2B" strokeWidth="1.2" strokeLinecap="round" />
          </g>
          <path
            d="M78 108 Q 82 111 87 108 M 97 110 Q 100 112 103 109"
            stroke="#E8C4A4"
            strokeWidth="1.4"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      )}

      {state === "REMINDER_RING" && (
        <g>
          <g transform="rotate(14 100 26)">
            <path d="M92 32 C 92 21 108 21 108 32 L 108 35 L 92 35 Z" fill="#F6C266" stroke="#C98E3B" strokeWidth="1.2" />
            <rect x="90" y="34" width="20" height="3.4" rx="1.7" fill="#E7AE4D" />
            <circle cx="100" cy="39.5" r="2.2" fill="#C98E3B" />
            <circle cx="100" cy="19.5" r="2" fill="#E7AE4D" />
          </g>
          <path d="M84 14 Q 87 9 92 8 M 114 12 Q 112 8 108 7" stroke="#FFD88F" strokeWidth="2" strokeLinecap="round" fill="none" />
        </g>
      )}

      {state === "SLEEP_HIDDEN" && (
        <g fill="#EFD3B8" fontWeight="700" fontFamily="inherit">
          <text x="92" y="30" fontSize="12">
            z
          </text>
          <text x="101" y="22" fontSize="9" opacity="0.85">
            z
          </text>
          <text x="107" y="16" fontSize="7" opacity="0.7">
            z
          </text>
        </g>
      )}
    </svg>
  );
}
