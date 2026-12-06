"""Card frames for 증강 개인: the user's Gemini images (art/ref/aug-frame-*.png, chroma green) -> art/ui/aug/frame_*.webp.

  py -3.13 art/ui/aug/build_frames.py            (needs ComfyUI on :8188 for RealESRGAN x4plus; hold the squad GPU lock)

silver / gold: soft chroma key (alpha from the green excess, colour un-mixed from the green, despill on the edge band).
prism: its baked glow is mixed with the green, so it is cut on the dark outer outline with an analytic rounded rect
(the glow comes back in code). All three: cropped, colour upscaled with RealESRGAN x4plus (edges extended first so no
key colour bleeds in), then resized to the same W x H; alpha resized (silver / gold) or drawn at full size (prism).
The Gemini star mark lies outside every card, so the crop removes it.
"""
import io, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
import comfy

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / "art/ref"
OUT = ROOT / "art/ui/aug"
W, H = 960, 1400
# prism: outer edge of the dark outline in source px (left, top, right, bottom, corner radius), measured by eye at 4x
PRISM_RECT = (489.5, 92.5, 886.0, 676.0, 18.0)


def key_green(rgb):
    f = rgb.astype(np.float32)
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    gr = g - np.maximum(r, b)
    corner = np.concatenate([f[:40, :40].reshape(-1, 3), f[-40:, :40].reshape(-1, 3)])
    bg = np.median(corner, axis=0)
    bg_gr = bg[1] - max(bg[0], bg[2])
    lo, hi = 22.0, bg_gr * 0.8
    a = 1.0 - np.clip((gr - lo) / (hi - lo), 0, 1)
    # keep only the card (largest solid blob), so no specks / the star survive
    lab, n = ndimage.label(a > 0.5)
    big = np.argmax(np.bincount(lab.ravel())[1:]) + 1
    keep = ndimage.binary_dilation(ndimage.binary_fill_holes(lab == big), iterations=3)
    a = a * keep
    safe = np.maximum(a, 0.05)[..., None]
    fg = np.clip((f - (1 - a[..., None]) * bg) / safe, 0, 255)
    band = ndimage.binary_dilation(a < 0.98, iterations=4)
    mx = np.maximum(fg[..., 0], fg[..., 2])
    fg[..., 1] = np.where(band, np.minimum(fg[..., 1], mx + 4), fg[..., 1])
    return fg, a


def rounded_alpha(w, h, rect, sx, sy, ss=4):
    """Anti-aliased rounded-rect alpha at w x h; rect in source px, mapped by (x - left) * sx."""
    l, t, r, b, rad = rect
    ys, xs = np.mgrid[0:h * ss, 0:w * ss].astype(np.float32)
    px = (xs + 0.5) / ss / sx - l
    py = (ys + 0.5) / ss / sy - t
    rx, ry = rad, rad
    cw, ch = r - l, b - t
    dx = np.maximum(np.maximum(rx - px, px - (cw - rx)), 0)
    dy = np.maximum(np.maximum(ry - py, py - (ch - ry)), 0)
    inside = (dx / rx) ** 2 + (dy / ry) ** 2 <= 1
    inside &= (px >= 0) & (px <= cw) & (py >= 0) & (py <= ch)
    return inside.reshape(h, ss, w, ss).mean(axis=(1, 3))


def extend_edges(fg, a):
    """Fill transparent pixels with the nearby card colour (push-pull) so the upscaler sees no key colour."""
    out = fg.copy()
    known = a > 0.6
    acc = np.zeros_like(fg); wsum = np.zeros(a.shape, np.float32)
    for s in (1, 2, 4, 8, 16, 32):
        wk = ndimage.gaussian_filter(known.astype(np.float32), s)
        ck = np.stack([ndimage.gaussian_filter(fg[..., i] * known, s) for i in range(3)], -1)
        m = (wsum < 1e-3) & (wk > 1e-3)
        acc[m] = ck[m] / wk[m][:, None]; wsum[m] = 1
    out[~known] = acc[~known]
    return out


def esrgan(rgb_u8):
    name = comfy.upload(comfy.png(Image.fromarray(rgb_u8)), "aug_frame_in.png")
    wf = {
        "1": {"class_type": "LoadImage", "inputs": {"image": name}},
        "2": {"class_type": "UpscaleModelLoader", "inputs": {"model_name": "RealESRGAN_x4plus.pth"}},
        "3": {"class_type": "ImageUpscaleWithModel", "inputs": {"upscale_model": ["2", 0], "image": ["1", 0]}},
        "4": {"class_type": "SaveImage", "inputs": {"images": ["3", 0], "filename_prefix": "aug_frame_up"}},
    }
    return Image.open(io.BytesIO(comfy.run(wf)[0])).convert("RGB")


def main():
    for n in ("silver", "gold", "prism"):
        rgb = np.asarray(Image.open(SRC / f"aug-frame-{n}.png").convert("RGB"))
        if n == "prism":
            l, t, r, b, _ = PRISM_RECT
            x0, y0, x1, y1 = int(np.floor(l)), int(np.floor(t)), int(np.ceil(r)), int(np.ceil(b))
            fg = rgb.astype(np.float32)[y0:y1, x0:x1].copy()
            a_src = rounded_alpha(x1 - x0, y1 - y0, (l - x0, t - y0, r - x0, b - y0, PRISM_RECT[4]), 1, 1)
            band = ndimage.binary_dilation(a_src < 0.98, iterations=4)
            mx = np.maximum(fg[..., 0], fg[..., 2])
            fg[..., 1] = np.where(band, np.minimum(fg[..., 1], mx), fg[..., 1])
            a = a_src
        else:
            fg, a = key_green(rgb)
            ys, xs = np.where(a > 0.02)
            y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            fg, a = fg[y0:y1, x0:x1], a[y0:y1, x0:x1]
        print(n, "crop", (x0, y0, x1, y1), "size", (x1 - x0, y1 - y0), "aspect %.3f" % ((x1 - x0) / (y1 - y0)))
        ext = np.clip(extend_edges(fg, a), 0, 255).astype(np.uint8)
        up = esrgan(ext).resize((W, H), Image.LANCZOS)
        if n == "prism":
            l, t, r, b, rad = PRISM_RECT
            sx, sy = W / (x1 - x0), H / (y1 - y0)
            al = rounded_alpha(W, H, (l - x0, t - y0, r - x0, b - y0, rad), sx, sy)
        else:
            al = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((W, H), Image.LANCZOS)) / 255.0
            al = np.clip((al - 0.15) / 0.7, 0, 1)  # the key's faint outer haze goes, the outline stays
        # despill again after the upscale on a band along the card edge (dark outline mixed with green -> olive)
        up = np.asarray(up).astype(np.int16).copy()
        band = ndimage.binary_dilation(al < 0.98, iterations=10)
        mx = np.maximum(up[..., 0], up[..., 2])
        up[..., 1] = np.where(band, np.minimum(up[..., 1], mx), up[..., 1])
        rgba = np.dstack([up.astype(np.uint8), (np.clip(al, 0, 1) * 255).round().astype(np.uint8)])
        im = Image.fromarray(rgba)
        im.save(OUT / f"frame_{n}.webp", "WEBP", quality=86, method=6)
        im.save(Path("D:/ai-game/_art_tests/aug_frames") / f"frame_{n}.png")
        print(" ->", OUT / f"frame_{n}.webp", (OUT / f"frame_{n}.webp").stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
