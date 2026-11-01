"""산해경 (rounds 91-100) art from the user's GPT sheets (art/ref, the user's own: kept as is, cut and scaled only):
    일반괴수5종.png   3x2 panels, left to right, top row first: 구미호, 필방, 상류, 삼족오, 청동 형제 (the 6th is empty)
    사흉중간보스.png  2x2: 도철, 혼돈, 도올, 궁기
    치우천왕.png      one image: the round-100 boss
The sheets are opaque (dark panels): each panel is cut a little inside its frame and BiRefNet (ComfyUI, mask_of)
takes the figure out. Sizes like cut_wukong / build_enemies.build_gpt at 2x: enemies 80 px head -> feet on a 96 px
base, 사흉 120 px (1.5x), 치우천왕 168 px on 192 (2x, like every boss).
    python art/enemies/cut_shanhai.py   -> shanhai_<kind> and boss_100 added to art/enemies_atlas.webp/.json (others kept
                                           pixel for pixel), docs/shanhai_sheet.png
"""
import json, os, sys

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
REF = os.path.join(ROOT, "art", "ref")
RAW = os.path.join(HERE, "raw")
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art", "units"))
sys.path.insert(0, os.path.join(REF, "approved"))
import build_enemies as BE  # noqa: E402
import build_gpt_sprites as G  # noqa: E402
from build_v4 import mask_of  # noqa: E402

# (sheet, panel columns, panel rows, ids in reading order)
SHEETS = [
    ("일반괴수5종.png", [(4, 439), (447, 883), (892, 1325)], [(5, 587), (595, 1178)], ["fox", "bifang", "xiangliu", "crow", "brother"]),
    ("사흉중간보스.png", [(4, 623), (631, 1250)], [(5, 623), (632, 1250)], ["taotie", "hundun", "taowu", "qiongqi"]),
    ("치우천왕.png", [(0, 1254)], [(0, 1254)], ["boss_100"]),
]
INSET = 12  # the panel frame


def cutout(im, name):
    """BiRefNet on the panel; the biggest figure and the parts near it (tails, flames, weapons) kept."""
    src = os.path.join(RAW, f"{name}_src.png")
    im.save(src)
    m = mask_of(src)
    lab, n = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    big = int(np.argmax(sizes)) + 1
    keep = lab == big
    d = ndimage.distance_transform_edt(~keep)
    for i in range(1, n + 1):
        part = lab == i
        if i != big and sizes[i - 1] >= 40 and d[part].min() < 25:
            keep |= part
    a = np.asarray(im.convert("RGBA")).copy()
    a[..., 3] = np.where(keep, 255, 0)
    ys, xs = np.where(keep)
    out = Image.fromarray(a[ys.min():ys.max() + 1, xs.min():xs.max() + 1], "RGBA")
    p = os.path.join(RAW, f"{name}_cut.png")
    out.save(p)
    return p


def main():
    os.makedirs(RAW, exist_ok=True)
    new = {}
    for sheet, cols, rows, ids in SHEETS:
        im = Image.open(os.path.join(REF, sheet)).convert("RGB")
        panels = [(c, r) for r in rows for c in cols]
        for uid, ((x0, x1), (y0, y1)) in zip(ids, panels):
            k = 0 if uid == "boss_100" else INSET
            name = uid if uid.startswith("boss_") else f"shanhai_{uid}"
            p = cutout(im.crop((x0 + k, y0 + k, x1 - k, y1 - k)), name)
            if uid == "boss_100":
                new[name] = np.asarray(G.sprite(p, ch=168, base=2 * BE.BN, feet_rows=8)).copy()
            else:
                fiend = sheet.startswith("사흉")
                new[name] = np.asarray(G.sprite(p, ch=120 if fiend else 80, base=2 * BE.N, feet_rows=6)).copy()
    # the atlas: every existing frame exactly as it is, the new ones added (or replaced)
    at = np.asarray(Image.open(os.path.join(ROOT, "art", "enemies_atlas.webp")).convert("RGBA"))
    frames = {}
    for kname, v in json.load(open(os.path.join(ROOT, "art", "enemies_atlas.json")))["frames"].items():
        fr = v["frame"]
        if kname not in new:
            frames[kname] = at[fr["y"]:fr["y"] + fr["h"], fr["x"]:fr["x"] + fr["w"]].copy()
    frames.update(new)
    sh, pos = BE.pack(frames)
    out = os.path.join(ROOT, "art", "enemies_atlas.webp")
    sh.save(out, "WEBP", lossless=True, method=6)
    js = {"frames": {n: {"frame": {"x": x, "y": y, "w": w, "h": h}, "rotated": False, "trimmed": False,
                         "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h}, "sourceSize": {"w": w, "h": h}}
                     for n, (x, y, w, h) in pos.items()},
          "meta": {"image": "enemies_atlas.webp", "size": {"w": sh.width, "h": sh.height}, "scale": "1"}}
    json.dump(js, open(os.path.join(ROOT, "art", "enemies_atlas.json"), "w"), indent=1)
    print("atlas", sh.size, os.path.getsize(out) // 1024, "KB,", len(frames), "frames;", ", ".join(f"{k} {v.shape[1]}x{v.shape[0]}" for k, v in new.items()))
    # a review sheet on green, with 손오공 and a 우마왕 for scale
    show = {**{k: frames[k] for k in ("wukong_bull", "boss_90") if k in frames}, **new}
    W = sum(v.shape[1] for v in show.values()) + 10 * len(show)
    Hh = max(v.shape[0] for v in show.values())
    rv = Image.new("RGBA", (W, Hh), (40, 90, 40, 255))
    x = 0
    for v in show.values():
        rv.alpha_composite(Image.fromarray(v, "RGBA"), (x, Hh - v.shape[0]))
        x += v.shape[1] + 10
    rv.save(os.path.join(ROOT, "docs", "shanhai_sheet.png"))


def portrait():
    sys.path.insert(0, os.path.join(ROOT, "art", "portraits"))
    import build_portraits as BP
    src = os.path.join(RAW, "boss_100_portrait_src.png")
    Image.open(os.path.join(REF, "치우초상.png")).convert("RGBA").save(src)
    BP.MANUAL["boss_100_portrait_src.png"] = [490, 270, 790, 555]  # brow ridge to mouth, the mask's width
    BP.portrait(src, "boss_100").convert("RGB").save(os.path.join(ROOT, "src", "assets", "portraits", "boss_100.webp"), "WEBP", quality=92)


if __name__ == "__main__":
    portrait() if sys.argv[1:] == ["portrait"] else main()
