"""Finish unit sprites like the approved references: BiRefNet cutout -> klein's ground shadow removed -> whole-sprite
scale so head top -> feet = 52 rows (infantry) / 50 rows (cavalry), feet on row 60, body centered -> plain area
downscale (AI shading kept) -> stray edge pixels removed -> soldiers: magenta cloth -> tier color (luminance kept) ->
irises darkened. No pixel is drawn by code.
    python build_units.py            (ComfyUI running for new masks; picks in picks.json)
Writes ../sprites/soldiers/<cat>_<tier>.png (tier 0 = the approved references), ../sprites/generals/<id>.png and the
sheets docs/soldiers_sheet.png, docs/generals_sheet.png (1x and 4x, names under each).
"""
import colorsys, json, os, shutil, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
APPROVED = os.path.join(ROOT, "art", "ref", "approved")
sys.path.insert(0, APPROVED)
from build_v4 import CX, FEET, N, mask_of, skin_mask, stray, tint  # noqa: E402

RAW = os.path.join(HERE, "raw")
U = json.load(open(os.path.join(HERE, "units.json"), encoding="utf-8"))
CATS = ["sword", "spear", "cavalry", "bow", "strategist"]
SOLDIER_NAMES = {"sword": ["도부수", "쌍검병", "단양병"], "spear": ["창병", "장창병", "함진영"], "cavalry": ["경기병", "철기병", "호표기"],
                 "bow": ["궁병", "연노병", "선등사"], "strategist": ["서생", "책사", "모사"]}
GENERAL_ROWS = [("고대 (자홍)", ["caocao", "guanyu", "lubu", "xiangyu", "zhouyu", "zhugeliang", "yisunsin"]),
                ("전설 (금)", ["liubei", "zhangliao", "zhangfei", "sunce", "zhaoyun", "machao", "simayi", "luxun"]),
                ("희귀 (보라)", ["xiahoudun", "xuchu", "weiyan", "ganning", "dianwei", "zhanghe", "xuhuang", "xiahouyuan"]),
                ("희귀 (보라)", ["huangzhong", "taishici", "yanliang", "gongsunzan", "sunjian", "lumeng", "lusu", "guojia"]),
                ("전설 +", ["jiangwei", "sunquan", "jiaxu"]),
                ("희귀 +", ["pangde", "caoren", "xunyu", "pangtong", "madai", "yanyan", "fazheng", "zhoutai"]),
                ("희귀 +", ["huanggai", "lingtong", "sunshangxiang", "huaxiong", "gaoshun", "zhangxiu", "wenchou", "mateng"]),
                ("희귀 +", ["zhangren", "huangzu", "chengong"])]


def cutout(path, c):
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    m = mask_of(path)
    m = ndimage.binary_erosion(m, iterations=c.get("erode", 4))
    # klein's soft ground shadow (pale grey / blue ellipse) in the lowest part of the figure
    ys = np.where(m.any(axis=1))[0]
    band = np.zeros_like(m)
    band[int(ys.max() - (ys.max() - ys.min()) * 0.12):] = True
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    pale = (np.minimum(np.minimum(r, g), b) > 120) & (b >= r - 6) & ((np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)) < 90)
    if not c.get("keep_pale"):  # (the user's GPT cutouts have no ground shadow; their white horses' legs stay)
        m &= ~(band & pale)
    for x0, y0, x1, y1 in c.get("cut", []):
        m[y0:y1, x0:x1] = False
    lab, n = ndimage.label(m)
    if n > 1:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        m = np.isin(lab, np.nonzero(sizes >= sizes.max() * 0.03)[0] + 1)
    return rgb, m


def head_top(m, s):
    widths = m.sum(axis=1)
    rows = np.where(widths > 0)[0]
    return rows[np.argmax(widths[rows] >= 9 * s)], rows.max()


def body_center(m, top, feet):
    cols = m[top:feet + 1].sum(axis=0)  # weapons are thin: the median column is on the body
    cum = np.cumsum(cols)
    return float(np.searchsorted(cum, cum[-1] / 2))


def head_width(m, top, feet, hc):
    """Median width of the run through the body center, over the face rows (22-38% of the figure height)."""
    H = feet + 1 - top
    ws = []
    for y in range(int(top + 0.22 * H), int(top + 0.38 * H)):
        xs = np.where(m[y])[0]
        if not len(xs):
            continue
        runs = np.split(xs, np.where(np.diff(xs) > 1)[0] + 1)
        r = min(runs, key=lambda r: 0 if r[0] <= hc <= r[-1] else min(abs(r[0] - hc), abs(r[-1] - hc)))
        ws.append(r[-1] - r[0] + 1)
    return float(np.median(ws))


