"""Combination-event illustrations (오자양장 ... 조씨·하후씨 종친) on the shared ComfyUI: original ink-wash pictures from
words only (no reference image), NO people - objects, landscapes, animals - with a red seal of the event's hanja (drawn
here, not by the model).

Run with ComfyUI's embedded python (PIL is there):
    python art/tools/gencombo.py draft [id ...]   # FLUX dev, 2 candidates each -> art/raw/combos/
    python art/tools/gencombo.py sheet            # every candidate with the seal on one contact sheet
    python art/tools/gencombo.py card id N        # the picked candidate N (1/2) -> art/events/combo_<id>.png
    python art/tools/gencombo.py gpt [id ...]     # the GPT paintings (art/ref/gpt-events/combo_<id>.png, prompts in
                                                  # D:/ai-game/_art_tests/lc-madlife/samguk-events/) -> art/events/
The FLUX dev cards are not for release (FLUX.1 [dev] is non-commercial): the GPT paintings replace them.
"""
import glob, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import ROOT, run_all, workflow  # noqa: E402

RAW = os.path.join(ROOT, "raw", "combos")
OUT = os.path.join(ROOT, "events")
W, H = 1088, 800
CARD = (575, 421)  # the 도원결의 card's shape
SEAL_FONTS = [os.path.join(ROOT, "fonts", "src", "yujiboku_YujiBoku-Regular.ttf"), os.path.join(ROOT, "fonts", "src", "_NotoSansKR-Black.ttf")]

INK = ("original ink-wash painting on white rice paper, sumi-e, ink bleeding softly into the paper, wet grey washes, a "
       "few bold black brush strokes, dry-brush texture, generous empty white space around the subject, monochrome "
       "black ink with at most one faint muted color wash, no people, no human figures, no faces, no hands, no text, "
       "no letters, no signature, no seal")
COMBOS = {
    "wuzi": ("오자양장", "五子良將", "a still life with nobody in it: five spears with golden spearheads planted upright in a row on an empty hill, "
             "their gilded blades catching light, a long war banner with the single character 魏 hanging from a pole beside them, "
             "mist below, deserted"),
    "weimou": ("위의 모사", "魏之謀士", "a go board seen from slightly above with black and white stones in the middle of a game, a single candle burning "
               "beside it, an open bamboo strategy book and a writing brush resting on an inkstone, night, soft candlelight"),
    "zhinang": ("촉한의 지낭", "蜀漢智囊", "the eight-trigrams stone maze seen from high above, concentric stone walls and paths in a great octagon on a "
                "riverbank, a white feather fan lying on a rock in the foreground"),
    "beifa": ("북벌의 선봉", "北伐先鋒", "a mountain landscape: steep jagged peaks in mist, a volley of crossbow bolts flying in a straight line across "
              "the sky above them, in the foreground a large torn war banner with the single character 蜀 stuck between two rocks, "
              "seen close up, no figures at all"),
    "zhongchen": ("강동의 충신", "江東忠臣", "a round wooden war shield bristling with many arrows stuck in it, leaning against a rock on a riverbank, a "
                  "war banner with the single character 吳 on a pole beside it, reeds and calm water"),
    "haojie": ("강동의 호걸", "江東豪傑", "a night river under a dark sky, a hundred white feathers drifting in the air over the water, small glowing "
               "paper lanterns floating on the dark water, along the far shore a herd of wild horses with no saddles galloping "
               "free, bareback, only their dark shadows and reflections on the water, an untouched wilderness, no humans"),
    "xiapi": ("하비성의 맹세", "下邳之盟", "a still life with nobody in it: a long halberd with a crescent blade (fangtian huaji) stuck upright in the "
              "ground before a tall city wall with a gate tower, beside it a riderless red war horse with an empty saddle standing "
              "alone, head lowered, dusk, deserted"),
    "hebei": ("하북 제패", "河北制霸", "a herd of white horses galloping across a snowy plain, snow kicked up under the hooves, bare trees, wide "
              "empty white sky"),
    "xiliang": ("서량의 바람", "西涼之風", "an empty desert with nobody in it: a sandstorm, swirling sand over dunes, a single spear stuck upright in "
                "the sand on its own, a torn tattered banner tied to it whipping in the wind, deserted"),
    "dudu": ("동오 4대 도독", "東吳都督", "a fleet of wooden warships burning on a wide river at night, flames and smoke rising, reflections of the "
             "fire on the dark water, the far shore in mist"),
    "zongqin": ("조씨·하후씨 종친", "曹夏宗親", "lightning striking from dark storm clouds over a lone wooden watchtower on a hill, a war banner with the single "
                "character 魏 on a pole beside the tower, rain"),
}


