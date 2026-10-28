"""The 4-player map background, composed in code on the game layout (docs/ui/map4p-layout-guide.png, src/map4/geo4.ts)
from pieces of the user's GPT images (both made by the user, OK to use):
  art/ref/gpt-map/map4p_v3_props.png  forest, rocks, river, bridges, each camp's props (already in its team color:
                                      top-left red, top-right blue, bottom-left yellow, bottom-right green), the castle
  art/map/gpt2p.webp (map2p_v2 fitted) plaza stone with its drawn 48 px cells, the wooden barracks bars
The game draws on top (src/map4/art4.ts): the roads (src/game/roadpaint.ts, rounded, organic), the shared cells, the
castle sprite and its HP bar.
    python build_gpt4p.py      (ComfyUI running, for the castle mask)
Writes art/map/gpt4p.webp (1584 x 1344 = the 4-player world), gpt4p_castle.{webp,json}, _gpt4p_debug.png
"""
import json, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of  # noqa: E402

V3 = Image.open(os.path.join(ROOT, "art", "ref", "gpt-map", "map4p_v3_props.png")).convert("RGB")
P2 = Image.open(os.path.join(HERE, "gpt2p.webp")).convert("RGB")
T, M = 48, 96
W, H = M + 31 * T, M + 26 * T  # 1584 x 1344
px = lambda t: round(M + t * T)
py = lambda t: round(M + t * T)
K = 1.05  # the art's props at this scale (the castle ~300 px wide, like the 2-player castle)
ZONES = [(2, 0), (18, 0), (2, 14), (18, 14)]  # ring top-left tiles (geo4: approach 2, ringW 9, ringH 7, gaps 7)
TEAM = [(184, 50, 42), (61, 111, 184), (212, 165, 42), (47, 158, 79)]  # 홍 청 황 녹
barY = lambda oy: M + (oy + 7) * T + 14
random.seed(7)


def arr(im):
    return np.asarray(im).astype(np.int16)


