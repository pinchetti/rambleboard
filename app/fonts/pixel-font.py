"""
Build Rambleboard Pixel, the Cyberpunk style's blocky computer font (slice 13).

Drawn for this project on a 5 x 7 grid (descenders two rows lower), then widened the way old
home computers did it: the outer and middle columns are two pixels wide, the others one, so
upright strokes are chunky and the letters stay open. MIT, like the rest of Rambleboard.

    pip install fonttools
    python app/fonts/pixel-font.py      # writes app/src/pixelFont.ts
"""
import base64
import pathlib

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

FAMILY = "Rambleboard Pixel"
COLS = [2, 1, 2, 1, 2]  # pixel widths of the five design columns
PX_W, PX_H = 80, 100    # font units per pixel (a little narrower than tall)
GAP = 2                 # pixels between letters
SPACE = 5               # pixels a space takes
BASE_ROW = 7            # rows 0-6 sit on the baseline; 7 and 8 hang below it

G = {
    " ": "",
    "A": ".###. #...# #...# ##### #...# #...# #...#",
    "B": "####. #...# #...# ####. #...# #...# ####.",
    "C": ".###. #...# #.... #.... #.... #...# .###.",
    "D": "####. #...# #...# #...# #...# #...# ####.",
    "E": "##### #.... #.... ####. #.... #.... #####",
    "F": "##### #.... #.... ####. #.... #.... #....",
    "G": ".###. #...# #.... #.### #...# #...# .####",
    "H": "#...# #...# #...# ##### #...# #...# #...#",
    "I": ".###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
    "J": "..### ...#. ...#. ...#. ...#. #..#. .##..",
    "K": "#...# #..#. #.#.. ##... #.#.. #..#. #...#",
    "L": "#.... #.... #.... #.... #.... #.... #####",
    "M": "#...# ##.## #.#.# #.#.# #...# #...# #...#",
    "N": "#...# #...# ##..# #.#.# #..## #...# #...#",
    "O": ".###. #...# #...# #...# #...# #...# .###.",
    "P": "####. #...# #...# ####. #.... #.... #....",
    "Q": ".###. #...# #...# #...# #.#.# #..#. .##.#",
    "R": "####. #...# #...# ####. #.#.. #..#. #...#",
    "S": ".#### #.... #.... .###. ....# ....# ####.",
    "T": "##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
    "U": "#...# #...# #...# #...# #...# #...# .###.",
    "V": "#...# #...# #...# #...# #...# .#.#. ..#..",
    "W": "#...# #...# #...# #.#.# #.#.# #.#.# .#.#.",
    "X": "#...# #...# .#.#. ..#.. .#.#. #...# #...#",
    "Y": "#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..",
    "Z": "##### ....# ...#. ..#.. .#... #.... #####",
    "a": "..... ..... .###. ....# .#### #...# .####",
    "b": "#.... #.... ####. #...# #...# #...# ####.",
    "c": "..... ..... .###. #.... #.... #...# .###.",
    "d": "....# ....# .#### #...# #...# #...# .####",
    "e": "..... ..... .###. #...# ##### #.... .###.",
    "f": "..##. .#..# .#... ###.. .#... .#... .#...",
    "g": "..... ..... .#### #...# #...# #...# .#### ....# .###.",
    "h": "#.... #.... #.##. ##..# #...# #...# #...#",
    "i": "..#.. ..... .##.. ..#.. ..#.. ..#.. .###.",
    "j": "...#. ..... ..##. ...#. ...#. ...#. ...#. #..#. .##..",
    "k": "#.... #.... #..#. #.#.. ##... #.#.. #..#.",
    "l": ".##.. ..#.. ..#.. ..#.. ..#.. ..#.. .###.",
    "m": "..... ..... ##.#. #.#.# #.#.# #.#.# #.#.#",
    "n": "..... ..... #.##. ##..# #...# #...# #...#",
    "o": "..... ..... .###. #...# #...# #...# .###.",
    "p": "..... ..... ####. #...# #...# #...# ####. #.... #....",
    "q": "..... ..... .#### #...# #...# #...# .#### ....# ....#",
    "r": "..... ..... #.##. ##..# #.... #.... #....",
    "s": "..... ..... .###. #.... .###. ....# ####.",
    "t": ".#... .#... ###.. .#... .#... .#..# ..##.",
    "u": "..... ..... #...# #...# #...# #..## .##.#",
    "v": "..... ..... #...# #...# #...# .#.#. ..#..",
    "w": "..... ..... #...# #...# #.#.# #.#.# .#.#.",
    "x": "..... ..... #...# .#.#. ..#.. .#.#. #...#",
    "y": "..... ..... #...# #...# #...# #...# .#### ....# .###.",
    "z": "..... ..... ##### ...#. ..#.. .#... #####",
    "0": ".###. #...# #..## #.#.# ##..# #...# .###.",
    "1": "..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.",
    "2": ".###. #...# ....# ...#. ..#.. .#... #####",
    "3": "##### ...#. ..#.. ...#. ....# #...# .###.",
    "4": "...#. ..##. .#.#. #..#. ##### ...#. ...#.",
    "5": "##### #.... ####. ....# ....# #...# .###.",
    "6": "..##. .#... #.... ####. #...# #...# .###.",
    "7": "##### ....# ...#. ..#.. .#... .#... .#...",
    "8": ".###. #...# #...# .###. #...# #...# .###.",
    "9": ".###. #...# #...# .#### ....# ...#. .##..",
    "!": "..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..",
    '"': ".#.#. .#.#. .#.#.",
    "#": ".#.#. .#.#. ##### .#.#. ##### .#.#. .#.#.",
    "$": "..#.. .#### #.#.. .###. ..#.# ####. ..#..",
    "%": "##... ##..# ...#. ..#.. .#... #..## ...##",
    "&": ".##.. #..#. #.#.. .#... #.#.# #..#. .##.#",
    "'": "..#.. ..#.. .#...",
    "(": "...#. ..#.. .#... .#... .#... ..#.. ...#.",
    ")": ".#... ..#.. ...#. ...#. ...#. ..#.. .#...",
    "*": "..... ..#.. #.#.# .###. #.#.# ..#.. .....",
    "+": "..... ..#.. ..#.. ##### ..#.. ..#.. .....",
    ",": "..... ..... ..... ..... ..... .##.. ..#.. .#...",
    "-": "..... ..... ..... ##### ..... ..... .....",
    ".": "..... ..... ..... ..... ..... .##.. .##..",
    "/": "..... ....# ...#. ..#.. .#... #.... .....",
    ":": "..... .##.. .##.. ..... .##.. .##.. .....",
    ";": "..... .##.. .##.. ..... .##.. ..#.. .#...",
    "<": "...#. ..#.. .#... #.... .#... ..#.. ...#.",
    "=": "..... ..... ##### ..... ##### ..... .....",
    ">": ".#... ..#.. ...#. ....# ...#. ..#.. .#...",
    "?": ".###. #...# ....# ...#. ..#.. ..... ..#..",
    "@": ".###. #...# ....# .##.# #.#.# #.#.# .###.",
    "[": ".###. .#... .#... .#... .#... .#... .###.",
    "\\": "..... #.... .#... ..#.. ...#. ....# .....",
    "]": ".###. ...#. ...#. ...#. ...#. ...#. .###.",
    "^": "..#.. .#.#. #...#",
    "_": "..... ..... ..... ..... ..... ..... #####",
    "`": ".#... ..#.. ...#.",
    "{": "...#. ..#.. ..#.. .#... ..#.. ..#.. ...#.",
    "|": "..#.. ..#.. ..#.. ..#.. ..#.. ..#.. ..#..",
    "}": ".#... ..#.. ..#.. ...#. ..#.. ..#.. .#...",
    "~": "..... ..... .#... #.#.# ...#. ..... .....",
}
# Typographers' quotes and dashes, as speech-to-text writes them.
G["’"] = G["'"]
G["‘"] = G["`"]
G["“"] = G['"']
G["”"] = G['"']
G["–"] = G["-"]
G["—"] = G["-"]
G["…"] = "..... ..... ..... ..... ..... ..... #.#.#"


