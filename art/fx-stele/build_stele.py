"""광개토대왕릉비 sprite (Codex sheet 2026-11-21; docs/credits.md) -> art/fx-stele/stele.webp: 4 frames left to right -
intact, cracked, crumbling, rubble - each on the same canvas, bottom-centre anchor (the base at the bottom middle).
Raw: D:/ai-game/_art_tests/codex-image/stele/out/raw/stele.png (5x2 on #00FF00; take A = cells 0, 1, 2, rubble = 9).
Run: py -3.13 art/fx-stele/build_stele.py"""
import json
import os
import numpy as np
from PIL import Image
from scipy import ndimage

RAW = r"D:\ai-game\_art_tests\codex-image\stele\out\raw\stele.png"
OUT = os.path.dirname(os.path.abspath(__file__))
CELLS = [0, 1, 2, 9]
H = 160  # frame height (px, about 2.4 tiles at 1x: drawn smaller in game)


def key(cell):
    a = np.asarray(cell.convert("RGB")).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    gr = g - np.maximum(r, b)
    al = np.clip(255 - (gr - 40) * 255 / 80, 0, 255)
    al[(g > 200) & (r < 90) & (b < 90)] = 0
    out = a.copy()
    out[..., 1] = np.where(gr > 0, np.maximum(r, b), g)
    rgba = np.dstack([out, al]).astype(np.uint8)
    lab, n = ndimage.label(rgba[..., 3] > 24)
    if n > 1:
        sizes = ndimage.sum(np.ones(lab.shape), lab, range(1, n + 1))
        for k, sz in enumerate(sizes, 1):
            if sz < 0.002 * sizes.max():
                rgba[lab == k, 3] = 0
    return Image.fromarray(rgba)


raw = Image.open(RAW).convert("RGB")
W0, H0 = raw.size
cut = []
for i in CELLS:
    c, r = i % 5, i // 5
    cell = raw.crop((round(W0 * c / 5) + 2, round(H0 * r / 2) + 2, round(W0 * (c + 1) / 5) - 2, round(H0 * (r + 1) / 2) - 2))
    cut.append(key(cell))
# one scale for all (from the intact frame's height), each frame's base at the same bottom line, centred on its base
bbox = [np.argwhere(np.asarray(im)[..., 3] > 24) for im in cut]
top0, bot0 = bbox[0][:, 0].min(), bbox[0][:, 0].max()
s = (H - 6) / (bot0 - top0 + 1)
FW = 0
frames = []
for im, bb in zip(cut, bbox):
    y0, y1 = bb[:, 0].min(), bb[:, 0].max()
    x0, x1 = bb[:, 1].min(), bb[:, 1].max()
    piece = im.crop((x0, y0, x1 + 1, y1 + 1))
    piece = piece.resize((max(1, round(piece.width * s)), max(1, round(piece.height * s))), Image.LANCZOS)
    frames.append(piece)
    FW = max(FW, piece.width)
FW += 8
sheet = Image.new("RGBA", (FW * len(frames), H), (0, 0, 0, 0))
for k, p in enumerate(frames):
    sheet.alpha_composite(p, (k * FW + (FW - p.width) // 2, H - 2 - p.height))
sheet.save(os.path.join(OUT, "stele.webp"), "WEBP", quality=90, method=6)
json.dump({"frameWidth": FW, "frameHeight": H, "frames": ["intact", "cracked", "crumbling", "rubble"]}, open(os.path.join(OUT, "stele.json"), "w"), indent=1)
print(FW, H)
