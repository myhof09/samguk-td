"""Uncropped unit sprites: the same pipeline as build_units.py / ref/approved/build_v4.py (same source renders, masks,
scale, face size, feet row and body center) on a larger canvas, so hats, plumes, topknots and weapons that reached
past the old 64x64 frame are kept. The old 64x64 sprite sits unchanged in the middle (checked pixel by pixel; the
current sprite's pixels are kept there), the extra margin holds what was cut.
    python build_big.py            -> ../sprites/{soldiers,generals}/*.png (BIG x BIG), docs/*_sheet*.png
    python build_big.py measure    -> how far each sprite reaches past the old frame (pick BIG from this)
Canvas: BIG x BIG, the old frame at (PAD_X, PAD_TOP); feet stay 4 rows above the bottom (as before), the body center
stays on the canvas center column.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
APPROVED = os.path.join(ROOT, "art", "ref", "approved")
sys.path.insert(0, APPROVED)
sys.path.insert(0, HERE)
import build_units as bu  # noqa: E402
import build_v4 as bv  # noqa: E402

N0, F0, C0 = bv.N, bv.FEET, bv.CX  # old canvas 64, feet row 60, center column 32
BIG = 96
PAD_X = (BIG - N0) // 2  # old frame's left column in the new canvas (body center stays centered)
PAD_TOP = BIG - N0  # the old frame's bottom stays the canvas bottom (feet 4 rows above it)
P = 48  # working margin on every side while building (cropped to BIG x BIG at the end)


def top_in_old_frame(a):
    """Head top as the old build saw it: first row of the old frame (rows/cols P..P+64) at least 9 px wide."""
    w = (a[P:P + N0, P:P + N0, 3] > 0).sum(axis=1)
    return P + int(np.argmax(w >= 9))


def patched(mod, **kv):
    old = {k: getattr(mod, k) for k in kv}
    for k, v in kv.items():
        setattr(mod, k, v)
    return old


def fit_units(a, target, neck):
    """build_units.fit_height on the padded canvas, with the head top found inside the old frame."""
    n, feet = N0 + 2 * P, F0 + P
    top = top_in_old_frame(a)
    h = feet + 1 - top
    if h == target:
        return a
    chin = top + int(round(neck * h))
    head = chin - top + 1
    body_old, body_new = feet - chin, target - head
    out = np.zeros_like(a)
    shift = (feet + 1 - target) - top
    for y in range(0, chin + 1):
        if 0 <= y + shift < n:
            out[y + shift] = a[y]
    for i in range(body_new):
        out[feet - body_new + 1 + i] = a[chin + 1 + min(body_old - 1, int(i * body_old / body_new))]
    return out


def dark_eyes_units(a, uid, new=False):
    """build_units.dark_eyes on the padded canvas, with the face box the old build used (measured on the current
    64x64 sprite: the restored hat tops would move a face box found on the padded sprite). A new general (no old
    sprite): the face box of the built sprite's old-frame part."""
    cur = a[P:P + N0, P:P + N0] if new else np.asarray(Image.open(old_path(uid)).convert("RGBA"))
    fb = bu.face_box(cur)
    if fb is None:
        return a
    import colorsys
    a = a.copy()
    x0, y0, x1, y1 = (v + P for v in fb)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if not a[y, x, 3]:
                continue
            h, l, s = bu.hls(a[y, x, :3])
            if 140 <= h <= 270 and s > 0.2 and l < 0.8:
                rr, gg, bb = colorsys.hls_to_rgb(22 / 360, 0.1 + l * 0.3, 0.45)
                a[y, x, :3] = (int(rr * 255), int(gg * 255), int(bb * 255))
    return a


def build_unit(uid, c):
    """build_units.build on the padded canvas (soldier tiers 1-2 and the generals)."""
    u = bu.U[uid]
    cav = u["cat"] == "cavalry"
    rgb, m = bu.cutout(os.path.join(bu.RAW, c["file"]), c)
    target = c.get("height", 50 if cav else 52)
    s, top, left = bu.frame(m, target, cav, u["cat"])
    if "s" in c or "sk" in c:
        s2 = c.get("s", s * c.get("sk", 1.0))
        top += (F0 + 1) * (s - s2)
        left += (C0 + 0.5) * (s - s2)
        s = s2
    old = patched(bu, N=N0 + 2 * P)
    try:
        a = bu.downscale(rgb, m, s, top - P * s, left - P * s)
        a = fit_units(bv.stray(a), target, c.get("neck", 0.5 if cav else 0.42))
        if "tier" in u or uid[-2] == "_":
            a = bu.tier_color(a, int(uid[-1]))
    finally:
        patched(bu, **old)
    for x0, y0, x1, y1 in c.get("gear", []):
        for y in range(y0 + P, y1 + P + 1):
            for x in range(x0 + P, x1 + P + 1):
                if a[y, x, 3] and 10 <= bu.hls(a[y, x, :3])[0] <= 60 and bu.hls(a[y, x, :3])[2] > 0.15:
                    a[y, x, :3] = bv.tint(a[y, x, :3], int(uid[-1]), 40)
    return dark_eyes_units(a, uid, bool(c.get("new")))