def span(rows: str):
    """The first and last design column with ink (proportional spacing: no empty cell around an i)."""
    used = [c for r in rows.split() for c, v in enumerate(r) if v == "#"]
    return (min(used), max(used)) if used else (0, -1)


def advance(rows: str) -> int:
    a, b = span(rows)
    if b < a:
        return SPACE * PX_W
    return (sum(COLS[a : b + 1]) + GAP) * PX_W


def glyph(rows: str):
    pen = TTGlyphPen(None)
    grid = [r for r in rows.split()]
    first = span(rows)[0]
    x_of = [sum(COLS[:i]) - sum(COLS[:first]) for i in range(len(COLS) + 1)]
    # Horizontal runs per row, then stacked where the same run repeats on the next rows.
    runs = {}
    for r, row in enumerate(grid):
        c = 0
        while c < len(row):
            if row[c] == "#":
                s = c
                while c < len(row) and row[c] == "#":
                    c += 1
                runs.setdefault((s, c), []).append(r)
            else:
                c += 1
    for (s, e), rs in runs.items():
        rs.sort()
        start = prev = rs[0]
        for r in rs[1:] + [None]:
            if r is not None and r == prev + 1:
                prev = r
                continue
            x0, x1 = (x_of[s] + GAP / 2) * PX_W, (x_of[e] + GAP / 2) * PX_W
            y_top, y_bot = (BASE_ROW - start) * PX_H, (BASE_ROW - prev - 1) * PX_H
            pen.moveTo((x0, y_bot))
            pen.lineTo((x0, y_top))
            pen.lineTo((x1, y_top))
            pen.lineTo((x1, y_bot))
            pen.closePath()
            if r is not None:
                start = prev = r
    return pen.glyph()


