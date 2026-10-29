"""The 2인 경쟁 map background, composed in code on the game layout (src/sim/map.ts buildMapVs: the 2-player boards,
barracks rows and canvas; two separate halves, each player's road down to their own castle) from pieces of the user's
GPT images (both made by the user, OK to use; the same sources as build_gpt4p.py):
  art/ref/gpt-map/map4p_v3_props.png  forest, rocks, river, each camp's props (top-left red, top-right blue)
  art/map/gpt2p.webp                   plaza stone with its drawn 48 px cells, the wooden barracks bars
  art/map/gpt4p_castle.webp            the castle (already cut out by build_gpt4p.py)
The game draws on top (src/game/mapartvs.ts): the roads (src/game/roadpaint.ts), the two castle sprites and their HP
bars.
    python build_gptvs.py
Writes art/map/gptvs.webp (1200 x 720 = the 2-player canvas), gptvs_castle.{webp,json}, _gptvs_debug.png
"""
import json, os, random
import numpy as np
from PIL import Image, ImageDraw
import build_gpt4p as g4

HERE = os.path.dirname(os.path.abspath(__file__))
T, M = 48, 96
W, H = 1200, 720
px = lambda t: round(M + t * T)
py = lambda t: round(M + t * T)
ZONES = [0, 12]  # ring left tiles (map.ts: ringW 9, gap 3)
BAR_Y = M + 7 * T + 14
TEAM = [(184, 50, 42), (61, 111, 184)]  # 홍 청
CASTLE_K = 0.62  # the 4-player castle sprite at this scale (about 190 px wide)
random.seed(11)


def river(canvas):
    """The art's river band (rows without its bridge) down the middle gap between the halves."""
    band = g4.V3.crop((0, 0, 150, g4.V3.height))
    top, bot = band.crop((0, 0, 150, 520)), band.crop((0, 600, 150, g4.V3.height))
    col = Image.new("RGB", (150, top.height + bot.height))
    col.paste(top, (0, 0))
    col.paste(bot, (0, top.height))
    col = col.resize((round(150 * 1.0), round(col.height * 1.0)), Image.LANCZOS).crop((0, 0, 150, H))
    fade = np.full((H, 150), 255, np.float32)
    fade[:, :26] = np.linspace(0, 255, 26)[None, :]  # soft into the forest on both sides
    fade[:, -26:] = np.linspace(255, 0, 26)[None, :]
    cx = px(10.5)
    canvas.paste(col, (cx - 75, 0), Image.fromarray(fade.astype(np.uint8)))


def main():
    g4.W, g4.H = W, H  # the forest background at this size
    canvas = g4.background()
    river(canvas)
    plaza = g4.P2.crop((px(1), py(1), px(8), py(6)))
    bar = g4.P2.crop((px(0), BAR_Y, px(9), BAR_Y + T))
    for i, ox in enumerate(ZONES):
        canvas.paste(g4.tint(plaza, TEAM[i], 0.2), (px(ox + 1), py(1)))
        canvas.paste(g4.tint(bar, TEAM[i], 0.15), (px(ox), BAR_Y))
    # each camp's banner strip over its loop (the art's own red / blue camps)
    strips = [(140, 100, 600, 216), (760, 100, 1232, 216)]
    for i, ox in enumerate(ZONES):
        x0, x1 = px(ox) - 24, px(ox + 9) + 24
        g4.place(canvas, g4.cut(strips[i]), x0, py(0.5) - 23, w=x1 - x0, anchor="bl")
    canvas.save(os.path.join(HERE, "gptvs.webp"), lossless=True)
    # the castles: the 4-player castle sprite, smaller; the left one as it is, the right one mirrored (the game flips it)
    c = Image.open(os.path.join(HERE, "gpt4p_castle.webp")).convert("RGBA")
    c = c.resize((round(c.width * CASTLE_K), round(c.height * CASTLE_K)), Image.LANCZOS)
    c.save(os.path.join(HERE, "gptvs_castle.webp"), lossless=True)
    # left castle: its gate at the end of the left road (map.ts: x 1.5, y 10), bottom a bit below
    cb = py(10) + 46
    boxes = [
        {"x": px(2.0) - c.width // 2, "y": cb - c.height, "w": c.width, "h": c.height, "flip": False},
        {"x": px(19.0) - c.width // 2, "y": cb - c.height, "w": c.width, "h": c.height, "flip": True},
    ]
    json.dump(boxes, open(os.path.join(HERE, "gptvs_castle.json"), "w"))
    print("castles", boxes)
    # debug: the layout over it
    d = canvas.copy()
    for b in boxes:
        cc = c.transpose(Image.FLIP_LEFT_RIGHT) if b["flip"] else c
        d.paste(cc, (b["x"], b["y"]), cc)
    dr = ImageDraw.Draw(d)
    for ox in ZONES:
        dr.rectangle([px(ox + 0.5), py(0.5), px(ox + 8.5), py(6.5)], outline=(255, 0, 0), width=2)
        dr.rectangle([px(ox), BAR_Y, px(ox + 9), BAR_Y + T], outline=(255, 220, 0), width=2)
    for a, b in [((-1.5, 3.5), (0.5, 3.5)), ((-0.5, 6.5), (-0.5, 10)), ((-0.5, 10), (1.5, 10)),
                 ((22.5, 3.5), (20.5, 3.5)), ((21.5, 6.5), (21.5, 10)), ((21.5, 10), (19.5, 10))]:
        dr.line([px(a[0]), py(a[1]), px(b[0]), py(b[1])], fill=(255, 0, 0), width=2)
    d.save(os.path.join(HERE, "_gptvs_debug.png"))


if __name__ == "__main__":
    main()