def measure(m, target):
    """Head top, feet, body center and head width in source px (scale first estimated from the full height)."""
    rows = np.where(m.any(axis=1))[0]
    top, feet = rows[0], rows[-1]
    for _ in range(3):
        top, feet = head_top(m, (feet + 1 - top) / target)
    hc = body_center(m, top, feet)
    return top, feet, hc, head_width(m, top, feet, hc)


REF_HEAD = {}


def ref_head(cat, target):
    """Head width in sprite px of the approved reference of this category (its source measured the same way)."""
    if cat not in REF_HEAD:
        cfg = json.load(open(os.path.join(APPROVED, "v4.json"), encoding="utf-8"))[f"{cat}_0"]
        m = mask_of(os.path.join(APPROVED, "src", "_old", cfg["file"]))  # the klein-era sources (moved 2026-10-29)
        m = ndimage.binary_erosion(m, iterations=cfg.get("erode", 6))
        top, feet, hc, hw = measure(m, target)
        REF_HEAD[cat] = hw / cfg["s"]
    return REF_HEAD[cat]


def frame(m, target, cav, cat):
    """Scale so the head is as wide as the category reference's head; feet on row 60; body centered (cavalry: horse)."""
    top, feet, hc, hw = measure(m, target)
    s = hw / ref_head(cat, target)
    if cav:  # the whole horse inside 60 px (its head stays clear of the category icon), centered
        xs = np.where(m.any(axis=0))[0]
        hc = (xs.min() + xs.max()) / 2
        s = max(s, (xs.max() + 1 - xs.min()) / 60)
    return s, feet + 1 - (FEET + 1) * s, hc - (CX + 0.5) * s


def fit_height(a, target, neck=0.42):
    """Head kept as drawn; only the rows below the neck are resampled so head top -> feet = target rows."""
    top = int(np.argmax((a[..., 3] > 0).sum(axis=1) >= 9))
    h = FEET + 1 - top
    if h == target:
        return a
    chin = top + int(round(neck * h))
    head = chin - top + 1
    body_old, body_new = FEET - chin, target - head
    out = np.zeros_like(a)
    shift = (FEET + 1 - target) - top
    for y in range(0, chin + 1):
        if 0 <= y + shift < N:
            out[y + shift] = a[y]
    for i in range(body_new):
        out[FEET - body_new + 1 + i] = a[chin + 1 + min(body_old - 1, int(i * body_old / body_new))]
    return out


def downscale(rgb, m, s, top, left):
    out = np.zeros((N, N, 4), np.uint8)
    H, W = m.shape
    for r in range(N):
        y0, y1 = int(round(top + r * s)), int(round(top + (r + 1) * s))
        for cc in range(N):
            x0, x1 = int(round(left + cc * s)), int(round(left + (cc + 1) * s))
            ya, yb, xa, xb = max(0, y0), min(H, y1), max(0, x0), min(W, x1)
            if yb <= ya or xb <= xa:
                continue
            a = m[ya:yb, xa:xb]
            if a.sum() <= 0.5 * (y1 - y0) * (x1 - x0):
                continue
            out[r, cc, :3] = rgb[ya:yb, xa:xb][a].mean(axis=0)
            out[r, cc, 3] = 255
    return out


def hls(px):
    h, l, s = colorsys.rgb_to_hls(*(int(v) / 255 for v in px))
    return h * 360, l, s


def tier_color(a, tier):
    """Magenta cloth (the only magenta in a soldier render) -> tier color with the same luminance (shading kept)."""
    a = a.copy()
    for y in range(N):
        for x in range(N):
            if not a[y, x, 3]:
                continue
            h, l, s = hls(a[y, x, :3])
            if 278 <= h <= 345 and s > 0.22 and l > 0.1:
                a[y, x, :3] = tint(a[y, x, :3], tier, 40)
    return a


def face_box(a):
    """Skin pixels in the head rows (top 24 rows of the figure): their bounding box."""
    sk = skin_mask(a)
    top = int(np.argmax((a[..., 3] > 0).sum(axis=1) >= 9))
    sk[: top] = False
    sk[top + 24:] = False
    ys, xs = np.where(sk)
    if not len(xs):
        return None
    return xs.min(), ys.min(), xs.max(), ys.max()


def dark_eyes(a):
    """Blue / teal / green irises in the face -> dark brown of proportional lightness (highlights stay)."""
    a = a.copy()
    fb = face_box(a)
    if fb is None:
        return a
    x0, y0, x1, y1 = fb
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if not a[y, x, 3]:
                continue
            h, l, s = hls(a[y, x, :3])
            if 140 <= h <= 270 and s > 0.2 and l < 0.8:
                rr, gg, bb = colorsys.hls_to_rgb(22 / 360, 0.1 + l * 0.3, 0.45)
                a[y, x, :3] = (int(rr * 255), int(gg * 255), int(bb * 255))
    return a


