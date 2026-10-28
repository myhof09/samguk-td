"""Event card art (ink-wash) on the shared ComfyUI, e.g. 악래와 호치.

Run with ComfyUI's embedded python (PIL is there):
    python art/tools/genevent.py draft guard            # FLUX schnell, 4 steps, 2 seeds x batch 4 -> art/raw/events/
    python art/tools/genevent.py final guard N [N ...]  # FLUX dev img2img (0.55, 14 steps, EasyCache) of draft N
    python art/tools/genevent.py riders five            # one horseman per general (FLUX schnell, batch 4 each)
    python art/tools/genevent.py compose five N N N N N OUT
                                                        # the picked horsemen (draft index 1-4, in RIDERS order) side
                                                        # by side on one paper (ink multiplies: white stays paper)
    python art/tools/genevent.py seal guard FILE OUT [x0,y0,x1,y1 ...]
                                                        # 575x421 card + the red seal stamp (text drawn here, not by
                                                        # the model) -> OUT; extra boxes (fractions) painted back to
                                                        # paper first (the model's own script / seals)
Original art from words only (no reference image).
"""
import glob, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import ROOT, run_all, upload, workflow  # noqa: E402

RAW = os.path.join(ROOT, "raw", "events")
W, H = 1088, 800  # the 도원결의 card's shape (575x421); an event may set its own "gen" / "card" sizes
CARD = (575, 421)
FONT = glob.glob(os.path.join(ROOT, "fonts", "src", "KCCAhnjunggeun*.ttf"))[0]
HANJA_FONT = os.path.join(ROOT, "fonts", "src", "yujiboku_YujiBoku-Regular.ttf")  # (KCC안중근체 has no hanja)

INK = ("xieyi freehand splashed-ink painting, wild loose brushwork, a few bold wet strokes, ink splatter and ink bleeding "
       "into white rice paper, grey washes fading out, dry-brush streaks, figures half dissolved into mist, large blank "
       "paper all around, the paper is completely clean and empty except the figures, black ink only")
EVENTS = {
    "guard": {
        "seal": "악래호치",
        "clean": [(0.0, 0.0, 0.08, 0.18)],  # the model's script / seal in the top-left of the picked draft (s22 #7)
        "order": "rows",  # Korean: read row by row (악래 / 호치)
        "prompt": ("a warlord of ancient China in the center, tall, long dark robe swept by wind, high official's hat, "
                   "stern cold face, standing still; to his left a fierce bearded bodyguard in a wide battle stance, "
                   "two short halberds, one gripped in each fist, raised like wings; to his right a giant bare-chested "
                   "warrior with a huge belly and thick arms, a massive broad-bladed sword resting over his shoulder; "
                   "the two guards stand slightly in front of the warlord, shielding him on both sides, seen from a "
                   "little below, heroic"),
    },
    "five": {
        "seal": "五虎大將",
        "font": HANJA_FONT,
        "order": "cols",  # 五虎 | 大將
        "gen": (1216, 704),  # wide: five riders side by side
        "card": (672, 344),  # art/tools/five_card.py (840x430) scaled
        "seal_at": "tr",  # the riders fill the bottom: the seal in the empty top right
        "corner": False,  # composed from cleaned riders: no lower-right clean-up (it would paint over 마초)
        "prompt": ("exactly five horsemen, five horses and no more, every horse carries a rider, no riderless horses; "
                   "five legendary generals of ancient China charging side by side on galloping war horses toward the "
                   "viewer in a tight group, manes and cloaks flying, dust and ink splashes under the hooves, mostly "
                   "black ink with only faint pale color washes; "
                   "from left to right: an old white-bearded archer drawing a big bow; a general in shining white armor "
                   "with a long spear on a white horse; in the middle a tall general with a very long black beard and "
                   "a green robe holding a long crescent-bladed glaive on a red horse; a fierce black-bearded general "
                   "with a wavy serpent-shaped spear on a black horse; a young general in a lion-head helmet with a "
                   "spear; heroic, dynamic, low viewpoint"),
    },
    "tiger": {
        "seal": "江東之虎",
        "font": HANJA_FONT,
        "order": "cols",  # hanja: the seal's own order, right column first (江東 | 之虎)
        "prompt": ("a fierce brave tiger leaping forward through the air with its mouth wide open in a roar, claws out, "
                   "powerful twisting body, tail whipping behind, fur rendered in a few wild dark brush strokes with "
                   "dry-brush stripes, eyes burning, a burst of ink spray where it pushed off the ground, the tiger "
                   "fills the middle of the paper, the rest left empty"),
    },
}


# 오호대장군: FLUX cannot count five riders (extra riderless horses), so each general is drawn alone and the five are
# composed side by side. Left to right as on the card: 황충, 조운, 관우 (middle, larger), 장비, 마초.
RIDER = ("a single horseman galloping toward the viewer, slightly turned, the whole horse and rider, one horse only, "
         "on plain empty white paper, nothing else")
