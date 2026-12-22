"""Draw app/public/rambleboard.ico: the speech bubble with an R (same as favicon.svg).

Needs Pillow and Windows' Comic Sans Bold (falls back to Arial Black, then the default font).
Run from the repo root:  python scripts/make-icon.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

S = 4  # draw at 256 px from the 64-unit design, then let the .ico scale down
GREEN, EDGE, CREAM = "#23805a", "#175c40", "#fffdf8"


def quad(p0, c, p1, n=16):
    return [((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0],
             (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]) for t in (i / n for i in range(n + 1))]


def font(size):
    for name in ("comicbd.ttf", "ariblk.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


img = Image.new("RGBA", (64 * S, 64 * S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
sc = lambda pts: [(x * S, y * S) for x, y in pts]
# The tail first (edge colour a little wider), then the box over its top.
tail = [(28, 46)] + quad((28, 46), (20, 52), (7, 60)) + quad((7, 60), (14, 52), (14, 46))
d.polygon(sc([(x, y) for x, y in tail]), fill=EDGE)
inner = [(27, 45)] + quad((27, 45), (20, 50.5), (10, 57)) + quad((10, 57), (15, 51), (15, 45))
d.polygon(sc(inner), fill=GREEN)
d.rounded_rectangle([4 * S, 6 * S, 60 * S, 46 * S], radius=12 * S, fill=GREEN, outline=EDGE, width=2 * S)
d.rectangle([15.5 * S, 44 * S, 27 * S, 46.5 * S], fill=GREEN)  # open the box where the tail joins
d.text((32 * S, 27 * S), "R", font=font(32 * S), fill=CREAM, anchor="mm")

out = Path(__file__).resolve().parent.parent / "app" / "public" / "rambleboard.ico"
img.save(out, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
img.save(out.with_suffix(".png"))
print(out)