def build() -> bytes:
    names = [".notdef"] + [f"uni{ord(ch):04X}" for ch in G]
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap({ord(ch): f"uni{ord(ch):04X}" for ch in G})
    glyphs = {".notdef": glyph("##### #...# #...# #...# #...# #...# #####")}
    for ch, rows in G.items():
        glyphs[f"uni{ord(ch):04X}"] = glyph(rows)
    fb.setupGlyf(glyphs)
    metrics = {".notdef": (advance("#####"), GAP // 2 * PX_W)}
    for ch, rows in G.items():
        metrics[f"uni{ord(ch):04X}"] = (advance(rows), GAP // 2 * PX_W)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=850, descent=-250)
    fb.setupNameTable({"familyName": FAMILY, "styleName": "Regular", "copyright": "Rambleboard contributors, MIT licence"})
    fb.setupOS2(sTypoAscender=850, sTypoDescender=-250, usWinAscent=850, usWinDescent=250, sxHeight=500, sCapHeight=700)
    fb.setupPost()
    from io import BytesIO
    out = BytesIO()
    fb.save(out)
    return out.getvalue()


if __name__ == "__main__":
    data = build()
    target = pathlib.Path(__file__).resolve().parents[1] / "src" / "pixelFont.ts"
    b64 = base64.b64encode(data).decode()
    target.write_text(
        "/** Rambleboard Pixel: the Cyberpunk style's blocky font, built by app/fonts/pixel-font.py. MIT. */\n"
        f"export const PIXEL_FAMILY = '{FAMILY}'\n"
        f"export const PIXEL_FONT = 'data:font/ttf;base64,{b64}'\n",
        encoding="utf-8",
    )
    print(f"{len(data)} bytes, {len(G)} glyphs -> {target}")