RIDERS = {
    # looks / clothes / weapons as the user described them (2026-10-28; words only, no reference image is used)
    "huangzhong": ("an old general with a long white beard and bushy white eyebrows, fierce eyes, a green and gold helmet "
                   "with a red plume, green and yellow robes over silver scale armor, a quiver of arrows on his back, "
                   "drawing a huge green war bow at full stretch, riding a pale grey horse"),
    "zhaoyun": ("a young handsome calm general, silver helmet with a white plume, a thick white fur collar over silver "
                "scale armor with pale violet trim, white ribbons flying, holding a long slender spear with a small "
                "white tassel below its narrow leaf-shaped point, riding a white horse"),
    "guanyu": ("a tall stern general with a very long flowing black beard and narrow red-brown face, a green cloth "
               "headscarf, a green robe over ornate silver armor, holding the green dragon crescent blade: a long red "
               "pole topped by a huge broad curved crescent blade with a dragon engraved on it, riding a big red horse"),
    "zhangfei": ("a fierce wide-eyed general with a thick bristling black beard and a green headscarf, dark robe over "
                 "scale armor, a red sash, gripping the zhangba snake spear: an extremely long dark pole ending in a very "
                 "long, wide, flat steel blade shaped like a slithering snake, the broad blade bending left and right in "
                 "many sharp zigzag waves like a kris dagger but much bigger, as long as a man's arm, a bronze beast-head "
                 "guard and a red horsehair tassel where the blade meets the pole; the wide wavy blade large and clearly "
                 "visible against the empty paper, riding a black horse"),
    "machao": ("a young general in an ornate silver helmet with a tall red plume and long red ribbons, a lion-head mask "
               "on the shoulder of his silver scale armor, a red cloak and red war skirt, holding a long slender spear "
               "with a red horsehair tassel below the sharp point, riding a dark horse"),
}


def riders(eid, only=(), seed=101):
    """FLUX dev (14 steps, EasyCache): schnell could not draw 장비's snake blade or the crescent glaive."""
    jobs = [(f"{eid}_{rid}", workflow(f"{INK}, {RIDER}, {text}", seed, f"samguk-td/event_{eid}_dev_{rid}", unet="flux1-dev-Q4_K_S.gguf",
                                      steps=14, cache=True, batch=4, width=640, height=832))
            for rid, text in RIDERS.items() if not only or rid in only]
    run_all(jobs, RAW)


def compose(eid, picks, out):
    """The five horsemen on one wide paper: ink multiplies (white stays paper), 관우 in the middle and in front."""
    from PIL import Image, ImageChops, ImageOps
    w, h = EVENTS[eid]["gen"]
    paper = Image.new("RGB", (w, h), (246, 241, 230))
    order = list(RIDERS)
    # (x center as a share of the width, height as a share of the canvas): the outer two a bit smaller and higher
    place = {"huangzhong": (0.14, 0.8), "zhaoyun": (0.32, 0.9), "guanyu": (0.5, 1.0), "zhangfei": (0.68, 0.9), "machao": (0.86, 0.8)}
    for rid in sorted(order, key=lambda r: place[r][1]):  # the larger (nearer) ones last
        pick = picks[order.index(rid)]  # "3", or "3f" = mirrored (the outer riders face inward)
        src = sorted(glob.glob(os.path.join(RAW, f"event_{eid}_dev_{rid}_*.png")))[int(pick.rstrip("f")) - 1]
        im = Image.open(src).convert("RGB")
        # the paper's own tint -> pure white (so overlaps multiply to nothing), the side margins (the model's script and
        # seals) blanked, then crop to the ink (the horseman) and scale to the slot height
        tint = im.crop((0, 0, im.width, int(im.height * 0.05))).resize((1, 1), Image.BOX).getpixel((0, 0))
        im = Image.merge("RGB", [ch.point(lambda v, t=t: min(255, int(v * 255 / max(1, t)))) for ch, t in zip(im.split(), tint)])
        m = int(im.width * 0.1)
        im.paste((255, 255, 255), (0, 0, m, im.height))
        im.paste((255, 255, 255), (im.width - m, 0, im.width, im.height))
        if pick.endswith("f"):
            im = ImageOps.mirror(im)
        ink = ImageOps.invert(ImageOps.grayscale(im)).point(lambda v: 255 if v > 28 else 0)
        box = ink.getbbox() or (0, 0, im.width, im.height)
        im = im.crop(box)
        th = int(h * place[rid][1] * 0.92)
        im = im.resize((max(1, int(im.width * th / im.height)), th), Image.LANCZOS)
        x = int(w * place[rid][0] - im.width / 2)
        y = h - th - int(h * 0.04)
        region = paper.crop((x, y, x + im.width, y + im.height))
        paper.paste(ImageChops.multiply(region, im), (x, y))
    os.makedirs(os.path.dirname(out), exist_ok=True)
    paper.save(out)
    print("composed", out)


def prompt(eid):
    return f"{INK}, {EVENTS[eid]['prompt']}"