def masks(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    sandy = (r > 185) & (g > 130) & (b < 140) & (r - b > 60) & (r > g + 25)  # road dirt (grass highlights are greener)
    water = (b > 150) & (b > r + 40)
    green = (g > r + 6) & (g > b + 6)
    return sandy, water, green


def forest_windows(size=176):
    """Windows of the art with only forest, grass and rocks (no road, water, plaza, buildings)."""
    a = arr(V3)
    sandy, water, green = masks(a)
    grey = (np.abs(a[..., 0] - a[..., 1]) < 14) & (np.abs(a[..., 1] - a[..., 2]) < 14) & (a[..., 0] > 120) & (a[..., 0] < 190)
    out = []
    for y in range(0, V3.height - size, 24):
        for x in range(0, V3.width - size, 24):
            sl = (slice(y, y + size), slice(x, x + size))
            if sandy[sl].mean() < 0.004 and water[sl].mean() < 0.004 and green[sl].mean() > 0.55 and grey[sl].mean() < 0.12:
                out.append((x, y))
    return out, size


def background():
    """Forest everywhere: art windows (scale K) laid on a jittered grid, each with a soft round edge over the others."""
    wins, size = forest_windows()
    print("forest windows", len(wins))
    canvas = Image.new("RGB", (W, H), (60, 110, 40))
    s = round(size * K)
    feather = Image.new("L", (s, s), 0)
    ImageDraw.Draw(feather).rounded_rectangle([10, 10, s - 10, s - 10], radius=40, fill=255)
    feather = feather.filter(ImageFilter.GaussianBlur(10))
    step = s - 46
    cells = [(x, y) for y in range(-30, H, step) for x in range(-30, W, step)]
    random.shuffle(cells)
    for x, y in cells:
        wx, wy = random.choice(wins)
        patch = V3.crop((wx, wy, wx + size, wy + size)).resize((s, s), Image.LANCZOS)
        if random.random() < 0.5:
            patch = patch.transpose(Image.FLIP_LEFT_RIGHT)
        canvas.paste(patch, (x + random.randint(-12, 12), y + random.randint(-12, 12)), feather)
    return canvas


def river(canvas):
    """The art's left river band (rows without its bridge) down the left edge, mirrored down the right edge."""
    band = V3.crop((0, 0, 150, V3.height))
    top, bot = band.crop((0, 0, 150, 520)), band.crop((0, 600, 150, V3.height))
    col = Image.new("RGB", (150, top.height + bot.height))
    col.paste(top, (0, 0))
    col.paste(bot, (0, top.height))
    col = col.resize((round(150 * K), round(col.height * K)), Image.LANCZOS)
    if col.height < H:  # extend with the band's middle
        ext = Image.new("RGB", (col.width, H))
        ext.paste(col, (0, 0))
        ext.paste(col.crop((0, col.height - (H - col.height) - 200, col.width, col.height - 200)), (0, col.height))
        col = ext
    col = col.crop((0, 0, col.width, H))
    fade = Image.new("L", col.size, 255)
    g = np.asarray(fade).astype(np.float32)
    g[:, -30:] = np.linspace(255, 0, 30)[None, :]  # fade into the forest on its inner side
    fade = Image.fromarray(g.astype(np.uint8))
    canvas.paste(col, (0, 0), fade)
    canvas.paste(col.transpose(Image.FLIP_LEFT_RIGHT), (W - col.width, 0), fade.transpose(Image.FLIP_LEFT_RIGHT))


def water_x(canvas, y, left):
    """Middle of the water on row y in the river band."""
    a = arr(canvas.crop((0, y - 2, W, y + 3)))
    _, water, _ = masks(a)
    xs = np.where(water.any(axis=0))[0]
    xs = xs[xs < 190] if left else xs[xs > W - 190]
    return int(np.median(xs)) if len(xs) else (60 if left else W - 60)


def cut(box, mode="props"):
    """A piece of the art with transparency: props = everything but grass, trees, road and water (buildings, banners,
    tents, fences, torches, rocks); BiRefNet for the castle."""
    im = V3.crop(box)
    a = arr(im)
    if mode == "birefnet":
        tmp = os.path.join(HERE, "_build", "v3_castle.png")
        os.makedirs(os.path.dirname(tmp), exist_ok=True)
        im.resize((im.width * 3, im.height * 3), Image.NEAREST).save(tmp)
        m = np.asarray(Image.fromarray(mask_of(tmp).astype(np.uint8) * 255).resize(im.size, Image.BOX)) > 127
    else:
        sandy, water, green = masks(a)
        lum = a @ np.array([0.3, 0.59, 0.11])
        dark_green = green & (lum < 120)
        m = ~(green | sandy | water | dark_green)
        m = ndimage.binary_opening(m, iterations=1)
        m = ndimage.binary_closing(m, iterations=2)
        lab, n = ndimage.label(m)
        if n:
            sz = ndimage.sum(m, lab, range(1, n + 1))
            m = np.isin(lab, np.nonzero(sz >= 60)[0] + 1)
        m = ndimage.binary_fill_holes(m)
    rgba = np.dstack([np.asarray(im), (m * 255).astype(np.uint8)])
    return Image.fromarray(rgba, "RGBA")


def place(canvas, piece, x, y, w=None, anchor="tl", flip=False):
    """Paste a cut piece scaled to width w (or K), top-left / bottom-left at (x, y)."""
    s = (w / piece.width) if w else K
    p = piece.resize((round(piece.width * s), round(piece.height * s)), Image.LANCZOS)
    if flip:
        p = p.transpose(Image.FLIP_LEFT_RIGHT)
    if anchor == "bl":
        y -= p.height
    # soft shadow (light from the top-left)
    sh = Image.new("RGBA", p.size, (0, 0, 0, 0))
    sh.putalpha(p.getchannel("A").point(lambda v: int(v * 0.35)).filter(ImageFilter.GaussianBlur(3)))
    canvas.paste((10, 20, 8), (round(x) + 4, round(y) + 5), sh.getchannel("A"))
    canvas.paste(p, (round(x), round(y)), p)
    return p.size


def tint(im, col, k):
    a = arr(im).astype(np.float32)
    L = a @ np.array([0.3, 0.59, 0.11])
    c = np.array(col, np.float32)
    t = L[..., None] * c / (c @ np.array([0.3, 0.59, 0.11]))
    return Image.fromarray(np.clip(a + (t - a) * k, 0, 255).astype(np.uint8))


def main():
    canvas = background()
    river(canvas)
    # bridges on the entrance lanes (the zones' middle rows), over the water
    bridge = V3.crop((28, 532, 98, 594)).resize((round(70 * K), round(62 * K)), Image.LANCZOS)
    for i, (ox, oy) in enumerate(ZONES):
        y = py(oy + 3.5)
        left = i % 2 == 0
        wx = water_x(canvas, y, left)
        canvas.paste(bridge if left else bridge.transpose(Image.FLIP_LEFT_RIGHT), (wx - bridge.width // 2, y - bridge.height // 2 - 2))
    # plazas: the 2-player plaza (its drawn cells sit on the 48 px grid) under each 7x5 board, team colored
    plaza = P2.crop((px(1), py(1), px(8), py(6)))
    for i, (ox, oy) in enumerate(ZONES):
        canvas.paste(tint(plaza, TEAM[i], 0.2), (px(ox + 1), py(oy + 1)))
    # the central loop's stone patch (3x3 tiles inside the loop)
    canvas.paste(P2.crop((px(2), py(2), px(5), py(5))), (px(13), py(9)))
    # barracks bars (the 2-player bar art), a light team cast
    bar = P2.crop((px(0), barY(0), px(9), barY(0) + T))
    for i, (ox, oy) in enumerate(ZONES):
        canvas.paste(tint(bar, TEAM[i], 0.15), (px(ox), barY(oy)))
    # camp props from the art, each camp its own (already in its team color)
    PROPS = {  # art boxes: top / bottom strip, outer side, inner piece
        0: dict(strip=(140, 100, 600, 216), side=(118, 222, 196, 420), inner=(522, 318, 574, 404)),
        1: dict(strip=(760, 100, 1232, 216), side=(1166, 222, 1240, 420), inner=(784, 318, 836, 404)),
        2: dict(strip=(150, 908, 602, 1006), side=(158, 690, 236, 900)),
        3: dict(strip=(748, 906, 1216, 1006), side=(1138, 690, 1226, 900), inner=(758, 600, 1032, 702)),
    }
    for i, (ox, oy) in enumerate(ZONES):
        p = PROPS[i]
        top = oy == 0
        left = i % 2 == 0
        x0, x1 = px(ox) - 24, px(ox + 9) + 24
        s = cut(p["strip"])
        if top:
            place(canvas, s, x0, py(oy + 0.5) - 23, w=x1 - x0, anchor="bl")
        else:
            place(canvas, s, x0, barY(oy) + T + 6, w=x1 - x0)
        sd = cut(p["side"])
        sx = 104 if left else W - 104 - round(sd.width * K)
        sy = py(oy + 3.5) + 30 if top else py(oy + 3.5) - 30 - round(sd.height * K)
        place(canvas, sd, sx, sy)
        if "inner" in p:
            inn = cut(p["inner"])
            if top:
                ix = px(ox + 9) + 12 if left else px(ox) - 12 - round(inn.width * K)
                place(canvas, inn, ix, py(oy + 4.2))
            else:
                place(canvas, inn, px(ox) + 50, py(oy + 0.5) - 23, anchor="bl")
    canvas.save(os.path.join(HERE, "gpt4p.webp"), lossless=True)
    # the castle: its own sprite (hit flash, damage tint), bottom-center under the castle tile, the road at its gate side
    c = cut((118, 442, 412, 608), "birefnet")
    c = c.resize((round(c.width * K), round(c.height * K)), Image.LANCZOS)
    a = np.asarray(c)
    ys, xs = np.where(a[..., 3] > 0)
    c = c.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    cx, cb = px(7.5), py(10.5) + 42
    box = {"x": int(cx - c.width // 2), "y": int(cb - c.height), "w": c.width, "h": c.height}
    c.save(os.path.join(HERE, "gpt4p_castle.webp"), lossless=True)
    json.dump(box, open(os.path.join(HERE, "gpt4p_castle.json"), "w"))
    print("castle", box)
    # debug: the layout over it
    d = canvas.copy()
    d.paste(c, (box["x"], box["y"]), c)
    dr = ImageDraw.Draw(d)
    for ox, oy in ZONES:
        dr.rectangle([px(ox + 0.5), py(oy + 0.5), px(ox + 8.5), py(oy + 6.5)], outline=(255, 0, 0), width=2)
        dr.rectangle([px(ox), barY(oy), px(ox + 9), barY(oy) + T], outline=(255, 220, 0), width=2)
    dr.rectangle([px(12.5), py(8.5), px(16.5), py(12.5)], outline=(255, 0, 0), width=2)
    dr.line([px(14.5), py(3.5), px(14.5), py(8.5)], fill=(255, 0, 0), width=2)
    dr.line([px(14.5), py(12.5), px(14.5), py(17.5)], fill=(255, 0, 0), width=2)
    for oy in (0, 14):
        dr.line([px(10.5), py(oy + 3.5), px(18.5), py(oy + 3.5)], fill=(255, 0, 0), width=2)
        dr.line([0, py(oy + 3.5), px(2.5), py(oy + 3.5)], fill=(255, 0, 0), width=2)
        dr.line([px(26.5), py(oy + 3.5), W, py(oy + 3.5)], fill=(255, 0, 0), width=2)
    dr.line([px(12.5), py(10.5), px(7.5), py(10.5)], fill=(255, 0, 0), width=2)
    d.save(os.path.join(HERE, "_gpt4p_debug.png"))


if __name__ == "__main__":
    main()
