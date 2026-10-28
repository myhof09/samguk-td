"""Cut the user's GPT general sheets (art/ref/gpt-sheets/NN_이름_이름_….png, made by the user, OK to use) into one
transparent image per general: BiRefNet mask of the whole sheet (or the sheet's own alpha), connected parts, small
detached parts (weapon tips, sparks) joined to the nearest character, characters in reading order (rows top to
bottom, left to right), names from the file name.
    python cut_gpt_sheets.py [--hold 이름,이름]     (ComfyUI running)
A name on two sheets: the later sheet wins (10_모사 over the 모사 of 09).
Writes art/generals_src/{이름}-공격.png (held names: art/generals_src/_hold/; soldiers: art/soldiers_src/{이름}-공격.png), raw/<uid>_gpt.png (the cutout on white,
1024 square, for build_big.py) with its mask cache raw/<uid>_gpt_mask.png, and docs/gpt_cut_check.png (labels).
"""
import glob, json, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of  # noqa: E402

SHEETS = os.path.join(ROOT, "art", "ref", "gpt-sheets")
SRC = os.path.join(ROOT, "art", "generals_src")
RAW = os.path.join(HERE, "raw")
U = json.load(open(os.path.join(HERE, "units.json"), encoding="utf-8"))
UID = {u["name"]: k for k, u in U.items() if "name" in u}
SOLDIER_NAMES = {"sword": ["도부수", "쌍검병", "단양병"], "spear": ["창병", "장창병", "함진영"], "cavalry": ["경기병", "철기병", "호표기"],
                 "bow": ["궁병", "연노병", "선등사"], "strategist": ["서생", "책사", "모사"]}  # (build_units.py)
SOLDIER = {n: f"{cat}_{t}" for cat, ns in SOLDIER_NAMES.items() for t, n in enumerate(ns)}
UID.update(SOLDIER)
SOLDIERS_SRC = os.path.join(ROOT, "art", "soldiers_src")


def sheet_mask(path):
    im = Image.open(path)
    if im.mode == "RGBA" and np.asarray(im)[..., 3].min() < 128:
        return np.asarray(im)[..., 3] > 127
    tmp = os.path.join(RAW, "_sheet_" + os.path.basename(path)[:2] + ".png")
    im.convert("RGB").save(tmp)
    return mask_of(tmp)


def characters(m, n):
    """n characters: the n biggest parts, every other part joined to the nearest of them."""
    m = ndimage.binary_opening(m, iterations=1)
    lab, k = ndimage.label(m)
    sizes = ndimage.sum(m, lab, range(1, k + 1))
    order = np.argsort(sizes)[::-1]
    big = [i + 1 for i in order[:n]]
    if len(big) < n or sizes[order[n - 1]] < sizes[order[0]] * 0.08:
        # characters touching: erode until the mask falls into n big parts, then every pixel goes to the nearest one
        for it in range(2, 60, 2):
            e = ndimage.binary_erosion(m, iterations=it)
            el, ek = ndimage.label(e)
            es = ndimage.sum(e, el, range(1, ek + 1))
            eo = np.argsort(es)[::-1]
            if ek >= n and es[eo[n - 1]] > es[eo[0]] * 0.15:
                seeds = np.zeros_like(el)
                for j, i in enumerate(eo[:n]):
                    seeds[el == i + 1] = j + 1
                _, (iy, ix) = ndimage.distance_transform_edt(seeds == 0, return_indices=True)
                lab = np.where(m, seeds[iy, ix], 0)
                k = n
                sizes = ndimage.sum(m, lab, range(1, k + 1))
                order = np.argsort(sizes)[::-1]
                big = [i + 1 for i in order]
                print(f"  split touching characters (erosion {it})")
                break
        else:
            raise SystemExit(f"found {len(big)} big parts for {n} names (sizes {sorted(sizes, reverse=True)[:n + 2]})")
    masks = {b: lab == b for b in big}
    dist = {b: ndimage.distance_transform_edt(~masks[b]) for b in big}
    for i in order[n:]:
        part = lab == i + 1
        if sizes[i] < 30:
            continue
        nearest = min(big, key=lambda b: dist[b][part].min())
        if dist[nearest][part].min() < 40:  # a weapon tip or a spark beside the character
            masks[nearest] |= part
    boxes = []
    for b in big:
        ys, xs = np.where(masks[b])
        boxes.append((ys.min(), ys.max(), xs.min(), xs.max(), masks[b]))
    # reading order: rows by vertical center (a new row when the center is below the previous row's mean bottom)
    boxes.sort(key=lambda t: (t[0] + t[1]) / 2)
    rows, cur = [], [boxes[0]]
    for b in boxes[1:]:
        if (b[0] + b[1]) / 2 > np.mean([c[1] for c in cur]) - 0.15 * np.mean([c[1] - c[0] for c in cur]):
            rows.append(cur)
            cur = [b]
        else:
            cur.append(b)
    rows.append(cur)
    return [b for r in rows for b in sorted(r, key=lambda t: t[2])]


