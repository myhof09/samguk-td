"""The 2-player map background from the user's GPT image (art/ref/gpt-map/map2p_gpt.png, made by the user, OK to use),
fitted to the game's map geometry (the art moves, the game does not):
  1. banners: the "$"-like dragon symbol on every banner inpainted with the banner's own cloth (shading kept); red
     banners right of the middle -> blue (청군), luminance kept
  2. warp: piecewise-linear per axis so each grey plaza covers its zone's 7x5 cell grid, the loop roads sit on the
     ring path, the castle's roof top sits at the corridor's end; the house strips beside the side rivers and the
     top of the art are left out (the margins are 2 tiles); the river + bridge strips stay at the map edges
  3. castle: cut out with BiRefNet (its own sprite, so the hit flash and damage tint touch only the castle)
Roads, the center cells, the corridor and the barracks are drawn in code from the geometry (src/game/mapart.ts).
    python build_gpt2p.py      (ComfyUI running, for the castle mask)
Writes art/map/gpt2p.webp (1200 x 720 = the 2-player canvas), art/map/gpt2p_castle.{webp,json}, art/map/_gpt2p_debug.png
"""
import json, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of  # noqa: E402

SRC = os.path.join(ROOT, "art", "ref", "gpt-map", "map2p_gpt.png")
# the game (src/sim/map.ts buildMap, T = 48, margins 2 / 2 / 2 / 3 tiles): canvas 1200 x 720, ring A roads at
# x 120 / 504, ring B at 696 / 1080, corridor x 600, top road y 120, plazas y 144..384, bottom road y 408, castle
# (the end of the path) y 552
W, H = 1200, 720
# x: (game x, art x) knots per piece; pieces are [game x0, game x1) with their own knots
X_PIECES = [
    (0, 96, [(0, 20), (96, 135)]),  # left river + bridge
    (96, 1104, [(96, 241), (120, 270), (144, 296), (480, 697), (504, 722), (600, 836), (696, 946), (720, 972),
                (1056, 1374), (1080, 1400), (1104, 1429)]),
    (1104, 1200, [(1104, 1557), (1200, 1672)]),  # right river + bridge
]
Y_KNOTS = [(0, 72), (120, 215), (144, 236), (384, 544), (408, 562), (552, 720), (720, 925)]
SIDE_DY = 10  # the river strips: the bridges a little lower in the art than the spawn lanes
CASTLE = (380, 532, 820, 720)
# banners the detection misses (art x0, y0, x1, y1, cloth): the castle's left front banner touches its red pillars
EXTRA_BANNERS = [(768, 780, 796, 852, "red")]  # output box holding the castle (x0, y0, x1, y1)


def interp(v, knots):
    g, a = zip(*knots)
    return np.interp(v, g, a)


def banners(a):
    """Banner cloth: inpaint the symbol, recolor red -> blue right of the middle."""
    a = a.copy()
    r, g, b = (a[..., i].astype(int) for i in range(3))
    red = (r > 150) & (g < 80) & (b < 80) & (r - g > 90)
    blue = (b > 110) & (r < 90) & (b - g > 45) & (g < 130)
    blue_px = a[blue]
    lum = lambda p: p[..., 0] * 0.3 + p[..., 1] * 0.59 + p[..., 2] * 0.11
    order = np.argsort(lum(blue_px.astype(float)))
    ramp = blue_px[order]  # blue cloth colors from dark to light
    ramp_l = lum(ramp.astype(float))
    found = []
    for cloth, name in ((red, "red"), (blue, "blue")):
        f = ndimage.binary_fill_holes(ndimage.binary_closing(cloth, iterations=3))
        lab, _ = ndimage.label(f)
        for i, sl in enumerate(ndimage.find_objects(lab)):
            h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
            if (lab[sl] == i + 1).sum() < 150 or h < w * 1.3 or w > 40 or h > 100:
                continue
            found.append((name, sl, lab == i + 1))
    for x0, y0, x1, y1, name in EXTRA_BANNERS:
        cl = (red if name == "red" else blue)
        box = np.zeros_like(cl)
        box[y0:y1, x0:x1] = True
        found.append((name, (slice(y0, y1), slice(x0, x1)), ndimage.binary_fill_holes(ndimage.binary_closing(cl & box, iterations=3)) & box))
    for name, sl, region in found:
        y0, y1, x0, x1 = sl[0].start, sl[0].stop, sl[1].start, sl[1].stop
        reg = region[y0:y1, x0:x1]
        sub = a[y0:y1, x0:x1].astype(int)
        cl = (red if name == "red" else blue)[y0:y1, x0:x1] & reg
        # the symbol: pixels inside the banner (not its outer 2 px) that are not cloth, between 10% and 90% of its height
        inner = ndimage.binary_erosion(reg, iterations=2)
        rows = np.zeros_like(reg)
        rows[int((y1 - y0) * 0.1):int((y1 - y0) * 0.9)] = True
        # not cloth, or cloth far from its row's typical cloth color (a faint symbol still reads as red / blue)
        med = np.array([np.median(sub[y][cl[y]], axis=0) if cl[y].sum() >= 3 else [0, 0, 0] for y in range(len(sub))])
        far = np.abs(sub - med[:, None, :]).sum(-1) > 70
        sym = inner & rows & (~cl | far)
        sym = ndimage.binary_dilation(sym) & inner  # its soft edge too
        good = cl & ~sym
        if good.sum() < 10:
            continue
        _, (iy, ix) = ndimage.distance_transform_edt(~good, return_indices=True)
        sub[sym] = sub[iy[sym], ix[sym]]
        if name == "red" and (x0 + x1) / 2 > 836:  # 청군 side: blue cloth, same luminance
            cloth_now = reg & (sub[..., 0] - sub[..., 1] > 60)
            L = lum(sub[cloth_now].astype(float))
            sub[cloth_now] = ramp[np.clip(np.searchsorted(ramp_l, L * 0.95), 0, len(ramp) - 1)]
        a[y0:y1, x0:x1] = sub
    print("banners:", len(found))
    return a


