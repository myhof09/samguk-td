"""The lobby / room-creation UI art (Codex sheets, 2026-11-21; docs/credits.md) -> src/assets/ui/gpt/*.webp.
Raw sheets: D:/ai-game/_art_tests/codex-image/samguk-ui/out/raw (5x2 item grids on #00FF00) and bg/camp_bg_raw.png.
Every cell keyed (green out, despilled, all parts kept), cropped, fitted into its 2x box (centered); the camp picture
resized. Run: py -3.13 art/ui/lobby_art/build_lobby_art.py"""
import os
import numpy as np
from PIL import Image

SRC = r"D:\ai-game\_art_tests\codex-image\samguk-ui"
OUT = os.path.join(os.path.dirname(__file__), "..", "..", "..", "src", "assets", "ui", "gpt")
SHEETS = {
    "ui_lobby_a": ["lobby_emblem", "lobby_cornerflag", "act_mkroom", "act_daily", "act_quick", "act_solo", "nav_records", "nav_ranking", "nav_credits", "nav_gate"],
    "ui_modes": ["mode_solo", "mode_hex", "mode_vs", None, None, None, None, None, "mode_co2", "mode_co4"],
}
BOX = {"lobby_emblem": (96, 112), "lobby_cornerflag": (64, 80)}
BOX.update({k: (64, 64) for k in ("act_mkroom", "act_daily", "act_quick", "act_solo")})
BOX.update({k: (56, 56) for k in ("nav_records", "nav_ranking", "nav_credits", "nav_gate")})
BOX.update({k: (72, 72) for k in ("mode_solo", "mode_hex", "mode_vs", "mode_co2", "mode_co4")})


def key(cell):
    a = np.asarray(cell.convert("RGB")).astype(np.int32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    greenness = g - np.maximum(r, b)
    alpha = np.clip(255 - (greenness - 40) * 255 / 80, 0, 255)          # >=120 green-over-rest: gone; <=40: kept
    alpha[(g > 200) & (r < 90) & (b < 90)] = 0
    out = a.copy()
    spill = greenness > 0                                               # despill: green down to max(r, b)
    out[..., 1] = np.where(spill, np.maximum(r, b), g)
    rgba = np.dstack([out, alpha]).astype(np.uint8)
    from scipy import ndimage
    lab, n = ndimage.label(rgba[..., 3] > 24)
    if n > 1:                                                           # specks (< 0.5% of the main shape) go
        sizes = ndimage.sum(np.ones(lab.shape), lab, range(1, n + 1))
        for k, sz in enumerate(sizes, 1):
            if sz < 0.005 * sizes.max():
                rgba[lab == k, 3] = 0
    img = Image.fromarray(rgba)
    al = np.asarray(img)[..., 3]
    ys, xs = np.nonzero(al > 24)
    return img.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))


def fit(img, box):
    w, h = box
    s = min(w / img.width, h / img.height)
    im = img.resize((max(1, round(img.width * s)), max(1, round(img.height * s))), Image.LANCZOS)
    c = Image.new("RGBA", box, (0, 0, 0, 0))
    c.alpha_composite(im, ((w - im.width) // 2, (h - im.height) // 2))
    return c


os.makedirs(OUT, exist_ok=True)
for sheet, names in SHEETS.items():
    raw = Image.open(os.path.join(SRC, "out", "raw", sheet + ".png")).convert("RGB")
    W, H = raw.size
    for i, name in enumerate(names):
        if not name:
            continue
        c, r = i % 5, i // 5
        cell = raw.crop((round(W * c / 5) + 4, round(H * r / 2) + 4, round(W * (c + 1) / 5) - 4, round(H * (r + 1) / 2) - 4))
        fit(key(cell), BOX[name]).save(os.path.join(OUT, name + ".webp"), "WEBP", quality=92, method=6)
bg = Image.open(os.path.join(SRC, "bg", "camp_bg_raw.png")).convert("RGB").resize((786, 1179), Image.LANCZOS)
bg.save(os.path.join(OUT, "camp_bg.webp"), "WEBP", quality=80, method=6)
print("ok")
