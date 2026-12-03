#!/usr/bin/env python3
"""
Bakes solo and pair icons for every species (plus the predator) into one atlas.

Output:
  src/assets/animals.png         atlas, square frames of FRAME px
  src/data/animal-icons.json     { frameSize, frames: { species: { solo, pair } }, predator }
  icon-sheet.png (optional, --sheet PATH)  labelled preview of every icon

Artwork comes from Noto Color Emoji (SIL Open Font License 1.1), so icons look
the same on every device instead of depending on each platform's emoji font.

Requires: Pillow built with libraqm (for the raven's ZWJ sequence) and
NotoColorEmoji.ttf. Usage: python3 scripts/generate_icons.py [--sheet out.png]
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SPECIES_FILE = ROOT / "src/data/species.json"
ATLAS_OUT = ROOT / "src/assets/animals.png"
MAP_OUT = ROOT / "src/data/animal-icons.json"
EMOJI_FONT = "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf"

FRAME = 192  # final frame size; one frame = one board cell
SS = 3  # supersampling factor for smooth edges
COLUMNS = 8
GOLD = (244, 185, 66, 255)
WHITE = (255, 255, 255, 255)

_font = ImageFont.truetype(EMOJI_FONT, 109, layout_engine=ImageFont.Layout.RAQM)
_glyph_cache: dict[str, Image.Image] = {}


def hex_rgba(h: str) -> tuple[int, int, int, int]:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def glyph(emoji: str) -> Image.Image:
    """Emoji rendered once at the font's native size, trimmed to its pixels."""
    if emoji not in _glyph_cache:
        im = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        ImageDraw.Draw(im).text((10, 10), emoji, font=_font, embedded_color=True)
        _glyph_cache[emoji] = im.crop(im.getbbox())
    return _glyph_cache[emoji]


def paste_glyph(canvas: Image.Image, emoji: str, cx: float, cy: float, size: float, mirror=False) -> None:
    g = glyph(emoji)
    scale = size / max(g.width, g.height)
    g = g.resize((max(1, round(g.width * scale)), max(1, round(g.height * scale))), Image.LANCZOS)
    if mirror:
        g = g.transpose(Image.FLIP_LEFT_RIGHT)
    canvas.alpha_composite(g, (round(cx - g.width / 2), round(cy - g.height / 2)))


def finish(big: Image.Image) -> Image.Image:
    return big.resize((FRAME, FRAME), Image.LANCZOS)


def solo_icon(emoji: str, color: str) -> Image.Image:
    S = FRAME * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = 0.38 * S
    c = S / 2
    d.ellipse((c - r, c - r, c + r, c + r), fill=hex_rgba(color), outline=WHITE, width=round(0.032 * S))
    paste_glyph(im, emoji, c, c + 0.01 * S, 0.54 * S)
    return finish(im)


def pair_icon(emoji: str, color: str) -> Image.Image:
    """Two animals facing each other on a gold-rimmed pill, with a heart."""
    S = FRAME * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w, h = 0.92 * S, 0.62 * S
    x0, y0 = (S - w) / 2, (S - h) / 2 + 0.03 * S
    d.rounded_rectangle((x0, y0, x0 + w, y0 + h), radius=h / 2, fill=hex_rgba(color), outline=GOLD, width=round(0.032 * S))
    cy = y0 + h / 2 + 0.01 * S
    # Noto animals mostly face left: mirror the left one so the pair faces inward.
    paste_glyph(im, emoji, S / 2 - 0.2 * S, cy, 0.4 * S, mirror=True)
    paste_glyph(im, emoji, S / 2 + 0.2 * S, cy, 0.4 * S)
    paste_glyph(im, "❤️", S / 2, y0 + 0.01 * S, 0.17 * S)
    return finish(im)


def predator_icon(emoji: str, color: str) -> Image.Image:
    """Dark badge inside a spiky red ring so it reads as danger at a glance."""
    S = FRAME * SS
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = S / 2
    spikes, r_out, r_in = 14, 0.47 * S, 0.39 * S
    pts = []
    for i in range(spikes * 2):
        a = math.pi * i / spikes - math.pi / 2
        r = r_out if i % 2 == 0 else r_in
        pts.append((c + r * math.cos(a), c + r * math.sin(a)))
    d.polygon(pts, fill=(214, 64, 52, 255))
    r = 0.36 * S
    d.ellipse((c - r, c - r, c + r, c + r), fill=hex_rgba(color), outline=(255, 214, 200, 255), width=round(0.022 * S))
    paste_glyph(im, emoji, c, c + 0.01 * S, 0.52 * S)
    return finish(im)


def main() -> None:
    data = json.loads(SPECIES_FILE.read_text())
    frames: list[tuple[str, Image.Image]] = []
    mapping: dict[str, dict[str, int]] = {}
    for sid, sp in data["species"].items():
        mapping[sid] = {"solo": len(frames), "pair": len(frames) + 1}
        frames.append((f"{sp['name']}", solo_icon(sp["emoji"], sp["color"])))
        frames.append((f"{sp['name']} pair", pair_icon(sp["emoji"], sp["color"])))
    pred = data["predator"]
    predator_frame = len(frames)
    frames.append((f"{pred['name']} (predator)", predator_icon(pred["emoji"], pred["color"])))

    rows = math.ceil(len(frames) / COLUMNS)
    atlas = Image.new("RGBA", (COLUMNS * FRAME, rows * FRAME), (0, 0, 0, 0))
    for i, (_, im) in enumerate(frames):
        atlas.alpha_composite(im, ((i % COLUMNS) * FRAME, (i // COLUMNS) * FRAME))
    ATLAS_OUT.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(ATLAS_OUT, optimize=True)
    MAP_OUT.write_text(
        json.dumps({"frameSize": FRAME, "frames": mapping, "predator": predator_frame}, indent=2) + "\n"
    )
    print(f"wrote {ATLAS_OUT.relative_to(ROOT)} ({len(frames)} frames, {ATLAS_OUT.stat().st_size // 1024} KB)")

    if "--sheet" in sys.argv:
        out = Path(sys.argv[sys.argv.index("--sheet") + 1])
        write_sheet(data, frames, mapping, predator_frame, out)


def write_sheet(data, frames, mapping, predator_frame, out: Path) -> None:
    """Preview: one row per species, solo then pair, on a board-coloured tile."""
    label_font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 22)
    cell, label_w, cols = 150, 190, 3
    entries = [(sp["name"], mapping[sid]) for sid, sp in data["species"].items()]
    rows = math.ceil(len(entries) / cols) + 1
    W = cols * (label_w + cell * 2 + 30)
    sheet = Image.new("RGBA", (W, rows * (cell + 12) + 20), (246, 231, 200, 255))
    d = ImageDraw.Draw(sheet)
    for i, (name, fr) in enumerate(entries):
        x = (i % cols) * (label_w + cell * 2 + 30) + 15
        y = (i // cols) * (cell + 12) + 15
        d.text((x, y + cell / 2 - 12), name, fill=(58, 42, 30, 255), font=label_font)
        for j, key in enumerate(("solo", "pair")):
            sheet.alpha_composite(frames[fr[key]][1].resize((cell, cell), Image.LANCZOS), (x + label_w + j * cell, y))
    y = (rows - 1) * (cell + 12) + 15
    d.text((15, y + cell / 2 - 12), "Predator (wolf)", fill=(122, 46, 46, 255), font=label_font)
    sheet.alpha_composite(frames[predator_frame][1].resize((cell, cell), Image.LANCZOS), (15 + label_w, y))
    sheet.convert("RGB").save(out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