def build(uid, c):
    u = U[uid]
    cav = u["cat"] == "cavalry"
    rgb, m = cutout(os.path.join(RAW, c["file"]), c)
    target = c.get("height", 50 if cav else 52)
    s, top, left = frame(m, target, cav, u["cat"])
    if "s" in c or "sk" in c:  # manual face-size fix (absolute s, or factor sk): keep the feet, rescale around them
        s2 = c.get("s", s * c.get("sk", 1.0))
        top += (FEET + 1) * (s - s2)
        left += (CX + 0.5) * (s - s2)
        s = s2
    a = fit_height(stray(downscale(rgb, m, s, top, left)), target, c.get("neck", 0.5 if cav else 0.42))
    if "tier" in u or uid[-2] == "_":
        a = tier_color(a, int(uid[-1]))
    for x0, y0, x1, y1 in c.get("gear", []):  # straw / leather gear in these sprite boxes -> tier color too
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if a[y, x, 3] and 10 <= hls(a[y, x, :3])[0] <= 60 and hls(a[y, x, :3])[2] > 0.15:
                    a[y, x, :3] = tint(a[y, x, :3], int(uid[-1]), 40)
    a = dark_eyes(a)
    fb = face_box(a)
    print(f"{uid:12s} s={s:6.2f} face_w={fb[2] - fb[0] + 1 if fb else '-'} rows={np.where(a[..., 3].any(axis=1))[0][[0, -1]]}")
    return a


def sheet(rows, path, title, cols):
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 13)
    blocks = []
    for k in (1, 4):
        cw = N * k
        gap = 30 if k == 1 else 14
        lw = 96
        im = Image.new("RGB", (lw + cols * (cw + gap), len(rows) * (cw + 26) + 6), (58, 82, 62))
        d = ImageDraw.Draw(im)
        for r, (label, items) in enumerate(rows):
            y = 4 + r * (cw + 26)
            d.text((6, y + cw // 2), label, fill=(255, 255, 255), font=font, anchor="lm")
            for i, (name, a) in enumerate(items):
                x = lw + i * (cw + gap)
                spr = Image.fromarray(a, "RGBA").resize((cw, cw), Image.NEAREST)
                im.paste(spr, (x, y), spr)
                d.text((x + cw / 2, y + cw + 4), name, fill=(235, 235, 235), font=font, anchor="ma")
        blocks.append(im)
    W = max(b.width for b in blocks)
    out = Image.new("RGB", (W, sum(b.height for b in blocks) + 30), (58, 82, 62))
    ImageDraw.Draw(out).text((8, 7), title, fill=(255, 255, 255), font=font)
    y = 28
    for b in blocks:
        out.paste(b, (0, y))
        y += b.height
    out.save(path)


def main():
    picks = json.load(open(os.path.join(HERE, "picks.json"), encoding="utf-8"))
    only = set(sys.argv[1:])
    sold = os.path.join(ROOT, "art", "sprites", "soldiers")
    gen = os.path.join(ROOT, "art", "sprites", "generals")
    os.makedirs(gen, exist_ok=True)
    for cat in CATS:  # tier 0 = the approved references, unless a pick replaces one
        if f"{cat}_0" not in picks:
            shutil.copy(os.path.join(APPROVED, f"{cat}_0.png"), os.path.join(sold, f"{cat}_0.png"))
    for uid, c in picks.items():
        if uid.startswith("_") or (only and uid not in only):
            continue
        a = build(uid, c)
        dst = os.path.join(sold, f"{uid}.png") if uid[-2] == "_" else os.path.join(gen, f"{uid}.png")
        Image.fromarray(a, "RGBA").save(dst)
    load = lambda p: np.asarray(Image.open(p).convert("RGBA")) if os.path.exists(p) else np.zeros((N, N, 4), np.uint8)
    tiers = ["일반 (무채색)", "숙련 (초록)", "정예 (파랑)"]
    sheet([(tiers[t], [(SOLDIER_NAMES[c][t], load(os.path.join(sold, f"{c}_{t}.png"))) for c in CATS]) for t in range(3)],
          os.path.join(ROOT, "docs", "soldiers_sheet.png"), "병사 15종 (64x64, 위 1x / 아래 4x)", 5)
    sheet([(label, [(U[i]["name"], load(os.path.join(gen, f"{i}.png"))) for i in ids]) for label, ids in GENERAL_ROWS],
          os.path.join(ROOT, "docs", "generals_sheet.png"), "장수 29종 (64x64, 고유 색 유지, 위 1x / 아래 4x)", 8)


if __name__ == "__main__":
    main()