def main():
    hold = set()
    if "--hold" in sys.argv:
        hold = set(sys.argv[sys.argv.index("--hold") + 1].split(","))
    os.makedirs(os.path.join(SRC, "_hold"), exist_ok=True)
    os.makedirs(SOLDIERS_SRC, exist_ok=True)
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 28)
    checks = []
    for path in sorted(glob.glob(os.path.join(SHEETS, "*.png"))):
        names = re.sub(r"^\d+_", "", os.path.splitext(os.path.basename(path))[0]).split("_")
        rgb = np.asarray(Image.open(path).convert("RGB"))
        chars = characters(sheet_mask(path), len(names))
        check = Image.fromarray(rgb).convert("RGBA")
        d = ImageDraw.Draw(check)
        for name, (y0, y1, x0, x1, cm) in zip(names, chars):
            pad = 4
            y0, x0 = max(0, y0 - pad), max(0, x0 - pad)
            y1, x1 = min(rgb.shape[0] - 1, y1 + pad), min(rgb.shape[1] - 1, x1 + pad)
            cut = np.dstack([rgb, cm.astype(np.uint8) * 255])[y0:y1 + 1, x0:x1 + 1]
            dst = os.path.join(SOLDIERS_SRC if name in SOLDIER else SRC, "_hold" if name in hold else "", f"{name}-공격.png")
            Image.fromarray(cut, "RGBA").save(dst)
            d.rectangle([x0, y0, x1, y1], outline=(255, 255, 0, 255), width=2)
            d.text((x0 + 4, y0 + 2), name, fill=(255, 255, 0, 255), font=font, stroke_width=3, stroke_fill=(0, 0, 0, 255))
            if name in hold:
                continue
            # the build's input: the cutout centered on white, 1024 square, and its mask (build_v4's cache name)
            uid = UID[name]
            s = int(max(cut.shape[:2]) * 1.15)
            sq = Image.new("RGB", (s, s), (255, 255, 255))
            mk = Image.new("L", (s, s), 0)
            ox, oy = (s - cut.shape[1]) // 2, (s - cut.shape[0]) // 2
            ci = Image.fromarray(cut, "RGBA")
            sq.paste(ci, (ox, oy), ci)
            mk.paste(Image.fromarray(cut[..., 3]), (ox, oy))
            sq.resize((1024, 1024), Image.NEAREST).save(os.path.join(RAW, f"{uid}_gpt.png"))
            mk.resize((1024, 1024), Image.NEAREST).save(os.path.join(RAW, f"{uid}_gpt_mask.png"))
        checks.append(check.convert("RGB"))
        print(os.path.basename(path), len(names), "ok")
    w = max(c.width for c in checks)
    out = Image.new("RGB", (w, sum(c.height for c in checks)))
    y = 0
    for c in checks:
        out.paste(c, (0, y))
        y += c.height
    out.resize((out.width // 2, out.height // 2)).save(os.path.join(ROOT, "docs", "gpt_cut_check.png"))


if __name__ == "__main__":
    main()