def build_free(uid, c):
    """A new render with no old 64x64 sprite (picks: "free": true): scale c["s"] (source px per sprite px), the
    lowest mask row on the feet row, source column c["center_x"] on the center column, no height fit (the drawing's
    own proportions), stray pixels removed."""
    rgb, m = bu.cutout(os.path.join(bu.RAW, c["file"]), c)
    s = c["s"]
    feet = np.where(m.any(axis=1))[0].max()
    top = feet + 1 - (F0 + P + 1) * s
    left = c["center_x"] - (C0 + P + 0.5) * s
    old = patched(bu, N=N0 + 2 * P)
    try:
        return bv.stray(bu.downscale(rgb, m, s, top, left))
    finally:
        patched(bu, **old)


def shift_boxes(c):
    c = dict(c)
    for k in ("keep", "force", "wood", "hair", "scarf"):
        if k in c:
            c[k] = [[x0 + P, y0 + P, x1 + P, y1 + P] for x0, y0, x1, y1 in c[k]]
    return c


def build_approved(uid):
    """ref/approved/build_v4 on the padded canvas (the five tier-0 soldiers)."""
    c = json.load(open(os.path.join(APPROVED, "v4.json"), encoding="utf-8"))[uid]
    old = patched(bv, N=N0 + 2 * P, FEET=F0 + P, CX=C0 + P, HERE=os.path.join(APPROVED, "src", "_old"))  # the klein-era sources (moved 2026-10-29)
    try:
        a, chin = bv.downscale(c)
        a = bv.stray(a)
        if c.get("height") and chin is not None:
            a = bv.fit_height(a, chin, c["height"], c["top"] + P if "top" in c else top_in_old_frame(a))
        cs = shift_boxes(c)
        a = bv.recolor(a, cs, 0)
        a = bv.dark_eyes(a, cs)
    finally:
        patched(bv, **old)
    return a


def finish(uid, a, current):
    """Merge into the old frame (P..P+64): every opaque pixel of the current sprite stays exactly as it is; the
    rebuild only fills pixels the current sprite left empty there (the hat tops, plumes and blades the old fit cut
    off) and everything outside the frame. Returns the merged sprite, the pixels restored inside the frame and the
    pixels where both are opaque but the colors differ (kept from the current sprite)."""
    a = a.copy()
    inner = a[P:P + N0, P:P + N0]
    cur_op, new_op = current[..., 3] > 0, inner[..., 3] > 0
    restored = int((new_op & ~cur_op).sum())
    recolored = int((new_op & cur_op & (np.abs(inner[..., :3].astype(int) - current[..., :3]).max(axis=2) > 2)).sum())
    a[P:P + N0, P:P + N0] = np.where(cur_op[..., None], current, inner)
    return a, (restored, recolored)


def old_metrics(cur, centered=False):
    """What the renderer used to size and place the old 64x64 sprite (so the on-screen size stays the same): the
    opaque box width, the rows from its top to the old frame bottom, and its center's offset from the center column
    (0 for a new drawing: its body is centered by the build)."""
    ys, xs = np.where(cur[..., 3] >= 16)
    return {"w": int(xs.max() - xs.min() + 1), "h": int(N0 - ys.min()), "cx": 0.0 if centered else (xs.min() + xs.max() + 1) / 2 - N0 / 2}


def crop(a):
    """Padded working canvas -> BIG x BIG with the old frame at (PAD_X, PAD_TOP); a sprite reaching further to a side
    (a new drawing's long weapon) gets a wider canvas, widened on both sides so the center column stays the center."""
    _, l, r = reach(a)
    px = max(PAD_X, l + 1, r + 1)
    y0, x0 = P - PAD_TOP, P - px
    return a[y0:y0 + BIG, x0:x0 + N0 + 2 * px]


def reach(a):
    """How far past the old frame the sprite reaches: top, left, right (px)."""
    ys, xs = np.where(a[..., 3] > 0)
    return P - ys.min(), P - xs.min(), xs.max() - (P + N0 - 1)


def all_units():
    picks = json.load(open(os.path.join(HERE, "picks.json"), encoding="utf-8"))
    out = [(f"{c}_0", None) for c in bu.CATS if f"{c}_0" not in picks]
    out += [(k, v) for k, v in picks.items() if not k.startswith("_")]
    return out


def path_of(uid):
    d = "soldiers" if uid[-2] == "_" else "generals"
    return os.path.join(ROOT, "art", "sprites", d, f"{uid}.png")


def old_path(uid):
    """The 64x64 sprite this build starts from (copied to old64/ on the first run)."""
    p = os.path.join(HERE, "old64", os.path.basename(os.path.dirname(path_of(uid))), f"{uid}.png")
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        Image.open(path_of(uid)).save(p)
    return p


