"""The 조선 / 일본 weapons from the user's four GPT weapon sheets (art/ref/조선무기1.png, 조선무기2.png, 일본무기1.png,
일본무기2.png; made by the user, 2026-11-01; black background, one weapon per cell, in the order of the portrait sheets):
equal grid cells (the sheets' grey border lines are cut away by an inset), each cell cut out with BiRefNet (ComfyUI
running) -> art/ref/gpt-weapons/<장수명>.png (transparent). Then `python cut_weapons.py` makes src/assets/weapons/<id>.png and
large/<id>.webp as for every weapon. No redraw. The originals in art/ref/ are only read: they are not in the bundle.
    python cut_new_weapon_sheets.py
"""
import os, sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of  # noqa: E402

REF = os.path.join(ROOT, "art", "ref")
OUT = os.path.join(REF, "gpt-weapons")
CELLS = os.path.join(HERE, "raw")

# sheet -> (columns, rows, general names left to right, top row first)
SHEETS = {
    "조선무기1": (4, 2, ["이성계", "권율", "곽재우", "김시민", "이억기", "변이중", "김덕령"]),
    "조선무기2": (3, 2, ["정운", "사명대사", "정기룡", "류성룡", "이장손"]),
    "일본무기1": (3, 2, ["오다 노부나가", "우에스기 겐신", "다케다 신겐", "혼다 다다카쓰", "사나다 유키무라", "모리 모토나리"]),
    "일본무기2": (4, 2, ["도쿠가와 이에야스", "핫토리 한조", "야마가타 마사카게", "이이 나오마사", "사이카 마고이치", "시바타 가쓰이에", "야마모토 간스케"]),
}
INSET = 10


def main():
    os.makedirs(CELLS, exist_ok=True)
    for sheet, (cols, rows, names) in SHEETS.items():
        rgb = np.asarray(Image.open(os.path.join(REF, f"{sheet}.png")).convert("RGB"))
        h, w = rgb.shape[:2]
        k = 0
        for r in range(rows):
            for c in range(cols):
                if k >= len(names):
                    break
                x0, x1 = round(c * w / cols) + INSET, round((c + 1) * w / cols) - INSET
                y0, y1 = round(r * h / rows) + INSET, round((r + 1) * h / rows) - INSET
                cell = rgb[y0:y1, x0:x1]
                path = os.path.join(CELLS, f"{sheet}_{k}.png")
                Image.fromarray(cell).save(path)
                m = mask_of(path)  # BiRefNet, cached as <cell>_mask.png
                out = np.dstack([cell, m.astype(np.uint8) * 255])
                Image.fromarray(out, "RGBA").save(os.path.join(OUT, f"{names[k]}.png"))
                print(sheet, k + 1, names[k], f"mask {m.mean():.2f}")
                k += 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
