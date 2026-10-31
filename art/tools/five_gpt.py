"""오호대장군 card from the user's GPT painting (art/ref/gpt-events/five_gpt.png, made by the user with GPT, 2026-10-31).
The five name banners (張飛 趙雲 關羽 馬超 黃忠) are correct and stay; the small red stamp under each name holds
garbled pseudo-characters, so only those five stamps are painted out with FLUX.2 klein (Apache-2.0): a square patch
around each stamp is edited ("remove the stamp, keep the black ink banner"), and only the stamp's own box (a few px
of feather) is pasted back - every other pixel of the painting is the original.
    python art/tools/five_gpt.py find        # the stamps' boxes + a check sheet (art/raw/five/stamps.png)
    python art/tools/five_gpt.py inpaint     # klein edits (ComfyUI must be running), paste back, before/after sheet
    python art/tools/five_gpt.py card        # -> art/events/오호대장군.webp
(ComfyUI's embedded python: PIL + numpy)
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import ROOT, run_all, upload  # noqa: E402

SRC = os.path.join(ROOT, "ref", "gpt-events", "five_gpt.png")
RAW = os.path.join(ROOT, "raw", "five")
OUT = os.path.join(ROOT, "events", "오호대장군.webp")
FIXED = os.path.join(RAW, "five_gpt_clean.png")
# the five name banners (x0, y0, x1, y1) on the 1536x1024 painting, left to right as read in the art
BANNERS = {"zhangfei": (262, 32, 326, 172), "zhaoyun": (1254, 51, 1325, 211), "guanyu": (911, 262, 986, 422),
           "machao": (51, 416, 118, 576), "huangzhong": (1399, 512, 1470, 666)}
PATCH = 288  # px around a stamp, edited at 1024
EDIT = ("Edit image 1: remove the small red square stamp below the white calligraphy characters; paint that spot with "
        "the same black ink of the vertical banner, with its brush texture. Keep everything else exactly the same: the "
        "white characters, the banner's shape and edges, the painting around it, the colours and the style.")


def stamps():
    """Each banner's red stamp: the bounding box of its strongly red pixels (+ a small margin)."""
    a = np.asarray(Image.open(SRC).convert("RGB")).astype(int)
    out = {}
    for k, (x0, y0, x1, y1) in BANNERS.items():
        sub = a[y0:y1, x0:x1]
        red = (sub[..., 0] > 120) & (sub[..., 0] > sub[..., 1] + 60) & (sub[..., 0] > sub[..., 2] + 60)
        ys, xs = np.nonzero(red)
        if len(xs) < 20:
            raise SystemExit(f"no stamp found in the {k} banner")
        # the stamp: the biggest connected red block in the lower part of the banner, nearest its middle (red armour or
        # a cape behind the banner is spread out and off to the side)
        lab = np.zeros(red.shape, int)
        n = 0
        best = None
        h, w = red.shape
        for sy, sx in zip(ys, xs):
            if lab[sy, sx] or sy < h * 0.5:
                continue
            n += 1
            stack, pts = [(sy, sx)], []
            lab[sy, sx] = n
            while stack:
                y, x = stack.pop()
                pts.append((y, x))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        yy, xx = y + dy, x + dx
                        if 0 <= yy < h and 0 <= xx < w and red[yy, xx] and not lab[yy, xx]:
                            lab[yy, xx] = n
                            stack.append((yy, xx))
            py, px = np.array([q[0] for q in pts]), np.array([q[1] for q in pts])
            bw, bh = px.max() - px.min() + 1, py.max() - py.min() + 1
            if len(pts) < 30 or bw > 45 or bh > 50:
                continue
            score = len(pts) - 4 * abs((px.min() + px.max()) / 2 - w / 2)
            if best is None or score > best[0]:
                best = (score, px.min(), py.min(), px.max(), py.max())
        if best is None:
            raise SystemExit(f"no stamp found in the {k} banner")
        _, bx0, by0, bx1, by1 = best
        out[k] = (int(x0 + bx0 - 4), int(y0 + by0 - 4), int(x0 + bx1 + 5), int(y0 + by1 + 5))
    return out


def find():
    os.makedirs(RAW, exist_ok=True)
    im = Image.open(SRC).convert("RGB")
    d = ImageDraw.Draw(im)
    for k, b in stamps().items():
        d.rectangle(b, outline=(0, 255, 0), width=3)
        print(k, b)
    im.save(os.path.join(RAW, "stamps.png"))


