"""Makes the app's logo files from the owner's logo (docs/brand/financey-logo-original.png).

The owner's logo is green on black. The app is blue, so the green is turned to the app's blue and
the black background is removed; the F, the letters, the arrow and the tagline are not changed.

    python3 scripts/recolor_logo.py

Writes apps/web/src/assets/brand/*.png, apps/web/src/app/icon.png and apps/web/src/app/apple-icon.png.
"""

import colorsys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "docs/brand/financey-logo-original.png"
OUT = ROOT / "apps/web/src/assets/brand"
APP = ROOT / "apps/web/src/app"

HUE_SHIFT = 57 / 360  # the logo's green (about 162 degrees) to the app's blue (about 219 degrees)
INK = (11, 20, 48)  # --ink, for the letters on light backgrounds
WHITE = (255, 255, 255)
NAVY = (10, 22, 51)  # --navy, behind the phone icon

# Areas of the 1672 x 941 source.
MARK = (196, 272, 560, 606)  # the F, without the light on the floor under it
WORD = (660, 258, 1540, 535)  # Financey, the arrow and TM
LOCKUP = (196, 258, 1540, 575)  # mark, line, wordmark and tagline


def process(src: Image.Image, box: tuple[int, int, int, int], text=None, solid: bool = False) -> Image.Image:
    im = src.crop(box)
    out = Image.new("RGBA", im.size)
    sp, op = im.load(), out.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            r, g, b = (c / 255 for c in sp[x, y])
            a = max(r, g, b)
            if a < 0.06:
                op[x, y] = (0, 0, 0, 0)
                continue
            # On black, brightness is coverage: divide it out to get the colour itself.
            h, s, v = colorsys.rgb_to_hsv(r / a, g / a, b / a)
            if s <= 0.18 and text is not None:
                op[x, y] = (*text, round(a * 255))
                continue
            if s > 0.18:
                h = (h + HUE_SHIFT) % 1
            r2, g2, b2 = colorsys.hsv_to_rgb(h, s, v)
            if solid:
                # Opaque inside the shape, keeping its shading as it looks on black, so the F
                # does not fade on a light background.
                alpha = min(1.0, a * 2.5)
                k = a / alpha
                op[x, y] = (round(r2 * k * 255), round(g2 * k * 255), round(b2 * k * 255), round(alpha * 255))
            else:
                op[x, y] = (round(r2 * 255), round(g2 * 255), round(b2 * 255), round(a * 255))
    return out


def trim(im: Image.Image) -> Image.Image:
    box = im.getbbox()
    return im.crop(box) if box else im


def main() -> None:
    src = Image.open(SOURCE).convert("RGB")
    OUT.mkdir(parents=True, exist_ok=True)
    mark = process(src, MARK, solid=True)
    trim(mark).save(OUT / "mark.png", optimize=True)
    trim(process(src, WORD, text=WHITE)).save(OUT / "wordmark-white.png", optimize=True)
    for name, text in (("lockup-ink", INK), ("lockup-white", WHITE)):
        lockup = process(src, LOCKUP, text=text)
        lockup.paste(mark, (0, MARK[1] - LOCKUP[1]), mark)
        trim(lockup).save(OUT / f"{name}.png", optimize=True)

    m = trim(mark)
    side = max(m.size) + 24
    icon = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    icon.alpha_composite(m, ((side - m.width) // 2, (side - m.height) // 2))
    icon.resize((96, 96), Image.LANCZOS).save(APP / "icon.png", optimize=True)
    apple = Image.new("RGBA", (180, 180), (*NAVY, 255))
    small = m.resize((round(m.width * 120 / m.height), 120), Image.LANCZOS)
    apple.alpha_composite(small, ((180 - small.width) // 2, 30))
    apple.convert("RGB").save(APP / "apple-icon.png", optimize=True)


if __name__ == "__main__":
    main()
