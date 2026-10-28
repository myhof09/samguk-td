"""오호대장군 card from the five paintings the user supplied (art/ref/five/*, 2026-10-28; the user said they may be used):
each figure is cut out of its grey silk ground and the five stand side by side on one paper, 관우 in the middle and in
front.  python art/tools/five_card.py OUT            (ComfyUI's embedded python: PIL + numpy)
"""
import os, sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # art/
REF = os.path.join(ROOT, "ref", "five")
W, H = 840, 430
PAPER = (244, 239, 228)
# left to right: file, x center (share of W), height (share of H), z (higher = in front)
ORDER = [("huangzhong.jpg", 0.105, 0.84, 1), ("zhaoyun.jpg", 0.3, 0.9, 2), ("guanyu.png", 0.5, 0.93, 3),
         ("zhangfei.jpg", 0.7, 0.9, 2), ("machao.jpg", 0.895, 0.86, 1)]


def cutout(path):
    """RGBA: the figure on transparent ground. The silk ground is a smooth gradient: fitted from the border pixels
    (a plane per channel), everything far from it is figure; holes inside the figure are filled."""
    im = Image.open(path).convert("RGB")
    m0 = max(3, int(min(im.size) * 0.025))  # the photo's edge (frame lines) off
    im = im.crop((m0, m0, im.width - m0, im.height - m0))
    a = np.asarray(im).astype(np.float32)
    h, w, _ = a.shape
    yy, xx = np.mgrid[0:h, 0:w]
    b = max(4, min(h, w) // 40)
    border = np.zeros((h, w), bool)
    border[:b], border[-b:], border[:, :b], border[:, -b:] = True, True, True, True
    A = np.stack([xx[border], yy[border], np.ones(border.sum())], 1)
    bg = np.zeros_like(a)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(A, a[..., c][border], rcond=None)
        bg[..., c] = coef[0] * xx + coef[1] * yy + coef[2]
    diff = np.abs(a - bg).max(2)
    noise = np.percentile(diff[border], 98)
    mask = Image.fromarray(((diff > noise + 14) * 255).astype(np.uint8))
    mask = mask.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(3))  # join thin lines, drop specks
    # fill: whatever the outside flood does not reach is figure
    m = mask.copy()
    pad = Image.new("L", (w + 2, h + 2), 0)
    pad.paste(m, (1, 1))
    ImageDraw.floodfill(pad, (0, 0), 128)
    m = pad.crop((1, 1, w + 1, h + 1)).point(lambda v: 0 if v == 128 else 255)
    alpha = m.filter(ImageFilter.GaussianBlur(1.2))
    # the ground tone -> paper inside the figure too (light silk showing through between strokes)
    rgb = np.clip(a / np.maximum(bg, 1) * np.array(PAPER, np.float32), 0, 255).astype(np.uint8)
    out = Image.fromarray(rgb).convert("RGBA")
    out.putalpha(alpha)
    return out.crop(alpha.getbbox())


def main(out):
    paper = Image.new("RGBA", (W, H), PAPER + (255,))
    for f, cx, hs, z in sorted(ORDER, key=lambda o: o[3]):
        fig = cutout(os.path.join(REF, f))
        th = int(H * hs * 0.96)
        fig = fig.resize((max(1, int(fig.width * th / fig.height)), th), Image.LANCZOS)
        paper.alpha_composite(fig, (int(W * cx - fig.width / 2), H - th - 6))
    paper.convert("RGB").save(out)
    print("saved", out)


if __name__ == "__main__":
    main(sys.argv[1])
