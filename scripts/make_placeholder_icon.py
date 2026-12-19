"""Generates the placeholder MochiBar app icon (cream-peach cat-fox in a sage beanie).

This is intentionally a simple programmatic placeholder so the Tauri bundle can be
built before the final illustrated mascot artwork is added. Run with Pillow installed:

    python scripts/make_placeholder_icon.py src-tauri/icons/app-icon.png
"""

from __future__ import annotations

import sys
from PIL import Image, ImageDraw, ImageFilter

SIZE = 1024


def lerp(a: int, b: int, t: float) -> int:
    return int(round(a + (b - a) * t))


def gradient(size: int, top: tuple[int, int, int], bottom: tuple[int, int, int]) -> Image.Image:
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        t = y / (size - 1)
        color = tuple(lerp(top[i], bottom[i], t) for i in range(3))
        for x in range(size):
            px[x, y] = color
    return img


def rounded_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    return mask


def build_icon() -> Image.Image:
    bg = gradient(SIZE, (207, 132, 102), (150, 79, 58)).convert("RGBA")
    draw = ImageDraw.Draw(bg)

    # Soft warm glow behind the mascot.
    glow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((172, 172, 852, 852), fill=(255, 236, 214, 70))
    glow = glow.filter(ImageFilter.GaussianBlur(60))
    bg = Image.alpha_composite(bg, glow)
    draw = ImageDraw.Draw(bg)

    # Ears (cat-fox triangles with coral inner ears).
    ear_left = [(300, 470), (262, 232), (482, 348)]
    ear_right = [(724, 470), (762, 232), (542, 348)]
    for outer, inner in (
        (ear_left, [(322, 440), (300, 290), (440, 356)]),
        (ear_right, [(702, 440), (724, 290), (584, 356)]),
    ):
        draw.polygon(outer, fill=(247, 217, 187, 255))
        draw.polygon(inner, fill=(232, 162, 140, 255))

    # Head.
    draw.ellipse((252, 352, 772, 842), fill=(248, 222, 194, 255))
    # Fox-like fluffy cheek tufts.
    draw.polygon([(260, 640), (196, 690), (268, 716)], fill=(248, 222, 194, 255))
    draw.polygon([(764, 640), (828, 690), (756, 716)], fill=(248, 222, 194, 255))

    # Knit beanie cap + folded ribbed brim.
    draw.pieslice((306, 250, 718, 690), 180, 360, fill=(137, 164, 128, 255))
    draw.rounded_rectangle((292, 452, 732, 548), radius=44, fill=(108, 138, 103, 255))
    for x in range(330, 710, 38):
        draw.line((x, 470, x, 530), fill=(92, 120, 88, 255), width=10)
    # Pom-pom.
    draw.ellipse((470, 214, 554, 298), fill=(250, 236, 218, 255))

    # Face: eyes with sparkles.
    for cx in (414, 610):
        draw.ellipse((cx - 34, 606 - 42, cx + 34, 606 + 42), fill=(59, 42, 34, 255))
        draw.ellipse((cx - 12, 606 - 26, cx + 8, 606 - 6), fill=(255, 250, 244, 255))
        draw.ellipse((cx + 8, 606 + 6, cx + 20, 606 + 18), fill=(255, 250, 244, 200))
    # Blush.
    draw.ellipse((326, 672, 396, 702), fill=(242, 166, 142, 200))
    draw.ellipse((628, 672, 698, 702), fill=(242, 166, 142, 200))
    # Muzzle, nose, little smile.
    draw.ellipse((442, 664, 582, 752), fill=(255, 246, 234, 255))
    draw.ellipse((494, 676, 530, 700), fill=(77, 52, 42, 255))
    draw.arc((466, 700, 512, 740), 10, 170, fill=(77, 52, 42, 255), width=9)
    draw.arc((512, 700, 558, 740), 10, 170, fill=(77, 52, 42, 255), width=9)
    # Whiskers.
    for y_off in (-14, 14):
        draw.line((372, 712 + y_off, 300, 702 + y_off * 2), fill=(176, 138, 112, 255), width=7)
        draw.line((652, 712 + y_off, 724, 702 + y_off * 2), fill=(176, 138, 112, 255), width=7)

    # Coral scarf wrapped under the chin.
    draw.rounded_rectangle((338, 790, 686, 884), radius=46, fill=(201, 110, 86, 255))
    draw.rounded_rectangle((590, 836, 676, 956), radius=28, fill=(180, 92, 70, 255))
    for x in (368, 418, 468, 518, 568, 618):
        draw.line((x, 812, x, 862), fill=(226, 140, 112, 255), width=10)

    # Small glassy highlight along the top edge.
    shine = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    ImageDraw.Draw(shine).ellipse((150, 60, 874, 420), fill=(255, 255, 255, 22))
    bg = Image.alpha_composite(bg, shine)

    bg.putalpha(rounded_mask(SIZE, 232))
    return bg


def main() -> None:
    out = sys.argv[1] if len(sys.argv) > 1 else "src-tauri/icons/app-icon.png"
    icon = build_icon()
    icon.save(out)
    print(f"Wrote {out} ({icon.size[0]}x{icon.size[1]})")


if __name__ == "__main__":
    main()
