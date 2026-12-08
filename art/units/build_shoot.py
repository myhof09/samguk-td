"""증강 개인 shooting animations (2026-12-09): the user's GPT sheets art/ref/shoot-grids/shoot1..8.png (each row one general,
8 frames on magenta; shoot8: 2 rows of 6) -> art/sprites/shoot/<id>.png + .json (one trimmed atlas per general, Phaser
JSON hash; meta.durations / meta.release) and a report of frames that drift.
  1. sprite-gen slice-sheet: cut the cells, key the magenta, every cell on one baseline at one scale (its spill / unmix
     off: they pulled red cloth to orange)
  2. here: magenta spill and stray specks removed; one scale per general so its head -> feet is the field sprite's 104 px
     (art/units/build_gpt_sprites.py); feet on the field sprite's row, the feet's centre on the field sprite's; colours
     locked to the field sprite's palette; the field sprite's canvas size
    py -3.13 art/units/build_shoot.py [id ...]
Scratch (sprite-gen's cuts, outside the repo: vite's watcher): D:/ai-game/_art_tests/shoot/
"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree
from skimage.color import rgb2lab

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
from build_gpt_sprites import CH, FEET, char_box  # noqa: E402

TRIM = os.environ.get("SHOOT_TRIM", "1") == "1"
LOCK = os.environ.get("SHOOT_LOCK", "lab")  # palette lock: nearest colour in Lab (rgb pulled reds to browns)
SG = "D:/ai-game/_tools/sprite-gen/.venv/Scripts/sprite-gen.exe"
SCRATCH = "D:/ai-game/_art_tests/shoot"
OUT = os.path.join(ROOT, "art", "sprites", "shoot")
SHEETS = {
    1: ["huangzhong", "xiahouyuan", "taishici", "yanyan"],
    2: ["sunshangxiang", "zhangren", "huangzu", "gimsimin"],
    3: ["yieokgi", "byeonijung", "magoichi", "huangyueying"],
    4: ["mitsuhide", "sunce", "sunquan", "yiseonggye"],
    5: ["zhouyu", "yisunsin", "nobunaga", "lukang"],
    6: ["robinhood", "tell", "odysseus", "teucer"],
    7: ["paris", "philoctetes", "atalanta", "penthesilea"],
    8: ["arash", "egil"],
    # redrawn (2026-12-09, the user): these sheets replace those generals' rows above (8 frames each, half the size)
    "_redoA": ["magoichi", "odysseus", "robinhood", "philoctetes"],
    "_redoB": ["mitsuhide", "arash", "egil"],
}
REDONE = {u for k, ids in SHEETS.items() if isinstance(k, str) for u in ids}
# frames with the image generator's sparkle mark: the same rest pose from another frame instead (sheet frame -> frame)
SWAP = {"yanyan": {7: 0}, "philoctetes": {7: 0}, "egil": {7: 0}}
# whole-set scale fixes from sprite-aligner's `heads` check against the field sprite (head + torso medians)
SCALE: dict = {}  # (egil 1/0.94 for its old 6-frame sheet; the redrawn one matches)
# head locked to the field sprite (docs/art-tools.md: face from the original sprite; 2026-12-09, the user: the drawn heads
# changed size from frame to frame): the field sprite's head box (x0, y0, x1, y1), pasted at the head's tracked place
HEADLOCK = {"magoichi": (73, 76, 111, 110), "philoctetes": (80, 78, 117, 110), "odysseus": (80, 78, 118, 111)}
# frame timing (ms at the base pace): the full aim and the release held a little longer; release = the shot
DUR8 = [90, 80, 80, 130, 120, 80, 80, 90]
REL8 = 4
DUR6 = [100, 90, 140, 120, 90, 110]  # (shoot8: rest, draw, aim, release, follow, rest)
REL6 = 3


def cut(n):
    cols = 6 if n == 8 else 8
    rows = len(SHEETS[n])
    out = f"{SCRATCH}/s{n}"
    big = isinstance(n, int)  # (the redrawn sheets are half the size: their own cell, at their own drawn size)
    th, cell = ("345", "420") if big else ("170", "220")
    if not os.path.exists(f"{out}/slice-sheet.json"):
        subprocess.run([SG, "slice-sheet", "--sheet", f"{ROOT}/art/ref/shoot-grids/shoot{n}.png", "--out-dir", out, "--chroma-key", "magenta",
                        "--grid", f"{cols}x{rows}", "--scale", "sheet", "--target-height", th, "--cell-width", cell, "--cell-height", cell,
                        "--baseline-y", str(int(cell) - 10), "--spill-max-fraction", "0", "--fringe-unmix-reach", "0"], check=True, capture_output=True)
    rep = json.load(open(f"{out}/slice-sheet.json", encoding="utf-8"))
    cells = {c["name"]: c for c in rep["cells"]}
    return [[np.asarray(Image.open(f"{out}/cell-{r * cols + c}.png").convert("RGBA")).copy() for c in range(cols)] for r in range(rows)], cells, cols


def clean(a):
    """Magenta spill off the edge, specks gone (parts smaller than 1.5% of the figure)."""
    r, g, b, al = [a[..., i].astype(np.int32) for i in range(4)]
    pink = (r > 110) & (b > 110) & (g < np.minimum(r, b) * 0.75) & (np.abs(r - b) < 90)
    edge = ndimage.binary_dilation(al < 128, iterations=3)  # (only along the outline: purple cloth inside stays)
    a[pink & edge, 3] = 0
    m = a[..., 3] > 60
    lab, n = ndimage.label(m, np.ones((3, 3)))
    if n:
        size = ndimage.sum(m, lab, range(1, n + 1))
        keep = np.zeros(n + 1, bool)
        keep[1:] = size >= max(40, size.max() * 0.015)
        a[~keep[lab]] = 0
    return a


def feet_x(m, head, feet):
    """The feet's centre: the opaque columns' mean in the bottom 10% of the figure."""
    y0 = feet - max(2, int((feet - head) * 0.1))
    ys, xs = np.where(m[y0:feet + 1])
    return float(xs.mean()) if len(xs) else m.shape[1] / 2


def place(a, f, W, H, fx_ref):
    im = Image.fromarray(a)
    m = a[..., 3] > 127
    head, feet, _ = char_box(m)
    fx = feet_x(m, head, feet)
    w, h = max(1, round(im.width * f)), max(1, round(im.height * f))
    s = np.asarray(im.convert("RGBa").resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")).copy()
    al = s[..., 3].astype(np.float32)
    s[..., 3] = np.clip((al - 40) * 255 / 170, 0, 255).astype(np.uint8)  # (build_gpt_sprites' crisp edge)
    out = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ox, oy = round(fx_ref - fx * f), round(H - FEET - (feet + 0.5) * f)
    out.alpha_composite(Image.fromarray(s), (ox, oy)) if ox >= 0 and oy >= 0 else None
    if ox < 0 or oy < 0:  # (a figure reaching past the canvas: pasted with a crop)
        big = Image.new("RGBA", (W + 2 * w, H + 2 * h), (0, 0, 0, 0))
        big.alpha_composite(Image.fromarray(s), (ox + w, oy + h))
        out = big.crop((w, h, w + W, h + H))
    clip = int((s[..., 3] > 0).sum() - (np.asarray(out)[..., 3] > 0).sum())
    return np.asarray(out).copy(), clip


def ellipse(h, w, grow=1.0):
    yy, xx = np.mgrid[0:h, 0:w]
    return ((xx + 0.5 - w / 2) / (w / 2 * grow)) ** 2 + ((yy + 0.5 - h / 2) / (h / 2 * grow)) ** 2 <= 1


def headlock(a, field, box):
    """The field sprite's head pasted on a frame where the frame's own head is (tracked within +-12 px): the frame's
    head-coloured pixels around it go, weapon / string pixels over it come back on top, the chin edge blended."""
    x0, y0, x1, y1 = box
    h, w = y1 - y0, x1 - x0
    head = field[y0:y1, x0:x1].astype(np.float32)
    m = (head[..., 3] > 127) & ellipse(h, w, 1.08)
    best, at = None, (0, 0)
    for dy in range(-12, 13):
        for dx in range(-12, 13):
            f = a[y0 + dy:y1 + dy, x0 + dx:x1 + dx].astype(np.float32)
            if f.shape[:2] != (h, w):
                continue
            d = ((f[..., :3] - head[..., :3]) ** 2).sum(-1)
            cost = (d[m & (f[..., 3] > 127)].sum() + 3 * 255 ** 2 * (m & (f[..., 3] <= 127)).sum()) / m.sum() + 40 * (dx * dx + dy * dy)
            if best is None or cost < best:
                best, at = cost, (dx, dy)
    dx, dy = at
    # the frame's own head: head-coloured pixels in a larger ellipse (a bigger drawn head reaches past the original's)
    g = 0.22  # (only above the pasted chin: below it the frame's neck / beard stays - erasing it left gaps)
    ex0, ey0, ex1, ey1 = int(x0 + dx - w * g / 2), int(y0 + dy - h * g / 2), int(x1 + dx + w * g / 2), int(y1 + dy - 2)
    reg = a[ey0:ey1, ex0:ex1]
    el = ellipse(int(h * (1 + g)), ex1 - ex0, 1.0)[: ey1 - ey0]
    hp = np.unique(head[m][:, :3].astype(np.uint8), axis=0).astype(np.float32)
    tr = cKDTree(rgb2lab(hp[None] / 255)[0])
    rm = el & (reg[..., 3] > 0)
    dist = np.full(reg.shape[:2], 99.0)
    if rm.any():
        dist[rm] = tr.query(rgb2lab(reg[rm][:, :3].astype(np.float32)[None] / 255)[0])[0]
    headlike = rm & (dist < 14)
    keep = (rm & ~headlike).copy()  # (weapon, string, arrow: back on top after)
    front = reg.copy()
    reg[headlike] = 0
    # paste: the original head's pixels (its chin rows half blended into what is under)
    dst = a[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
    src = field[y0:y1, x0:x1]
    for yy, xx in zip(*np.where(m)):
        al = 0.55 if yy >= h - 2 and dst[yy, xx, 3] > 0 else 1.0
        dst[yy, xx, :3] = (src[yy, xx, :3] * al + dst[yy, xx, :3] * (1 - al)).astype(np.uint8)
        dst[yy, xx, 3] = max(dst[yy, xx, 3], src[yy, xx, 3])
    # weapon pixels that crossed the face come back over it, but only thin ones (a string, a barrel), not a hand
    kl, kn = ndimage.label(keep)
    for i in range(1, kn + 1):
        part = kl == i
        if part.sum() <= 60:
            reg[part] = front[part]
    return a


def lock(a, tree, pal):
    """Colours locked to the field sprite's palette; specks under 6 px removed."""
    m = a[..., 3] > 0
    if LOCK == "none":
        idx = None
    else:
        q = a[m][:, :3].astype(np.float32)
        _, idx = tree.query(rgb2lab(q[None] / 255)[0] if LOCK == "lab" else q)
    if idx is not None:
        a[m, :3] = pal[idx]
    lab, n = ndimage.label(a[..., 3] > 60, np.ones((3, 3)))
    if n:
        size = ndimage.sum(lab > 0, lab, range(1, n + 1))
        small = np.isin(lab, np.where(size < 6)[0] + 1)
        a[small] = 0
    return a


