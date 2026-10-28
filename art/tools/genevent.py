"""Event card art (ink-wash) on the shared ComfyUI, e.g. 악래와 호치.

Run with ComfyUI's embedded python (PIL is there):
    python art/tools/genevent.py draft guard            # FLUX schnell, 4 steps, 2 seeds x batch 4 -> art/raw/events/
    python art/tools/genevent.py final guard N [N ...]  # FLUX dev img2img (0.55, 14 steps, EasyCache) of draft N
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
W, H = 1088, 800  # the 도원결의 card's shape (575x421)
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


def prompt(eid):
    return f"{INK}, {EVENTS[eid]['prompt']}"


def draft(eid):
    jobs = [(f"{eid}_s{seed}", workflow(prompt(eid), seed, f"samguk-td/event_{eid}_s{seed}", batch=4, width=W, height=H))
            for seed in (11, 22)]
    run_all(jobs, RAW)


def final(eid, picks):
    drafts = sorted(glob.glob(os.path.join(RAW, f"event_{eid}_s*_*.png")))
    jobs = []
    for n in picks:
        src = drafts[int(n) - 1]
        jobs.append((f"{eid}_final{n}", workflow(prompt(eid), 7, f"samguk-td/event_{eid}_final{n}", unet="flux1-dev-Q4_K_S.gguf",
                                                 steps=14, cache=True, init_image=upload(src), denoise=0.55, width=W, height=H)))
    run_all(jobs, RAW)


def seal(eid, src, out, extra=()):
    """575x421 card; a carved red seal (white characters in a red square, 2x2) at the lower right, slightly worn."""
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    import random
    im = Image.open(src).convert("RGB").resize((575, 421), Image.LANCZOS)
    # the model sometimes adds its own seals / script in the lower right: paint that corner back to plain paper
    # (the paper color of a clean patch above it), feathered, before our seal goes on
    for x0, y0, x1, y1 in [(0.86, 0.74, 1, 1), *EVENTS[eid].get("clean", []), *extra]:
        box = (int(575 * x0), int(421 * y0), int(575 * x1), int(421 * y1))
        # the paper right beside the box, so the patch matches its tone there: the brightest strip around it (above,
        # below, left, right) is plain paper, not ink
        strips = [(box[0], box[1] - 20, box[2], box[1]), (box[0], box[3], box[2], box[3] + 20),
                  (box[0] - 20, box[1], box[0], box[3]), (box[2], box[1], box[2] + 20, box[3])]
        strips = [t for t in strips if t[0] >= 0 and t[1] >= 0 and t[2] <= 575 and t[3] <= 421 and t[2] > t[0] and t[3] > t[1]]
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
    im.paste(stamp, (575 - stamp.width - 14, 421 - stamp.height - 14), stamp)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, optimize=True)
    print("saved", out, os.path.getsize(out), "bytes")


if __name__ == "__main__":
    cmd, eid, *rest = sys.argv[1:]
    if cmd == "draft":
        draft(eid)
    elif cmd == "final":
        final(eid, rest)
    elif cmd == "seal":
        seal(eid, rest[0], rest[1], [tuple(map(float, b.split(","))) for b in rest[2:]])