def main():
    measure = "measure" in sys.argv
    only = {x for x in sys.argv[1:] if x != "measure"}
    built = {}
    metrics = {}
    for uid, c in all_units():
        if only and uid not in only:
            continue
        if c is not None and c.get("free") and "metrics" in c:  # a new general with no old 64x64 sprite (이순신)
            built[uid], metrics[uid] = build_free(uid, c), c["metrics"]
            continue
        if c is not None and not os.path.exists(path_of(uid)) and not os.path.exists(os.path.join(HERE, "old64", "generals", f"{uid}.png")):
            # a new general (2026-10-27): the same build as the others; the renderer's box = its old-frame part
            a = build_unit(uid, c)
            built[uid], metrics[uid] = a, old_metrics(a[P:P + N0, P:P + N0])
            continue
        if c is not None and c.get("gpt"):  # the user's GPT cutouts (cut_gpt_sheets.py): body height scaled, own metrics
            a = build_free(uid, c)
            built[uid], metrics[uid] = a, old_metrics(a[P:P + N0, P:P + N0])
            continue
        if c is not None and c.get("new"):
            a = build_unit(uid, c)
            built[uid], metrics[uid] = a, old_metrics(a[P:P + N0, P:P + N0])
            continue
        cur = np.asarray(Image.open(old_path(uid)).convert("RGBA"))
        if cur.shape[0] != N0:
            raise SystemExit(f"{uid}: current sprite is not 64x64 (run on the 64x64 originals)")
        if c is not None and c.get("free"):
            a, diff = build_free(uid, c), (0, 0)
        else:
            a = build_approved(uid) if c is None else build_unit(uid, c)
            a, diff = finish(uid, a, cur)
        metrics[uid] = old_metrics(cur, centered=bool(c and c.get("free")))
        t, l, r = reach(a)
        print(f"{uid:14s} past the old frame: top {t:3d} left {l:3d} right {r:3d}   restored in the old frame: {diff[0]} px, colors differ (current kept): {diff[1]} px")
        built[uid] = a
    if measure:
        return
    for uid, a in built.items():
        b = crop(a)
        assert not (b[0, :, 3].any() or b[:, 0, 3].any() or b[:, -1, 3].any() or b[-1, :, 3].any()), f"{uid} touches the {BIG}px canvas edge"
        Image.fromarray(b, "RGBA").save(path_of(uid))
    mp = os.path.join(ROOT, "art", "sprites", "metrics.json")
    allm = json.load(open(mp, encoding="utf-8")) if os.path.exists(mp) else {}
    allm.update({os.path.basename(os.path.dirname(path_of(u))) + "/" + u: v for u, v in metrics.items()})
    json.dump(allm, open(mp, "w", encoding="utf-8"), indent=1, sort_keys=True)
    sheets()


def sheets():
    font = ImageFont.truetype(r"C:\Windows\Fonts\malgun.ttf", 13)
    names = {**{f"{c}_{t}": bu.SOLDIER_NAMES[c][t] for c in bu.CATS for t in range(3)}, **{k: v["name"] for k, v in bu.U.items() if "name" in v}}
    groups = [("soldiers", [[f"{c}_{t}" for c in bu.CATS] for t in range(3)]), ("generals", [ids for _, ids in bu.GENERAL_ROWS])]
    for kind, rows in groups:
        maxw = max(Image.open(path_of(u)).width for r in rows for u in r)
        for k in (1, 4):
            cw = maxw * k
            gap = 12 if k == 1 else 10
            cols = max(len(r) for r in rows)
            im = Image.new("RGB", (8 + cols * (cw + gap), 30 + len(rows) * (BIG * k + 24)), (58, 82, 62))
            d = ImageDraw.Draw(im)
            d.text((8, 8), f"{'병사' if kind == 'soldiers' else '장수'} {sum(len(r) for r in rows)}종 {BIG}x{BIG} ({k}x) · 빨강 = 이전 64x64 틀", fill=(255, 255, 255), font=font)
            for r, ids in enumerate(rows):
                for i, uid in enumerate(ids):
                    a = Image.open(path_of(uid)).convert("RGBA")
                    x, y = 8 + i * (cw + gap), 30 + r * (BIG * k + 24)
                    big = a.resize((a.width * k, a.height * k), Image.NEAREST)
                    ox = (cw - big.width) // 2  # centered in the cell (wider sprites: their center column too)
                    im.paste(big, (x + ox, y), big)
                    fx = x + ox + (a.width - N0) // 2 * k
                    d.rectangle((fx, y + PAD_TOP * k, fx + N0 * k - 1, y + (PAD_TOP + N0) * k - 1), outline=(255, 70, 70))
                    d.text((x + cw / 2, y + BIG * k + 3), names.get(uid, uid), fill=(235, 235, 235), font=font, anchor="ma")
            im.save(os.path.join(ROOT, "docs", f"{kind}_sheet_{BIG}_{k}x.png"))


if __name__ == "__main__":
    main()