def draft(ids=(), seed=2600):
    jobs = []
    for cid in ids or COMBOS:
        _, _, text = COMBOS[cid]
        jobs.append((cid, workflow(f"{INK}, {text}", seed, f"samguk-td/combo_{cid}", unet="flux1-dev-Q4_K_S.gguf", steps=16,
                                   cache=True, batch=2, width=W, height=H)))
    run_all(jobs, RAW)


# the two candidates per event (the newest two unless listed): drafts with people in them were left out
CANDIDATES = {"beifa": ["00002", "00006"], "haojie": ["00006", "00007"]}


def candidates(cid):
    if cid in CANDIDATES:
        return [os.path.join(RAW, f"combo_{cid}_{n}_.png") for n in CANDIDATES[cid]]
    return sorted(glob.glob(os.path.join(RAW, f"combo_{cid}_*.png")))[-2:]


def font_for(text, size):
    from PIL import ImageFont
    from fontTools.ttLib import TTFont
    for f in SEAL_FONTS:
        if os.path.exists(f) and all(ord(c) in TTFont(f).getBestCmap() for c in text):
            return ImageFont.truetype(f, size)
    raise SystemExit(f"no seal font has every character of {text}")


def card(cid, src, clean=True):
    """The card (575x421) with a carved red seal (white characters in a red square, 2x2: right column first) at the lower right."""
    from PIL import Image, ImageDraw, ImageFilter
    import random
    im = Image.open(src).convert("RGB")
    # the card's shape from the middle (a 3:2 painting loses a little at the sides)
    k = min(im.width / CARD[0], im.height / CARD[1])
    w, h = round(CARD[0] * k), round(CARD[1] * k)
    im = im.crop(((im.width - w) // 2, (im.height - h) // 2, (im.width - w) // 2 + w, (im.height - h) // 2 + h)).resize(CARD, Image.LANCZOS)
    # the model sometimes stamps its own tiny red seal in a bottom corner: only those red marks are painted over with
    # the tone around them (the rest of the corner - ground, mist - stays as it is). Not for the GPT paintings (red capes).
    px = im.load()
    for x0, y0, x1, y1 in [(0, 0.80, 0.10, 1), (0.84, 0.78, 1, 1)] if clean else []:
        box = (int(CARD[0] * x0), int(CARD[1] * y0), int(CARD[0] * x1), int(CARD[1] * y1))
        red = [(x, y) for x in range(box[0], box[2]) for y in range(box[1], box[3]) if (lambda c: c[0] > 120 and c[0] > c[1] + 45 and c[0] > c[2] + 45)(px[x, y])]
        if len(red) < 12:
            continue
        xs = [x for x, _ in red]
        ys = [y for _, y in red]
        hole = (max(0, min(xs) - 4), max(0, min(ys) - 4), min(CARD[0], max(xs) + 5), min(CARD[1], max(ys) + 5))
        ring = [px[x, y] for x in range(max(0, hole[0] - 6), min(CARD[0], hole[2] + 6)) for y in range(max(0, hole[1] - 6), min(CARD[1], hole[3] + 6))
                if not (hole[0] <= x < hole[2] and hole[1] <= y < hole[3])]
        tone = tuple(sorted(c[k] for c in ring)[len(ring) // 2] for k in range(3))  # the median around it
        mask = Image.new("L", im.size, 0)
        ImageDraw.Draw(mask).rectangle(hole, fill=255)
        im = Image.composite(Image.new("RGB", im.size, tone), im, mask.filter(ImageFilter.GaussianBlur(2)))
        px = im.load()
    text = COMBOS[cid][1]
    S = 56
    stamp = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(stamp)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=4, fill=(176, 34, 26, 235))
    f = font_for(text, 22)
    cells = {(1, 0): text[0], (1, 1): text[1], (0, 0): text[2], (0, 1): text[3]}  # read in columns, right to left
    for (cx, cy), ch in cells.items():
        x, y = 3 + cx * 25 + 12, 3 + cy * 25 + 12
        bb = d.textbbox((0, 0), ch, font=f)
        d.text((x - (bb[0] + bb[2]) / 2, y - (bb[1] + bb[3]) / 2), ch, font=f, fill=(250, 238, 222, 255))
    rnd = random.Random(cid)
    px = stamp.load()
    for _ in range(190):
        x, y = rnd.randrange(S), rnd.randrange(S)
        r, g, b, a = px[x, y]
        px[x, y] = (r, g, b, int(a * 0.35))
    stamp = stamp.filter(ImageFilter.GaussianBlur(0.35)).rotate(-3, resample=Image.BICUBIC, expand=True)
    im.paste(stamp, (CARD[0] - stamp.width - 14, CARD[1] - stamp.height - 14), stamp)
    return im


# The GPT paintings that came as sheets (the user's, 2026-10-31): each card's cell, cut out once into
# art/ref/gpt-events/combo_<id>.png (a file there already wins). sheet-9.png = prompts/03-nine-cards.md in its table
# order (3x3, white 1-2 px gutters); e8b41730-....png = an earlier 10-cell sheet of which only two cells fit (the user
# approved this pairing): a throne hall under lightning with blue (魏) banners, and warships burning on a river.
_COLS3, _ROWS3 = [(0, 510), (513, 1022), (1026, 1536)], [(0, 340), (343, 681), (684, 1024)]
CELLS = {cid: ("sheet-9.png", (_COLS3[i % 3][0], _ROWS3[i // 3][0], _COLS3[i % 3][1], _ROWS3[i // 3][1]))
         for i, cid in enumerate(["wuzi", "weimou", "zhinang", "beifa", "zhongchen", "haojie", "xiapi", "hebei", "xiliang"])}
CELLS["zongqin"] = (os.path.join("..", "e8b41730-8795-48b9-bd0e-80b0d24cb8e8.png"), (0, 752, 625, 998))
CELLS["dudu"] = (os.path.join("..", "e8b41730-8795-48b9-bd0e-80b0d24cb8e8.png"), (0, 1001, 625, 1254))


def cut_cells(src_dir):
    from PIL import Image
    for cid, (sheet_file, box) in CELLS.items():
        dst = os.path.join(src_dir, f"combo_{cid}.png")
        src = os.path.join(src_dir, sheet_file)
        if os.path.exists(dst) or not os.path.exists(src):
            continue
        Image.open(src).convert("RGB").crop(box).save(dst)
        print("cut", os.path.basename(dst), "from", os.path.basename(src), box)


def sheet():
    from PIL import Image, ImageDraw, ImageFont
    cw, ch = 400, 293
    label = ImageFont.truetype(os.path.join("C:/Windows/Fonts", "malgunbd.ttf"), 20)
    ids = [c for c in COMBOS if len(candidates(c)) == 2]
    cols = 2
    rows = (len(ids) + 1) // 2
    pad = 12
    tile_w = cw * 2 + pad * 3
    sheet = Image.new("RGB", (cols * tile_w, rows * (ch + 40 + pad) + pad), (236, 228, 210))
    d = ImageDraw.Draw(sheet)
    for i, cid in enumerate(ids):
        ox = (i % cols) * tile_w
        oy = pad + (i // cols) * (ch + 40 + pad)
        d.text((ox + pad, oy), f"{COMBOS[cid][0]} ({cid})", font=label, fill=(60, 40, 20))
        for k, src in enumerate(candidates(cid)):
            im = card(cid, src).resize((cw, ch), Image.LANCZOS)
            x = ox + pad + k * (cw + pad)
            sheet.paste(im, (x, oy + 30))
            d.rectangle([x + 4, oy + 34, x + 30, oy + 60], fill=(40, 30, 20))
            d.text((x + 10, oy + 34), str(k + 1), font=label, fill=(255, 240, 210))
    out = os.path.join(RAW, "contact_sheet.jpg")
    sheet.save(out, quality=88)
    print("sheet", out, sheet.size)


if __name__ == "__main__":
    cmd, *rest = sys.argv[1:]
    if cmd == "draft":  # draft [id ...] [seed]
        seed = int(rest[-1]) if rest and rest[-1].isdigit() else 2600
        draft([r for r in rest if not r.isdigit()], seed)
    elif cmd == "sheet":
        sheet()
    elif cmd == "card":
        cid, n = rest
        os.makedirs(OUT, exist_ok=True)
        out = os.path.join(OUT, f"combo_{cid}.png")
        card(cid, candidates(cid)[int(n) - 1]).save(out, optimize=True)
        print("saved", out)
    elif cmd == "gpt":
        src_dir = os.path.join(ROOT, "ref", "gpt-events")
        cut_cells(src_dir)
        for cid in rest or list(COMBOS):
            src = os.path.join(src_dir, f"combo_{cid}.png")
            if not os.path.exists(src):
                print("missing", src)
                continue
            out = os.path.join(OUT, f"combo_{cid}.png")
            card(cid, src, clean=False).save(out, optimize=True)
            print("saved", out)