def patch_box(b, size):
    cx, cy = (b[0] + b[2]) // 2, (b[1] + b[3]) // 2
    x0 = max(0, min(size[0] - PATCH, cx - PATCH // 2))
    y0 = max(0, min(size[1] - PATCH, cy - PATCH // 2))
    return (x0, y0, x0 + PATCH, y0 + PATCH)


def workflow(img, prefix, seed=7):
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "flux-2-klein-4b-fp8.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b.safetensors", "type": "flux2"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": EDIT}},
        "5": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["4", 0]}},
        "8": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 2}},
        "9": {"class_type": "Flux2Scheduler", "inputs": {"steps": 4, "width": 1024, "height": 1024}},
        "10": {"class_type": "RandomNoise", "inputs": {"noise_seed": seed}},
        "11": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}},
        "20": {"class_type": "LoadImage", "inputs": {"image": upload(img)}},
        "21": {"class_type": "VAEEncode", "inputs": {"pixels": ["20", 0], "vae": ["3", 0]}},
        "22": {"class_type": "ReferenceLatent", "inputs": {"conditioning": ["4", 0], "latent": ["21", 0]}},
        "23": {"class_type": "ReferenceLatent", "inputs": {"conditioning": ["5", 0], "latent": ["21", 0]}},
        "12": {"class_type": "CFGGuider", "inputs": {"model": ["1", 0], "positive": ["22", 0], "negative": ["23", 0], "cfg": 1.0}},
        "13": {"class_type": "SamplerCustomAdvanced", "inputs": {"noise": ["10", 0], "guider": ["12", 0], "sampler": ["11", 0],
                                                                 "sigmas": ["9", 0], "latent_image": ["8", 0]}},
        "14": {"class_type": "VAEDecode", "inputs": {"samples": ["13", 0], "vae": ["3", 0]}},
        "15": {"class_type": "SaveImage", "inputs": {"images": ["14", 0], "filename_prefix": prefix}},
    }


def redness(im, box):
    a = np.asarray(im.crop(box).convert("RGB")).astype(int)
    return int(((a[..., 0] > 120) & (a[..., 0] > a[..., 1] + 60) & (a[..., 0] > a[..., 2] + 60)).sum())


def inpaint():
    os.makedirs(RAW, exist_ok=True)
    src = Image.open(SRC).convert("RGB")
    st = stamps()
    jobs = []
    boxes = {}
    for k, b in st.items():
        pb = patch_box(b, src.size)
        boxes[k] = (b, pb)
        p = os.path.join(RAW, f"patch_{k}.png")
        src.crop(pb).resize((1024, 1024), Image.LANCZOS).save(p)
        jobs.append((k, workflow(p, f"samguk-td/five_{k}")))
    res = run_all(jobs, RAW)
    out = src.copy()
    for k, (b, pb) in boxes.items():
        local = (b[0] - pb[0], b[1] - pb[1], b[2] - pb[0], b[3] - pb[1])
        best = None
        for f in res[k][0]:
            e = Image.open(f).convert("RGB").resize((PATCH, PATCH), Image.LANCZOS)
            score = redness(e, local)
            print(k, os.path.basename(f), "red px left in the stamp box:", score)
            if best is None or score < best[0]:
                best = (score, e)
        mask = Image.new("L", (PATCH, PATCH), 0)
        ImageDraw.Draw(mask).rectangle(local, fill=255)
        mask = mask.filter(ImageFilter.GaussianBlur(2))
        piece = Image.composite(best[1], src.crop(pb), mask)
        out.paste(piece, pb[:2])
    out.save(FIXED)
    # before / after: the five banners (3x) and the whole painting
    W = 5 * 230
    sheet = Image.new("RGB", (W, 560 + 2 * 420), (30, 26, 22))
    for i, (k, (x0, y0, x1, y1)) in enumerate(BANNERS.items()):
        box = (x0 - 8, y0 - 6, x1 + 8, y1 + 8)
        for j, im in enumerate((src, out)):
            c = im.crop(box)
            c = c.resize((c.width * 3 // 2, c.height * 3 // 2), Image.LANCZOS)
            sheet.paste(c, (i * 230 + 5 + j * 112, 5))
    sheet.paste(src.resize((600, 400), Image.LANCZOS), (5, 290))
    sheet.paste(out.resize((600, 400), Image.LANCZOS), (W - 605, 290))
    sheet.save(os.path.join(RAW, "before_after.png"))
    print("saved", FIXED)


def card():
    """The card picture: the cleaned painting, 960x640 WebP (the card shows it 3:2 over the five names)."""
    Image.open(FIXED).convert("RGB").resize((960, 640), Image.LANCZOS).save(OUT, quality=90, method=6)
    print("saved", OUT)


if __name__ == "__main__":
    {"find": find, "inpaint": inpaint, "card": card}[sys.argv[1]]()