def atlas(uid, frames, durs, rel):
    boxes = []
    for a in frames:
        ys, xs = np.where(a[..., 3] > 0)
        boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1) if TRIM else (0, 0, a.shape[1], a.shape[0]))
    W = sum(b[2] - b[0] + 2 for b in boxes)
    Hh = max(b[3] - b[1] for b in boxes)
    sheet = Image.new("RGBA", (W, Hh), (0, 0, 0, 0))
    meta = {}
    x = 0
    H, Wc = frames[0].shape[:2]
    for i, (a, b) in enumerate(zip(frames, boxes)):
        w, h = b[2] - b[0], b[3] - b[1]
        sheet.alpha_composite(Image.fromarray(np.ascontiguousarray(a[b[1]:b[3], b[0]:b[2]])), (x, 0))
        meta[f"{uid} {i}"] = {"frame": {"x": int(x), "y": 0, "w": int(w), "h": int(h)}, "rotated": False, "trimmed": True,
                              "spriteSourceSize": {"x": int(b[0]), "y": int(b[1]), "w": int(w), "h": int(h)}, "sourceSize": {"w": int(Wc), "h": int(H)}}
        x += w + 2
    sheet.save(os.path.join(OUT, f"{uid}.png"), optimize=True)
    json.dump({"frames": meta, "meta": {"app": "art/units/build_shoot.py", "image": f"{uid}.png", "size": {"w": int(W), "h": int(Hh)}, "scale": "1",
                                        "durations": durs, "release": rel}}, open(os.path.join(OUT, f"{uid}.json"), "w"), indent=0)