def warp(a):
    blur = ndimage.gaussian_filter(a.astype(np.float32), sigma=(0.45, 0.45, 0))  # light antialias (scale ~0.84)
    gy = np.arange(H) + 0.5
    out = np.zeros((H, W, 3), np.float32)
    for gx0, gx1, kn in X_PIECES:
        gx = np.arange(gx0, gx1) + 0.5
        ax = interp(gx, kn)
        ay = interp(gy, Y_KNOTS) + (SIDE_DY if gx0 in (0, 1104) else 0)
        yy, xx = np.meshgrid(ay - 0.5, ax - 0.5, indexing="ij")
        for c in range(3):
            out[:, gx0:gx1, c] = ndimage.map_coordinates(blur[..., c], [yy, xx], order=1, mode="nearest")
    return np.clip(out + 0.5, 0, 255).astype(np.uint8)


def main():
    a = np.asarray(Image.open(SRC).convert("RGB"))
    a = banners(a)
    g = warp(a)
    Image.fromarray(g).save(os.path.join(HERE, "gpt2p.webp"), lossless=True)
    # castle cutout (BiRefNet on the castle box, upscaled 4x for the mask, then back)
    x0, y0, x1, y1 = CASTLE
    crop = Image.fromarray(g[y0:y1, x0:x1])
    tmp = os.path.join(HERE, "_build", "gpt2p_castle_src.png")
    os.makedirs(os.path.dirname(tmp), exist_ok=True)
    crop.resize((crop.width * 4, crop.height * 4), Image.NEAREST).save(tmp)
    m = np.asarray(Image.fromarray(mask_of(tmp).astype(np.uint8) * 255).resize(crop.size, Image.BOX)) > 127
    lab, n = ndimage.label(m)  # the biggest part only (no stray trees)
    if n > 1:
        m = lab == (np.argmax(ndimage.sum(m, lab, range(1, n + 1))) + 1)
    ys, xs = np.where(m)
    cut = np.dstack([g[y0:y1, x0:x1], m.astype(np.uint8) * 255])[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    Image.fromarray(cut, "RGBA").save(os.path.join(HERE, "gpt2p_castle.webp"), lossless=True)
    box = {"x": int(x0 + xs.min()), "y": int(y0 + ys.min()), "w": int(cut.shape[1]), "h": int(cut.shape[0])}
    json.dump(box, open(os.path.join(HERE, "gpt2p_castle.json"), "w"))
    print("castle", box)
    # debug: the game geometry over the art (paths red, cells white, barracks yellow, center cells cyan)
    d = Image.fromarray(g).convert("RGBA")
    from PIL import ImageDraw
    dr = ImageDraw.Draw(d, "RGBA")
    px = lambda t: 96 + t * 48
    for ox in (0, 12):
        for cx in range(7):
            for cy in range(5):
                dr.rectangle([px(ox + 1 + cx), px(1 + cy), px(ox + 2 + cx) - 1, px(2 + cy) - 1], outline=(255, 255, 255, 160))
        dr.rectangle([px(ox + 0.5), px(0.5), px(ox + 8.5), px(6.5)], outline=(255, 0, 0, 255), width=2)
        dr.rectangle([px(ox), 446, px(ox + 9) - 1, 493], outline=(255, 220, 0, 255), width=2)
    for c in (9, 11):
        for row in range(1, 9):
            dr.rectangle([px(c), px(row), px(c + 1) - 1, px(row + 1) - 1], outline=(0, 255, 255, 200))
    dr.line([px(8.5), px(0.5), px(12.5), px(0.5)], fill=(255, 0, 0, 255), width=2)
    dr.line([px(10.5), px(0.5), px(10.5), px(9.5)], fill=(255, 0, 0, 255), width=2)
    dr.line([0, px(3.5), px(0.5), px(3.5)], fill=(255, 0, 0, 255), width=2)
    dr.line([px(20.5), px(3.5), W, px(3.5)], fill=(255, 0, 0, 255), width=2)
    dr.rectangle([box["x"], box["y"], box["x"] + box["w"], box["y"] + box["h"]], outline=(255, 0, 255, 255))
    d.save(os.path.join(HERE, "_gpt2p_debug.png"))


if __name__ == "__main__":
    main()
