"""Finish enemy sprites like the units: BiRefNet cutout -> klein's ground shadow removed -> whole-sprite scale so
head top -> feet = target rows (feet on the baseline, body centered; mounts fit the width) -> plain area downscale
(AI shading kept) -> stray pixels removed -> irises darkened. No pixel drawn by code.
    python build_enemies.py      (ComfyUI running for new masks; picks in picks.json, default = render 1)
    python build_enemies.py add  (only ids missing from the current atlas; every existing frame kept pixel for pixel)
Outputs: ../enemies_atlas.webp + .json (Phaser JSON hash), ../../docs/enemies_sheet.png (1x and 4x, names).
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "units"))
sys.path.insert(0, HERE)
from build_units import cutout, dark_eyes, downscale, stray  # noqa: E402
from gen_enemies import BOSSES, CATS, FACTIONS, ids, mounted  # noqa: E402

RAW = os.path.join(HERE, "raw")
N, FEET = 48, 45  # enemy canvas, baseline row
BN, BFEET = 96, 92  # boss canvas
FAC_KO = {"yellow": "황건적", "dong": "동탁군", "yuan": "원소군", "nanman": "남만", "wuhuan": "오환", "mongol": "몽고군", "terracotta": "병마용"}
CAT_KO = {"sword": "검", "spear": "창", "cavalry": "기병", "bow": "궁", "strategist": "책략"}
BOSS_KO = {10: "장각", 20: "화웅", 30: "동탁", 40: "원소", 50: "맹획", 60: "추악", 70: "징기스칸", 80: "진시황"}


def build(uid, pick):
    boss = uid.startswith("boss_")
    n, feet = (BN, BFEET) if boss else (N, FEET)
    cav = "_cavalry_" in uid or uid in ("boss_50", "boss_60") or mounted(uid)  # 몽고군 ride (all but the shaman)
    target = (78 if cav else 84) if boss else (38 if cav else 40)
    rgb, m = cutout(os.path.join(RAW, pick["file"]), pick)
    rows = np.where(m.any(axis=1))[0]
    cols = np.where(m.any(axis=0))[0]
    top, bot = rows[0], rows[-1]
    s = (bot + 1 - top) / target
    s = max(s, (cols[-1] + 1 - cols[0]) / (n - 4))  # everything inside the canvas (spears, mounts)
    s *= pick.get("sk", 1.0)
    if cav:
        hc = (cols[0] + cols[-1]) / 2
    else:
        c = m[top:bot + 1].sum(axis=0)
        hc = float(np.searchsorted(np.cumsum(c), c.sum() / 2))
    t0 = bot + 1 - (feet + 1) * s
    l0 = hc - (n / 2) * s
    import build_units as B
    B.N = n  # downscale works on a square canvas of B.N
    a = stray(downscale(rgb, m, s, t0, l0))
    B.N = 64
    return dark_eyes(a) if not boss else a


def build_gpt(uid, pick):
    """The user's GPT cutouts (cut_gpt_enemies.py): body height (rows at least a quarter as wide as the widest, so a
    raised spear or a plume does not count) -> the same target rows as before, feet on the same row above the canvas
    bottom, body centered; the frame grows past the canvas (wider / taller, bottom-centered) where a weapon or a mount
    reaches further, so nothing is cut."""
    boss = uid.startswith("boss_")
    n, feet = (BN, BFEET) if boss else (N, FEET)
    cav = "_cavalry_" in uid or uid in ("boss_50", "boss_60") or mounted(uid)
    target = (78 if cav else 84) if boss else (38 if cav else 40)
    rgb, m = cutout(os.path.join(RAW, pick["file"]), pick)
    w = m.sum(axis=1)
    body = np.where(w >= w.max() * 0.25)[0]
    bot = np.where(m.any(axis=1))[0].max()
    s = (bot + 1 - body.min()) / target * pick.get("sk", 1.0)
    hc = float(np.median(np.where(m[body.min():bot + 1])[1]))
    S = 3 * n  # a big square work canvas: feet (bottom margin as before) and body center at its middle column
    fy = S - (n - feet)
    import build_units as B
    B.N = S
    a = stray(downscale(rgb, m, s, bot + 1 - (fy + 1) * s, hc - (S / 2) * s))
    B.N = 64
    op = a[..., 3] > 0
    ys, xs = np.where(op)
    half = max(n // 2, int(max(S / 2 - xs.min(), xs.max() + 1 - S / 2)) + 1)
    h = max(n, S - ys.min() + 1)
    return a[S - h:, S // 2 - half:S // 2 + half].copy()


def clay(a, name):
    """병마용 risen (its last life): the SAME sprite as a clay statue, made here from the human frame (not generated):
    every pixel - face, hands, hair, clothes - mapped by its brightness onto a terracotta gradient, a little darker and
    duller, the dark outline kept, a few fine crack lines (fixed per sprite) and a faint dusty rim."""
    import random
    out = a.copy()
    m = a[..., 3] > 0
    rgb = a[..., :3].astype(float) / 255
    lum = 0.30 * rgb[..., 0] + 0.59 * rgb[..., 1] + 0.11 * rgb[..., 2]
    lo, hi = lum[m].min(), lum[m].max()
    t = np.clip((lum - lo) / max(1e-6, hi - lo), 0, 1) ** 0.9
    stops = np.array([[52, 30, 20], [112, 64, 40], [158, 98, 62], [196, 142, 98]], float)  # terracotta, dark to light
    x = t * (len(stops) - 1)
    i = np.clip(x.astype(int), 0, len(stops) - 2)
    f = (x - i)[..., None]
    col = stops[i] * (1 - f) + stops[i + 1] * f
    col = col * 0.92  # a little darker
    gray = col.mean(axis=2, keepdims=True)
    col = gray + (col - gray) * 0.85  # a little duller
    col[lum < lo + 0.12 * (hi - lo)] = (40, 24, 17)  # the outline stays dark
    # cracks: a few short jagged lines inside the body
    h, w = m.shape
    rnd = random.Random(name)
    inner = m.copy()
    inner[1:-1, 1:-1] &= m[:-2, 1:-1] & m[2:, 1:-1] & m[1:-1, :-2] & m[1:-1, 2:]
    pts = np.argwhere(inner)
    for _ in range(max(2, len(pts) // 260)):
        y, x0 = pts[rnd.randrange(len(pts))]
        for _ in range(rnd.randint(3, 6)):
            if 0 <= y < h and 0 <= x0 < w and inner[y, x0]:
                col[y, x0] = col[y, x0] * 0.55
            y += rnd.choice((1, 1, 0))
            x0 += rnd.choice((-1, 0, 1))
    # a faint dusty rim: the edge pixels toward pale dust
    edge = m & ~inner
    col[edge] = col[edge] * 0.75 + np.array([200, 176, 150]) * 0.25
    out[..., :3] = np.where(m[..., None], np.clip(col, 0, 255), a[..., :3]).astype(np.uint8)
    return out


def pack(frames, width=1024):
    items = sorted(frames.items(), key=lambda kv: -kv[1].shape[0])
    x = y = shelf = 0
    pos = {}
    for name, a in items:
        h, w = a.shape[:2]
        if x + w > width:
            x, y, shelf = 0, y + shelf + 1, 0
        pos[name] = (x, y, w, h)
        x += w + 1
        shelf = max(shelf, h)
    sheet = Image.new("RGBA", (width, y + shelf), (0, 0, 0, 0))
    for name, a in items:
        sheet.paste(Image.fromarray(a, "RGBA"), pos[name][:2])
    return sheet, pos


def name_of(uid):
    if uid.startswith("boss_"):
        return f"{BOSS_KO[int(uid[5:])]} ({uid[5:]}R)"
    f, c, k = uid.split("_")
    return f"{FAC_KO[f]} {CAT_KO[c]}{' 정예' if k == 'a' else ''}"


def sheet(frames, path):
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 12)
    rows = [[f"{f}_{c}_{k}" for c in CATS for k in ("s", "a")] for f in FACTIONS] + [[f"boss_{r}" for r in BOSSES]]
    blocks = []
    for k in (1, 4):
        cell = 110 if k == 1 else BN * 2 + 12
        lw = 70
        cols = max(len(r) for r in rows)
        hh = [max(frames[u].shape[0] for u in r if u in frames) * k + 22 for r in rows]
        im = Image.new("RGB", (lw + cols * cell, sum(hh) + 8), (58, 82, 62))
        d = ImageDraw.Draw(im)
        y = 4
        for r, h in zip(rows, hh):
            for i, u in enumerate(r):
                if u not in frames:
                    continue
                a = Image.fromarray(frames[u], "RGBA")
                a = a.resize((a.width * k // (2 if (k == 4 and u.startswith("boss_")) else 1), a.height * k // (2 if (k == 4 and u.startswith("boss_")) else 1)), Image.NEAREST)
                x = lw + i * cell
                im.paste(a, (x + (cell - a.width) // 2, y + h - 22 - a.height), a)
                d.text((x + cell / 2, y + h - 18), name_of(u), fill=(235, 235, 235), font=font, anchor="ma")
            y += h
        blocks.append(im)
    W = max(b.width for b in blocks)
    out = Image.new("RGB", (W, sum(b.height for b in blocks) + 30), (58, 82, 62))
    ImageDraw.Draw(out).text((8, 7), "적 유닛: 세력 6 × 병종 5 × (일반·희귀 / 정예·전설 갑옷) + 보스 7 (48px, 보스 96px) · 위 1x / 아래 4x (보스 2x)", fill=(255, 255, 255), font=font)
    y = 28
    for b in blocks:
        out.paste(b, (0, y))
        y += b.height
    out.save(path)


def main():
    pp = os.path.join(HERE, "picks.json")
    picks = json.load(open(pp, encoding="utf-8")) if os.path.exists(pp) else {}
    frames = {}
    add = sys.argv[1:] == ["add"]
    keep = sys.argv[1:] == ["keep80"]  # 진시황 (boss_80, not on the GPT sheets): his walk frames kept from the atlas
    if add or keep:  # the frames already in the atlas, exactly as they are
        at = np.asarray(Image.open(os.path.join(ROOT, "art", "enemies_atlas.webp")).convert("RGBA"))
        for k, v in json.load(open(os.path.join(ROOT, "art", "enemies_atlas.json")))["frames"].items():
            f = v["frame"]
            if add or k.startswith("boss_80"):
                frames[k] = at[f["y"]:f["y"] + f["h"], f["x"]:f["x"] + f["w"]].copy()
    for uid in ids():
        if uid in frames or (keep and uid == "boss_80"):
            continue
        pick = picks.get(uid, {"file": f"{uid}_k_00001_.png"})
        if not os.path.exists(os.path.join(RAW, pick["file"])):
            print("missing", uid)
            continue
        frames[uid] = build_gpt(uid, pick) if pick.get("gpt") else build(uid, pick)
    # 병마용: each human frame gets its clay-statue twin (<id>_c, the risen soldier's last life)
    for uid in [u for u in frames if u.startswith("terracotta_") and not u.endswith("_c")]:
        frames[f"{uid}_c"] = clay(frames[uid], uid)
    sh, pos = pack(frames)
    out = os.path.join(ROOT, "art", "enemies_atlas.webp")
    sh.save(out, "WEBP", lossless=True, method=6)
    js = {"frames": {n: {"frame": {"x": x, "y": y, "w": w, "h": h}, "rotated": False, "trimmed": False,
                         "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h}, "sourceSize": {"w": w, "h": h}}
                     for n, (x, y, w, h) in pos.items()},
          "meta": {"image": "enemies_atlas.webp", "size": {"w": sh.width, "h": sh.height}, "scale": "1"}}
    json.dump(js, open(os.path.join(ROOT, "art", "enemies_atlas.json"), "w"), indent=1)
    print("atlas", sh.size, os.path.getsize(out) // 1024, "KB,", len(frames), "frames")
    sheet(frames, os.path.join(ROOT, "docs", "enemies_sheet.png"))


if __name__ == "__main__":
    main()