def main():
    only = set(sys.argv[1:])
    os.makedirs(OUT, exist_ok=True)
    report = {}
    for n, ids in SHEETS.items():
        if (only and not only & set(ids)) or (isinstance(n, int) and not set(ids) - REDONE):
            continue
        rows, _, cols = cut(n)
        for uid, row in zip(ids, rows):
            if (only and uid not in only) or (isinstance(n, int) and uid in REDONE):
                continue
            field = np.asarray(Image.open(f"{ROOT}/art/sprites/generals/{uid}.png").convert("RGBA"))
            H, W = field.shape[:2]
            fm = field[..., 3] > 127
            fh, ff, _ = char_box(fm)
            fx_ref = feet_x(fm, fh, ff)
            op = field[..., 3] > 200
            pal = np.unique(field[op][:, :3], axis=0).astype(np.float32)
            tree = cKDTree(rgb2lab(pal[None] / 255)[0] if LOCK == 'lab' else pal)
            row = [clean(a) for a in row]
            for i, j in SWAP.get(uid, {}).items():
                row[i] = row[j].copy()
            hts, heads_x, fxs = [], [], []
            for a in row:
                m = a[..., 3] > 127
                hd, ft, _ = char_box(m)
                hts.append(ft - hd + 1)
                fxs.append(feet_x(m, hd, ft))
                band = m[hd:hd + max(3, int((ft - hd) * 0.18))]
                heads_x.append(float(np.where(band)[1].mean()) - fxs[-1])
            f = CH / float(np.median(hts)) * SCALE.get(uid, 1)
            out, clips = [], []
            for a in row:
                o, c = place(a, f, W, H, fx_ref)
                if uid in HEADLOCK:
                    o = headlock(o, field, HEADLOCK[uid])
                out.append(lock(o, tree, pal.astype(np.uint8)))
                clips.append(c)
            # drift (sprite px at the game's scale): head against the feet, figure height, the feet's slide in the sheet
            hx = np.array(heads_x) * f
            report[uid] = {"head_dx": round(float(hx.max() - hx.min()), 1), "height_pct": round(float((max(hts) - min(hts)) / np.median(hts) * 100), 1),
                           "feet_slide": round(float((max(fxs) - min(fxs)) * f), 1), "clipped": max(clips), "frames": len(out)}
            durs, rel = (DUR8, REL8) if cols == 8 else (DUR6, REL6)
            atlas(uid, out, durs, rel)
            for i, o in enumerate(out):
                os.makedirs(f"{SCRATCH}/frames/{uid}", exist_ok=True)
                Image.fromarray(o).save(f"{SCRATCH}/frames/{uid}/f{i}.png")
            # (sprite-aligner's `heads` check reads this: tools/cli.mjs heads <dir> --ref <field sprite>)
            json.dump({"pivot": {"x": W / 2, "y": H - FEET}, "frames": [{"file": f"f{i}.png", "ms": d} for i, d in enumerate(durs)]},
                      open(f"{SCRATCH}/frames/{uid}/timing.json", "w"))
            print(uid, report[uid])
    rp = f"{SCRATCH}/report.json"
    old = json.load(open(rp)) if os.path.exists(rp) else {}
    old.update(report)
    json.dump(old, open(rp, "w"), indent=1)


if __name__ == "__main__":
    main()
