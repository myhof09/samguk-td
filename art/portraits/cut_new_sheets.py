"""The 조선 / 일본 generals from the user's four GPT sheets (art/ref/조선1.png, 조선2.png, 일본1.png, 일본2.png; made by
the user, 2026-11-01): grid cells detected from the sheet's thin border lines, each cell cut out with BiRefNet (ComfyUI
running; the same mask as cut_gpt_sheets.py), small detached parts (weapon tips) joined to the figure ->
art/generals_src/<이름>-공격.png (the source of every other step). Then, in order:
    python cut_new_sheets.py                 cells + cutouts (+ a check sheet docs/gpt_cut_check_new.png)
    anime-face venv: python detect_faces.py  face boxes -> faces.json
    python build_portraits.py <ids>          src/assets/portraits/<id>.webp (144 px, transparent, the same framing as every portrait)
    python ../units/build_gpt_sprites.py <ids>   art/sprites/generals/<id>.png (the in-field sprites)
The originals in art/ref/ are only read here: nothing imports them, so they are not in the bundle.
"""
import os, sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "units"))
from cut_gpt_sheets import characters  # noqa: E402  (also puts art/ref/approved on the path)
from build_v4 import mask_of  # noqa: E402

REF = os.path.join(ROOT, "art", "ref")
SRC = os.path.join(ROOT, "art", "generals_src")
CELLS = os.path.join(HERE, "raw", "cells")

# sheet -> (columns, rows, names left to right, top row first)
SHEETS = {
    "조선1": (4, 2, ["이성계", "권율", "곽재우", "김시민", "이억기", "변이중", "김덕령"]),
    "조선2": (3, 2, ["정운", "사명대사", "정기룡", "류성룡", "이장손"]),
    "일본1": (4, 2, ["오다 노부나가", "우에스기 겐신", "다케다 신겐", "혼다 다다카쓰", "사나다 유키무라", "모리 모토나리", "도쿠가와 이에야스"]),
    "일본2": (3, 2, ["핫토리 한조", "야마가타 마사카게", "이이 나오마사", "사이카 마고이치", "시바타 가쓰이에", "야마모토 간스케"]),
}


def cuts(gray, n, axis):
    """Cell borders along an axis: n equal parts, each inner border snapped (within 14 px) to the thin grey line that runs
    the whole sheet: the darkest line whose pixels are all alike (a row / column through the art varies a lot, white is
    not dark). (The first version took the darkest row, which cut straight through the horses' legs.)"""
    length = gray.shape[1] if axis == 0 else gray.shape[0]
    out = [0]
    for k in range(1, n):
        e = int(round(k * length / n))
        best, at = 0.0, e
        for p in range(max(1, e - 14), min(length - 2, e + 14)):
            line = gray[:, p] if axis == 0 else gray[p, :]
            if line.std() < 14 and 255 - line.mean() > best:
                best, at = 255 - line.mean(), p
        out.append(at)
    out.append(length)
    return out


def main():
    os.makedirs(CELLS, exist_ok=True)
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 26)
    checks = []
    for sheet, (cols, rows, names) in SHEETS.items():
        path = os.path.join(REF, f"{sheet}.png")
        im = Image.open(path).convert("RGB")
        rgb = np.asarray(im)
        gray = rgb.mean(axis=2)
        xs, ys = cuts(gray, cols, 0), cuts(gray, rows, 1)
        print(sheet, 'borders x', xs, 'y', ys)
        check = im.convert("RGBA")
        d = ImageDraw.Draw(check)
        k = 0
        for r in range(rows):
            for c in range(cols):
                if k >= len(names):
                    break
                name = names[k]
                m = 4  # inside the border line
                x0, x1, y0, y1 = xs[c] + m, xs[c + 1] - m, ys[r] + m, ys[r + 1] - m
                cell = rgb[y0:y1, x0:x1]
                cpath = os.path.join(CELLS, f"{sheet}_{k}.png")
                Image.fromarray(cell).save(cpath)
                mask = mask_of(cpath)  # BiRefNet (ComfyUI), cached as <cell>_mask.png
                ys_, ye, xs_, xe, cm = characters(mask, 1)[0]
                pad = 4
                ys_, xs_ = max(0, ys_ - pad), max(0, xs_ - pad)
                ye, xe = min(cell.shape[0] - 1, ye + pad), min(cell.shape[1] - 1, xe + pad)
                cut = np.dstack([cell, cm.astype(np.uint8) * 255])[ys_:ye + 1, xs_:xe + 1]
                Image.fromarray(cut, "RGBA").save(os.path.join(SRC, f"{name}-공격.png"))
                d.rectangle([x0 + xs_, y0 + ys_, x0 + xe, y0 + ye], outline=(255, 0, 0, 255), width=2)
                d.text((x0 + 6, y0 + 4), f"{k + 1} {name}", fill=(255, 0, 0, 255), font=font, stroke_width=3, stroke_fill=(255, 255, 255, 255))
                print(sheet, k + 1, name, cell.shape[:2], "->", cut.shape[:2])
                k += 1
        checks.append(check.convert("RGB"))
    w = max(c.width for c in checks)
    out = Image.new("RGB", (w, sum(c.height for c in checks)), (255, 255, 255))
    y = 0
    for c in checks:
        out.paste(c, (0, y))
        y += c.height
    out.resize((out.width // 2, out.height // 2)).save(os.path.join(ROOT, "docs", "gpt_cut_check_new.png"))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
