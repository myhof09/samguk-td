"""The 조선 / 일본 조합 illustrations from the user's four GPT sheets (art/ref/조선조합1.png, 조선조합2.png, 일본조합1.png,
일본조합2.png; made by the user, 2026-11-01; each = two square cells side by side, left then right): each cell is cut out
(art/ref/gpt-events/combo_<id>.png, as for the other GPT cards) and made into the card exactly like the others
(gencombo.card: 575x421 from the middle, the red seal with the event's four hanja drawn in code) -> art/events/combo_<id>.png.
    <ComfyUI python> art/tools/gencombo_sheets.py
The originals in art/ref/ are only read: nothing imports them, so they are not in the bundle."""
import os, sys

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gencombo  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
REF = os.path.join(ROOT, "art", "ref")
CELLS = os.path.join(REF, "gpt-events")
SHEETS = {"조선조합1": ["imjin", "haengju"], "조선조합2": ["uibyeong", "samdo"], "일본조합1": ["kawanakajima", "tokugawa"], "일본조합2": ["nagashino", "sengoku"]}
HAN = {"imjin": ("임진 3대첩", "壬辰大捷"), "haengju": ("행주의 화약", "幸州火藥"), "uibyeong": ("홍의장군과 의병", "紅衣義兵"), "samdo": ("삼도 수군", "三道水軍"),
       "kawanakajima": ("가와나카지마", "川中島戰"), "tokugawa": ("도쿠가와 가신단", "德川家臣"), "nagashino": ("나가시노", "長篠合戰"), "sengoku": ("전국의 창", "戰國之槍")}
for cid, (ko, han) in HAN.items():
    gencombo.COMBOS[cid] = (ko, han, "")


def content_box(a):
    """The painting inside a half of the sheet: the rows / columns that are not white (the frame's thin line is cut off by the inset)."""
    dark = a.min(axis=2) < 235
    ys, xs = np.where(dark)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def main():
    for sheet, ids in SHEETS.items():
        im = Image.open(os.path.join(REF, f"{sheet}.png")).convert("RGB")
        a = np.asarray(im)
        mid = a.shape[1] // 2
        for cid, (x0, x1) in zip(ids, [(0, mid), (mid, a.shape[1])]):
            bx0, by0, bx1, by1 = content_box(a[:, x0:x1])
            inset = 8
            cell = im.crop((x0 + bx0 + inset, by0 + inset, x0 + bx1 - inset, by1 - inset))
            src = os.path.join(CELLS, f"combo_{cid}.png")
            cell.save(src)
            out = os.path.join(gencombo.OUT, f"combo_{cid}.png")
            gencombo.card(cid, src, clean=False).save(out, optimize=True)
            print(sheet, cid, cell.size, "->", out)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
