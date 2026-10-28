"""진시황 (round-80 boss) from the user's own pixel-art reference (art/bosses_src/진시황.png, the user made it and said
it may be used as image input): his picture is the sprite; a klein edit gives the horses' other gallop phase, and only
the horses' legs are taken from it. Walk: 4 frames - legs A / B / A / B, the wheels turning a few degrees each frame.
    python boss80.py edit          # klein edit of the padded reference -> raw/boss_80_ref_k_NNNNN_.png (batch 4)
    python boss80.py frames N      # legs from edit render N -> 4 frames, 144 px wide -> ../enemies_atlas (+ boss_80_0..3)
    python boss80.py sheet         # preview: the frames at 1x and 4x next to 징기스칸 -> ../../docs/ui/boss80.png
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(ROOT, "art", "bosses_src", "진시황.png")
RAW = os.path.join(HERE, "raw")
PAD = os.path.join(RAW, "boss_80_ref.png")
ATLAS = os.path.join(ROOT, "art", "enemies_atlas")
W = 144  # 1.5x the other bosses' 96 px canvas
# in the padded 1024 square: the horses' legs (below their bellies) and the two wheels (center x, y, radius)
LEGS = (0.50, 0.62, 1.0, 0.86)  # x0, y0, x1, y1 as fractions of the padded square
WHEELS = [(0.191, 0.700, 0.115), (0.405, 0.670, 0.075)]


def padded():
    im = Image.open(SRC).convert("RGB")
    s = max(im.size)
    sq = Image.new("RGB", (s, s), (255, 255, 255))
    sq.paste(im, ((s - im.width) // 2, (s - im.height) // 2))
    return sq.resize((1024, 1024), Image.LANCZOS)


def edit():
    sys.path.insert(0, os.path.join(os.path.dirname(HERE), "units"))
    import gen_units as G
    os.makedirs(RAW, exist_ok=True)
    padded().save(PAD)
    G.RAW = RAW
    G.U = {"boss_80_ref": {"cat": "cavalry", "look": ""}}
    change = ("only the two horses' legs: put them in the opposite phase of the gallop (the front legs reaching forward and "
              "the hind legs stretched back where they were tucked, and tucked where they were stretched); the emperor, the "
              "chariot, the wheels, the horses' bodies and heads stay exactly where they are")
    G.run(G.klein("boss_80_ref", (os.path.basename(PAD), change)), "boss_80 legs")


def mask(im):
    """Everything but the white background: white connected to the border, and every enclosed pure-white gap (between
    the chariot's rails, the wheel spokes, the horses' legs) - the picture itself has no pure white."""
    a = np.asarray(im.convert("RGB")).astype(int)
    white = (a.min(axis=2) > 238)
    h, w = white.shape
    bg = np.zeros_like(white)
    stack = [(0, 0), (0, w - 1), (h - 1, 0), (h - 1, w - 1)]
    while stack:
        y, x = stack.pop()
        if y < 0 or x < 0 or y >= h or x >= w or bg[y, x] or not white[y, x]:
            continue
        bg[y, x] = True
        stack += [(y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)]
    gaps = a.min(axis=2) > 246
    return ~(bg | gaps)


def frames(n):
    base = padded()
    alt = Image.open(sorted(f for f in (os.path.join(RAW, x) for x in os.listdir(RAW)) if os.path.basename(f).startswith("boss_80_ref_k_"))[int(n) - 1]).convert("RGB").resize((1024, 1024))
    box = tuple(int(v * 1024) for v in LEGS)
    legs_b = base.copy()
    legs_b.paste(alt.crop(box), box[:2])
    out = []
    for k, legs in enumerate([base, legs_b, base, legs_b]):
        f = legs.copy()
        for cx, cy, r in WHEELS:  # the wheels turn: rotate their disc a little each frame
            c = (int(cx * 1024), int(cy * 1024))
            R = int(r * 1024)
            disc = base.crop((c[0] - R, c[1] - R, c[0] + R, c[1] + R)).rotate(-k * 9, resample=Image.NEAREST, fillcolor=(255, 255, 255))
            m = Image.new("L", disc.size, 0)
            ImageDraw.Draw(m).ellipse((2, 2, 2 * R - 2, 2 * R - 2), fill=255)
            f.paste(disc, (c[0] - R, c[1] - R), m)
        out.append(f)
    # one crop for all frames (the union of the sprite), then down to W px wide, area-averaged, alpha from the mask
    ms = [mask(f) for f in out]
    union = np.any(ms, axis=0)
    rows, cols = np.where(union.any(axis=1))[0], np.where(union.any(axis=0))[0]
    crop = (cols[0], rows[0], cols[-1] + 1, rows[-1] + 1)
    H = round((crop[3] - crop[1]) * W / (crop[2] - crop[0]))
    sprites = []
    for f, m in zip(out, ms):
        rgba = f.convert("RGBA")
        rgba.putalpha(Image.fromarray((m * 255).astype(np.uint8)))
        small = rgba.crop(crop).resize((W, H), Image.BOX)
        a = np.asarray(small).copy()
        a[..., 3] = np.where(a[..., 3] > 110, 255, 0)  # crisp pixel edges
        sprites.append(Image.fromarray(a))
    add_to_atlas(sprites)
    return sprites


def add_to_atlas(sprites):
    meta = json.load(open(ATLAS + ".json", encoding="utf-8"))
    sheet = Image.open(ATLAS + ".webp").convert("RGBA")
    for k in [k for k in meta["frames"] if k.startswith("boss_80")]:
        del meta["frames"][k]
    # a new strip below the current sheet (every existing frame stays pixel for pixel)
    y0 = sheet.height + 1
    h = max(s.height for s in sprites)
    big = Image.new("RGBA", (sheet.width, y0 + h), (0, 0, 0, 0))
    big.paste(sheet, (0, 0))
    for i, s in enumerate(sprites):
        x = i * (W + 1)
        big.paste(s, (x, y0))
        meta["frames"][f"boss_80_{i}"] = {"frame": {"x": x, "y": y0, "w": s.width, "h": s.height}, "rotated": False, "trimmed": False,
                                          "spriteSourceSize": {"x": 0, "y": 0, "w": s.width, "h": s.height}, "sourceSize": {"w": s.width, "h": s.height}}
    meta["meta"]["size"] = {"w": big.width, "h": big.height}
    big.save(ATLAS + ".webp", lossless=True)
    json.dump(meta, open(ATLAS + ".json", "w", encoding="utf-8"), indent=1)
    print("atlas", big.size, "+ boss_80_0..3", sprites[0].size)


def sheet():
    meta = json.load(open(ATLAS + ".json", encoding="utf-8"))["frames"]
    atlas = Image.open(ATLAS + ".webp").convert("RGBA")
    cut = lambda k: atlas.crop((meta[k]["frame"]["x"], meta[k]["frame"]["y"], meta[k]["frame"]["x"] + meta[k]["frame"]["w"], meta[k]["frame"]["y"] + meta[k]["frame"]["h"]))
    fr = [cut(f"boss_80_{i}") for i in range(4)]
    gk = cut("boss_70")
    S = 4
    out = Image.new("RGBA", (S * (W * 4 + 30) + S * 100, S * max(f.height for f in fr) + 40 + 150), (236, 228, 210, 255))
    for i, f in enumerate(fr):
        out.alpha_composite(f.resize((f.width * S, f.height * S), Image.NEAREST), (i * (W * S + 30), 0))
    y = S * max(f.height for f in fr) + 20
    out.alpha_composite(fr[0], (0, y))
    out.alpha_composite(gk, (W + 20, y + fr[0].height - gk.height))
    path = os.path.join(ROOT, "docs", "ui", "boss80.png")
    out.save(path)
    print("sheet", path)


if __name__ == "__main__":
    cmd, *rest = sys.argv[1:]
    {"edit": lambda: edit(), "frames": lambda: frames(rest[0]), "sheet": lambda: sheet()}[cmd]()