def draft(eid, seeds=(11, 22)):
    w, h = EVENTS[eid].get("gen", (W, H))
    jobs = [(f"{eid}_s{seed}", workflow(prompt(eid), seed, f"samguk-td/event_{eid}_s{seed}", batch=4, width=w, height=h))
            for seed in seeds]
    run_all(jobs, RAW)


def final(eid, picks):
    drafts = sorted(glob.glob(os.path.join(RAW, f"event_{eid}_s*_*.png")))
    jobs = []
    for n in picks:
        src = drafts[int(n) - 1]
        jobs.append((f"{eid}_final{n}", workflow(prompt(eid), 7, f"samguk-td/event_{eid}_final{n}", unet="flux1-dev-Q4_K_S.gguf",
                                                 steps=14, cache=True, init_image=upload(src), denoise=0.55, width=EVENTS[eid].get("gen", (W, H))[0], height=EVENTS[eid].get("gen", (W, H))[1])))
    run_all(jobs, RAW)


def seal(eid, src, out, extra=()):
    """The card (575x421 unless the event sets "card"); a carved red seal (white characters in a red square, 2x2) at the lower right, slightly worn."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    import random
    CW, CH = EVENTS[eid].get("card", CARD)
    im = Image.open(src).convert("RGB").resize((CW, CH), Image.LANCZOS)
    # the model sometimes adds its own seals / script in the lower right: paint that corner back to plain paper
    # (the paper color of a clean patch above it), feathered, before our seal goes on
    corner = [(0.86, 0.74, 1, 1)] if EVENTS[eid].get("corner", True) else []
    for x0, y0, x1, y1 in [*corner, *EVENTS[eid].get("clean", []), *extra]:
        box = (int(CW * x0), int(CH * y0), int(CW * x1), int(CH * y1))
        # the paper right beside the box, so the patch matches its tone there: the brightest strip around it (above,
        # below, left, right) is plain paper, not ink
        strips = [(box[0], box[1] - 20, box[2], box[1]), (box[0], box[3], box[2], box[3] + 20),
                  (box[0] - 20, box[1], box[0], box[3]), (box[2], box[1], box[2] + 20, box[3])]
        strips = [t for t in strips if t[0] >= 0 and t[1] >= 0 and t[2] <= CW and t[3] <= CH and t[2] > t[0] and t[3] > t[1]]
        patch = max((im.crop(t).resize((1, 1), Image.BOX).getpixel((0, 0)) for t in strips), key=sum)
        mask = Image.new("L", im.size, 0)
        ImageDraw.Draw(mask).rectangle(box, fill=255)
        im = Image.composite(Image.new("RGB", im.size, patch), im, mask.filter(ImageFilter.GaussianBlur(6)))
    text = EVENTS[eid]["seal"]
    S = 54  # seal size
    stamp = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(stamp)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=4, fill=(176, 34, 26, 235))
    f = ImageFont.truetype(EVENTS[eid].get("font", FONT), 22)
    if EVENTS[eid].get("order") == "cols":  # right column top to bottom, then the left one
        cells = {(1, 0): text[0], (1, 1): text[1], (0, 0): text[2], (0, 1): text[3]}
    else:  # row by row
        cells = {(0, 0): text[0], (1, 0): text[1], (0, 1): text[2], (1, 1): text[3]}
    for (cx, cy), ch in cells.items():
        x = 3 + cx * 24 + 12
        y = 3 + cy * 24 + 12
        bb = d.textbbox((0, 0), ch, font=f)  # center by the glyph's own ink (the brush font's baselines wander)
        d.text((x - (bb[0] + bb[2]) / 2, y - (bb[1] + bb[3]) / 2), ch, font=f, fill=(250, 238, 222, 255))
    rnd = random.Random(eid)
    px = stamp.load()
    for _ in range(190):  # worn ink: a few paper specks
        x, y = rnd.randrange(S), rnd.randrange(S)
        r, g, b, a = px[x, y]
        px[x, y] = (r, g, b, int(a * 0.35))
    stamp = stamp.filter(ImageFilter.GaussianBlur(0.35)).rotate(-3, resample=Image.BICUBIC, expand=True)
    top = EVENTS[eid].get("seal_at") == "tr"
    im.paste(stamp, (CW - stamp.width - 14, 14 if top else CH - stamp.height - 14), stamp)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, optimize=True)
    print("saved", out, os.path.getsize(out), "bytes")


if __name__ == "__main__":
    cmd, eid, *rest = sys.argv[1:]
    if cmd == "draft":
        draft(eid, *([tuple(map(int, rest))] if rest else []))
    elif cmd == "final":
        final(eid, rest)
    elif cmd == "riders":  # riders five [id ... [seed]]: redraw only some
        seed = int(rest[-1]) if rest and rest[-1].isdigit() else 101
        riders(eid, [r for r in rest if not r.isdigit()], seed)
    elif cmd == "compose":
        compose(eid, rest[:5], rest[5])
    elif cmd == "seal":
        seal(eid, rest[0], rest[1], [tuple(map(float, b.split(","))) for b in rest[2:]])
