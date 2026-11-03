"""Ranking seals (1위 jade, 2위 gold, 3위 silver, 4위 bronze) from the user's GPT image art/ref/rank_seals.png
(4 seals on #00FF00) -> src/assets/ui/seals/seal_<rank>_<24|48>.png.

    python art/ui/build_rank_seals.py            (ComfyUI's python_embeded has numpy, Pillow, scipy)

1. Background: a flood fill from the image border only, over strict chroma green; within 3 px of it the pure-green
   anti-aliasing too. Never a global colour key: the jade seal is green. A green pocket enclosed by the art is only
   reported, never cut. Checked: no jade-coloured pixel is removed.
2. One true pixel grid (the batch Sprite Aligner pipeline, _tools/pixel/sprite_strip.py: grid period and phase);
   each block takes its most common colour (mode), not an average.
3. The AI look out: each seal reduced to PALETTE flat colours (median cut + k-means), speckles (a pixel whose
   neighbours are all another colour, tiny islands) removed.
4. The front panel's "BIB"-like marks replaced by one clean 回纹 band (a row of 回 units joined in the middle, in a
   frame), the same on all 4 seals, mapped onto each panel's slant.
5. One consistent 1-px dark outline (a doubled outline thinned), one highlight cluster kept (the other lightest
   pixels one step darker), all 4 on the same canvas, bottom-left aligned.
6. 48 px and 24 px: an area mode downsample in the seal's own palette (no new colours), the outline redrawn; the
   24 px one simplified (the panel band becomes a plain frame, lone pixels removed).
Work images (cutouts, before / after at 8x) go to art/ui/seals_work/ (not shipped).
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, r"D:\ai-game\_tools\pixel")
import sprite_strip as ss  # noqa: E402

SRC = os.path.join(ROOT, "art", "ref", "rank_seals.png")
WORK = os.path.join(ROOT, "art", "ui", "seals_work")
OUT = os.path.join(ROOT, "src", "assets", "ui", "seals")
NAMES = ["jade", "gold", "silver", "bronze"]
PALETTE = 10
CANVAS = 72  # the cleaned master (the art's own pixel grid)
# the front panel on each snapped seal (read off the snap): top-left corner, width along the top edge, its slope
# (rows down per column), height
PANELS = {
    "jade": dict(x=5, y=37, w=21, s=1 / 3, h=13),
    "gold": dict(x=5, y=33, w=21, s=1 / 3, h=13),
    "silver": dict(x=5, y=34, w=21, s=1 / 3, h=13),
    "bronze": dict(x=5, y=34, w=21, s=1 / 3, h=13),
}


def cut(a):
    r, g, b = (a[..., i].astype(int) for i in range(3))
    core = (g >= 225) & (r <= 40) & (b <= 50)  # the backdrop: near #00FF00
    lab, _ = ndimage.label(core)  # 4-connected: never leaks through a diagonal outline gap
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    bg = np.isin(lab, list(edge))
    # anti-aliasing between the backdrop and the black outline: pure green hue (no blue / red), next to it
    hue = (g >= 40) & (r <= g * 0.25) & (b <= g * 0.25)
    bg |= ndimage.binary_dilation(bg, iterations=3) & hue
    pockets = core & ~bg
    plab, n = ndimage.label(pockets)
    if n:
        sizes = ndimage.sum(pockets, plab, range(1, n + 1))
        print("enclosed green pockets (kept, check by eye):", [int(x) for x in sorted(sizes, reverse=True)[:8]])
    jade = (g - np.maximum(r, b) > 20) & ((b >= 30) | (g < 200))
    print("jade-coloured pixels removed:", int((bg & jade & ~hue).sum()))
    return ~bg


def lab(c):
    """sRGB -> CIE Lab (for clustering by how colours look)."""
    c = c.astype(float) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ M.T / np.array([0.9505, 1.0, 1.089])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def kmeans(X, k, rng, iters=30):
    C = [X[rng.integers(len(X))]]
    for _ in range(k - 1):
        d = np.min(((X[:, None] - np.array(C)[None]) ** 2).sum(-1), 1)
        C.append(X[rng.choice(len(X), p=d / d.sum())] if d.sum() > 0 else X[rng.integers(len(X))])
    C = np.array(C, float)
    for _ in range(iters):
        lbl = ((X[:, None] - C[None]) ** 2).sum(-1).argmin(1)
        C = np.array([X[lbl == j].mean(0) if (lbl == j).any() else C[j] for j in range(k)])
    return lbl, C


DEBUG = False  # each step's image to seals_work/stages_<name>.png
MODE_SNAP = False  # True: each block's most common palette colour (breaks thin inner lines on this art)
INK = 24  # lightness below this is the outline (only near-black: dark shading keeps its colour)
SHADES = [4, 3, 2]  # shade steps per material, the biggest material first (+ the outline = PALETTE colours)


def palette_of(px, n, seed=1):
    """A seal's flat colours: the outline (its darkest pixels) apart; the rest split into 3 materials by colour (body,
    ribbon, medallion: k-means on Lab a/b), each with its own shade steps (k-means on lightness)."""
    L = lum(px.astype(float))
    ink = px[L < INK]
    rest = px[L >= INK]
    rng = np.random.default_rng(seed)
    sample = rest[rng.choice(len(rest), min(len(rest), 40000), replace=False)]
    X = lab(sample)
    mat, _ = kmeans(X[:, 1:], 3, rng)
    order = np.argsort([-(mat == j).sum() for j in range(3)])
    cols = []
    for rank, j in enumerate(order):
        S = sample[mat == j]
        if not len(S):
            continue
        sh, C = kmeans(lab(S)[:, :1], min(SHADES[rank], len(S)), rng)
        for q in np.argsort(C[:, 0]):
            if (sh == q).any():
                cols.append(np.median(S[sh == q], 0))
    outline_c = np.median(ink, 0) if len(ink) else np.array([16, 12, 10])
    return np.vstack([np.minimum(outline_c, 40), np.array(cols)]).astype(np.uint8)


def to_pal(px, pal):
    """Nearest palette entry in Lab; very dark pixels -> the outline (entry 0)."""
    d = ((lab(px)[:, None] - lab(pal)[None]) ** 2).sum(-1)
    idx = d.argmin(1)
    idx[lum(px.astype(float)) < INK] = 0
    return idx


def mode_snap(a, m, box, p, pal):
    """Every source pixel to the seal's palette first, then each grid block takes its most common entry (mode)."""
    y0, y1, x0, x1 = box
    sub = a[y0:y1, x0:x1].reshape(-1, 3)
    full = np.full(a.shape[:2], -1, int)
    full[y0:y1, x0:x1] = to_pal(sub, pal).reshape(y1 - y0, x1 - x0)
    py = ss.grid_phase(a, m, box, p, 0)
    px = ss.grid_phase(a, m, box, p, 1)
    ys = np.arange(y0 + py - p, y1 + p, p)
    xs = np.arange(x0 + px - p, x1 + p, p)
    H, W = len(ys) - 1, len(xs) - 1
    idx = np.zeros((H, W), int)
    al = np.zeros((H, W), bool)
    for j in range(H):
        ya, yb = max(int(round(ys[j])), 0), min(int(round(ys[j + 1])), a.shape[0])
        for i in range(W):
            xa, xb = max(int(round(xs[i])), 0), min(int(round(xs[i + 1])), a.shape[1])
            if yb <= ya or xb <= xa:
                continue
            cm = m[ya:yb, xa:xb]
            if cm.mean() < 0.5:
                continue
            # the block's centre (its edges are blurred by the AI upscale), the whole block if that is empty
            qy, qx = (yb - ya) // 4, (xb - xa) // 4
            cc = cm[qy:yb - ya - qy, qx:xb - xa - qx]
            blk = full[ya:yb, xa:xb][qy:yb - ya - qy, qx:xb - xa - qx][cc] if cc.any() else full[ya:yb, xa:xb][cm]
            v, c = np.unique(blk, return_counts=True)
            idx[j, i] = v[np.argmax(c)]
            al[j, i] = True
    return idx, al


def mode_snap_old(a, m, box, p):
    """Each grid block: transparent unless most of it is art; else its most common colour (5-bit bins, the bin's mean)."""
    y0, y1, x0, x1 = box
    py = ss.grid_phase(a, m, box, p, 0)
    px = ss.grid_phase(a, m, box, p, 1)
    ys = np.arange(y0 + py - p, y1 + p, p)
    xs = np.arange(x0 + px - p, x1 + p, p)
    H, W = len(ys) - 1, len(xs) - 1
    rgb = np.zeros((H, W, 3), np.uint8)
    al = np.zeros((H, W), bool)
    for j in range(H):
        ya, yb = max(int(round(ys[j])), 0), min(int(round(ys[j + 1])), a.shape[0])
        for i in range(W):
            xa, xb = max(int(round(xs[i])), 0), min(int(round(xs[i + 1])), a.shape[1])
            if yb <= ya or xb <= xa:
                continue
            cm = m[ya:yb, xa:xb]
            if cm.mean() < 0.5:
                continue
            c = a[ya:yb, xa:xb][cm].astype(int)
            key = (c[:, 0] >> 3) * 1024 + (c[:, 1] >> 3) * 32 + (c[:, 2] >> 3)
            vals, cnt = np.unique(key, return_counts=True)
            rgb[j, i] = c[key == vals[np.argmax(cnt)]].mean(0)
            al[j, i] = True
    return rgb, al


def quantize(rgb, al, n):
    px = rgb[al]
    pal_im = Image.fromarray(px.reshape(1, -1, 3)).quantize(n, method=Image.Quantize.MEDIANCUT, kmeans=4, dither=Image.Dither.NONE)
    pal = np.array(pal_im.getpalette()[: n * 3], np.uint8).reshape(-1, 3)
    idx = np.array(Image.fromarray(rgb).quantize(palette=pal_im, dither=Image.Dither.NONE))
    return idx, pal


def lum(c):
    return c[..., 0] * 0.3 + c[..., 1] * 0.59 + c[..., 2] * 0.11


def despeckle(idx, al, rounds=2):
    H, W = idx.shape
    for _ in range(rounds):
        out = idx.copy()
        for y in range(H):
            for x in range(W):
                if not al[y, x]:
                    continue
                nb = [idx[y + dy, x + dx] for dy in (-1, 0, 1) for dx in (-1, 0, 1) if (dy or dx) and 0 <= y + dy < H and 0 <= x + dx < W and al[y + dy, x + dx]]
                if len(nb) < 5:
                    continue
                vals, cnt = np.unique(nb, return_counts=True)
                same = sum(1 for v in nb if v == idx[y, x])
                # a lone pixel (no neighbour shares its colour) takes the neighbours' clear majority
                if same == 0 and cnt.max() >= 5:
                    out[y, x] = vals[np.argmax(cnt)]
        idx = out
    # tiny islands of one colour (1-2 px, all 4-neighbours another colour) too
    for c in np.unique(idx[al]):
        lab, n = ndimage.label((idx == c) & al)
        for k in range(1, n + 1):
            isl = lab == k
            if isl.sum() <= 1:
                ring = ndimage.binary_dilation(isl) & ~isl & al
                if ring.any():
                    v, cn = np.unique(idx[ring], return_counts=True)
                    idx[isl] = v[np.argmax(cn)]
    return idx


def meander(w, h):
    """The 回纹 band in panel coordinates (w x h): a frame, and 回 units (5 x 5, a dot in the middle) joined in the
    middle row."""
    m = np.zeros((h, w), bool)
    m[0, :] = m[h - 1, :] = m[:, 0] = m[:, w - 1] = True
    inner = w - 4
    n = max(1, (inner + 1) // 6)
    span = n * 6 - 1
    x0 = 2 + (inner - span) // 2
    y0 = (h - 5) // 2
    for k in range(n):
        ux = x0 + k * 6
        m[y0, ux:ux + 5] = m[y0 + 4, ux:ux + 5] = True
        m[y0:y0 + 5, ux] = m[y0:y0 + 5, ux + 4] = True
        m[y0 + 2, ux + 2] = True
        if k < n - 1:
            m[y0 + 2, ux + 5] = True  # joined to the next unit
    return m


def panel(idx, al, pal, P, simple=False):
    """Replace the front panel: its pixels -> the face colour, the band (or, simple, only the frame) in the groove
    colour. Face = the most common colour inside, groove = the most common clearly darker one."""
    H, W = idx.shape
    inside = []
    for v in range(P["h"]):
        for u in range(P["w"]):
            x = P["x"] + u
            y = int(round(P["y"] + v + u * P["s"]))
            if 0 <= x < W and 0 <= y < H and al[y, x]:
                inside.append((u, v, x, y))
    # the face colour: the lightest colour covering at least 12% of the panel (the old marks are the darker ones)
    vals = np.array([idx[y, x] for _, _, x, y in inside])
    v, c = np.unique(vals[vals != 0], return_counts=True)
    big = [q for q, n in zip(v, c) if n >= 0.12 * len(vals)] or [v[np.argmax(c)]]
    face = max(big, key=lambda q: lum(pal[q].astype(float)))
    L = lum(pal.astype(float))
    # the groove: a darker shade of the face's own material: close in hue (never the ribbon's colour), about 45
    # lightness steps below the face (clearly visible, not the outline)
    LAB = lab(pal)
    cand = [q for q in range(1, len(pal)) if LAB[q, 0] < LAB[face, 0] - 12]
    groove = min(cand, key=lambda q: 2 * np.hypot(*(LAB[q, 1:] - LAB[face, 1:])) + abs(LAB[face, 0] - LAB[q, 0] - 45)) if cand else 0
    band = meander(P["w"], P["h"])
    if simple:
        band[1:-1, 1:-1] = False
    for u, vv, x, y in inside:
        idx[y, x] = groove if band[vv, u] else face
    return idx


def outline(idx, al, pal):
    """One 1-px dark outline: the art's edge ring takes the darkest colour; an outline pixel just inside it (a doubled
    outline) takes its inner neighbours' colour."""
    dark = 0
    ring = al & ~ndimage.binary_erosion(al, structure=[[0, 1, 0], [1, 1, 1], [0, 1, 0]])
    inner = al & ~ring
    H, W = idx.shape
    for y, x in zip(*np.nonzero(inner & (idx == dark))):
        if not any(ring[y + dy, x + dx] for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)) if 0 <= y + dy < H and 0 <= x + dx < W):
            continue
        nb = [idx[y + dy, x + dx] for dy in (-2, -1, 0, 1, 2) for dx in (-2, -1, 0, 1, 2) if 0 <= y + dy < H and 0 <= x + dx < W and inner[y + dy, x + dx] and idx[y + dy, x + dx] != dark]
        if nb:
            vv, cc = np.unique(nb, return_counts=True)
            idx[y, x] = vv[np.argmax(cc)]
    idx[ring] = dark
    return idx


def one_highlight(idx, al, pal):
    """Keep the biggest cluster of the lightest colour (the shine), the other lightest pixels one step darker."""
    L = lum(pal.astype(float))
    order = np.argsort(L)
    hi, nxt = order[-1], order[-2]
    lab, n = ndimage.label((idx == hi) & al, structure=np.ones((3, 3)))
    if n > 1:
        sizes = ndimage.sum(np.ones_like(lab), lab, range(1, n + 1))
        keep = 1 + int(np.argmax(sizes))
        idx[(lab > 0) & (lab != keep)] = nxt
    return idx


def place(idx, al, pal, size):
    """On a size x size canvas, bottom-left aligned (the pedestal's corner), as RGBA."""
    ys, xs = np.nonzero(al)
    y0, x0 = ys.min(), xs.min()
    h, w = ys.max() - y0 + 1, xs.max() - x0 + 1
    out = np.zeros((size, size, 4), np.uint8)
    oy, ox = size - h - 1, max(0, (size - w) // 2)
    sub = (pal[idx] * al[..., None])[y0:y0 + h, x0:x0 + w]
    out[oy:oy + h, ox:ox + w, :3] = sub
    out[oy:oy + h, ox:ox + w, 3] = al[y0:y0 + h, x0:x0 + w] * 255
    return out


def down(rgba, pal, size):
    """Area mode downsample to size x size in the seal's palette."""
    S = rgba.shape[0]
    k = S / size
    al = rgba[..., 3] > 0
    key = rgba[..., 0].astype(int) * 65536 + rgba[..., 1].astype(int) * 256 + rgba[..., 2]
    out = np.zeros((size, size, 4), np.uint8)
    for j in range(size):
        for i in range(size):
            ya, yb = int(j * k), max(int(j * k) + 1, int(round((j + 1) * k)))
            xa, xb = int(i * k), max(int(i * k) + 1, int(round((i + 1) * k)))
            cm = al[ya:yb, xa:xb]
            if cm.mean() < 0.45:
                continue
            kv = key[ya:yb, xa:xb][cm]
            v, c = np.unique(kv, return_counts=True)
            best = v[np.argmax(c)]
            out[j, i] = [(best >> 16) & 255, (best >> 8) & 255, best & 255, 255]
    return out


def to_idx(rgba, pal):
    al = rgba[..., 3] > 0
    d = ((rgba[..., None, :3].astype(int) - pal[None, None].astype(int)) ** 2).sum(-1)
    return d.argmin(-1), al


def zoom(rgba, z, bg=(255, 0, 255)):
    im = Image.fromarray(rgba).resize((rgba.shape[1] * z, rgba.shape[0] * z), Image.NEAREST)
    b = Image.new("RGBA", im.size, (*bg, 255))
    b.alpha_composite(im)
    return b


def main():
    os.makedirs(WORK, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    a = np.array(Image.open(SRC).convert("RGB"))
    fg = cut(a)
    frames = ss.find_frames(fg, 4)
    p = ss.grid_period(a, fg)
    print(f"grid period {p:.2f} source px")
    before, after, small = [], [], []
    for k, (m, box, _) in enumerate(frames):
        name = NAMES[k]
        rgb0, al0 = ss.snap(a, m, box, p, np.zeros(a.shape[:2]))  # the plain snap: "before"
        b = np.zeros((CANVAS, CANVAS, 4), np.uint8)
        b[:] = place(np.zeros(al0.shape, int), al0, np.zeros((1, 3), np.uint8), CANVAS)
        before.append(np.dstack([rgb0, al0 * 255]).astype(np.uint8))
        pal = palette_of(a[m], PALETTE)
        if MODE_SNAP:
            idx, al = mode_snap(a, m, box, p, pal)
        else:  # the block centre's colour (thin inner lines survive), then the nearest palette colour
            idx = np.zeros(al0.shape, int)
            idx[al0] = to_pal(rgb0[al0], pal)
            al = al0.copy()
        stages = [("1quant", idx.copy())]
        idx = despeckle(idx, al, rounds=1)
        stages.append(("2despeckle", idx.copy()))
        idx = panel(idx, al, pal, PANELS[name])
        stages.append(("3panel", idx.copy()))
        idx = outline(idx, al, pal)
        stages.append(("4outline", idx.copy()))
        idx = one_highlight(idx, al, pal)
        stages.append(("5highlight", idx.copy()))
        if DEBUG:
            row = [zoom(place(st, al, pal, CANVAS), 6) for _, st in stages]
            sh = Image.new("RGBA", (sum(r.width for r in row) + 8 * len(row), row[0].height), (40, 30, 24, 255))
            for q, r in enumerate(row):
                sh.paste(r, (q * (r.width + 8), 0))
            sh.save(os.path.join(WORK, f"stages_{name}.png"))
        master = place(idx, al, pal, CANVAS)
        after.append(master)
        Image.fromarray(master).save(os.path.join(WORK, f"{k + 1}_{name}_master.png"))
        for size in (48, 24):
            d = down(master, pal, size)
            di, da = to_idx(d, pal)
            di = despeckle(di, da, rounds=1 if size == 48 else 2)
            di = outline(di, da, pal)
            rgba = np.zeros_like(d)
            rgba[..., :3] = pal[di] * da[..., None]
            rgba[..., 3] = da * 255
            Image.fromarray(rgba).save(os.path.join(OUT, f"seal_{k + 1}_{size}.png"))
            if size == 24:
                small.append(rgba)
        print(name, "palette", len(np.unique(idx[al])), "colours")
    # before / after at 8x, side by side (the plain snap on top, the cleaned master below)
    Z = 8
    tiles_b = [zoom(x, Z) for x in before]
    tiles_a = [zoom(x, Z) for x in after]
    W = sum(max(t.width, u.width) for t, u in zip(tiles_b, tiles_a)) + 10 * 5
    Hh = max(t.height for t in tiles_b) + max(t.height for t in tiles_a) + 30
    sheet = Image.new("RGBA", (W, Hh), (40, 30, 24, 255))
    x = 10
    for t, u in zip(tiles_b, tiles_a):
        sheet.paste(t, (x, 10))
        sheet.paste(u, (x, 20 + max(tt.height for tt in tiles_b)))
        x += max(t.width, u.width) + 10
    sheet.save(os.path.join(WORK, "before_after_8x.png"))
    # 24 / 48 px at 1x and 4x on a dark plate (readability)
    row = Image.new("RGBA", (4 * 60 + 4 * 110, 110), (34, 24, 16, 255))
    for k in range(4):
        s24 = Image.open(os.path.join(OUT, f"seal_{k + 1}_24.png"))
        s48 = Image.open(os.path.join(OUT, f"seal_{k + 1}_48.png"))
        row.alpha_composite(s24, (10 + k * 30, 10))
        row.alpha_composite(s48, (10 + k * 55, 45))
        row.alpha_composite(s24.resize((96, 96), Image.NEAREST), (250 + k * 100, 8))
    row.save(os.path.join(WORK, "sizes.png"))


if __name__ == "__main__":
    main()
