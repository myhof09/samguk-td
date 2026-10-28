"""A Wan clip of a GPT-art unit (wan_clip.py, FLF=1) -> key frames at the game's 2x sprite scale (test; nothing here is
used by the game). Frames are picked along the motion (stance -> wind-up -> swing -> follow-through -> back), cut out
(BiRefNet), scaled with the SAME factor that maps frame 0 onto the game sprite (art/sprites/generals/<id>.png, one
scale in x and y, Lanczos), the feet aligned to the sprite's feet, the pixels that barely moved replaced by the game
sprite's own (face, beard, body), stray pixels removed.
    python wan_frames_gpt.py <tag> <sprite.png> [K]
Writes out/<tag>/k_N.png (sprite size), strip.png (4x), strip_1x.png, ingame.gif (on the 2-player map at 1920x1080
size, a slash trail drawn in code on the swing frame), clip_small.gif (the raw clip, smaller).
"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of  # noqa: E402

STILL = 26.0  # mean smoothed color difference under which a pixel counts as unmoved -> the game sprite's pixel


def pick(frames, k):
    """k frames: 0, then along the motion's distance from frame 0 up to the peak and back down (the clip ends on the
    first frame again, FLF)."""
    small = [np.asarray(f.resize((f.width // 8, f.height // 8), Image.BILINEAR)).astype(np.float32) for f in frames]
    d = np.array([np.abs(s - small[0]).mean() for s in small])
    peak = int(np.argmax(d))
    up, down = (k + 1) // 2, k - (k + 1) // 2
    out = [0] + [int(np.argmin(np.abs(d[1:peak + 1] - d[peak] * j / up))) + 1 for j in range(1, up)] + [peak]
    out += [peak + int(np.argmin(np.abs(d[peak:] - d[peak] * (1 - j / down)))) for j in range(1, down)]
    seen = []
    for i in out:
        if i not in seen:
            seen.append(i)
    return seen, d, peak


def feet(m):
    """Bottom row of the figure's feet (rows wider than a tenth of the widest, from the bottom up) and their middle."""
    w = m.sum(axis=1)
    rows = np.where(w >= w.max() * 0.1)[0]
    b = rows.max()
    xs = np.where(m[b - 4:b + 1].any(axis=0))[0]
    return b, (xs.min() + xs.max()) / 2


def main():
    tag, sprite = sys.argv[1], sys.argv[2]
    k = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    out = os.path.join(HERE, "out", tag)
    paths = sorted(glob.glob(os.path.join(out, "f_*_.png")))
    # the last latent frame (FLF end image) decodes as a gray haze: its 4 frames dropped, the loop closes on frame 0
    drop = int(os.environ.get("DROP", 4))
    paths = paths[: len(paths) - drop] if drop else paths
    frames = [Image.open(p).convert("RGB") for p in paths]
    idx, d, peak = pick(frames, k)
    print("picked", idx, "of", len(frames), "peak", peak)
    ref = np.asarray(Image.open(sprite).convert("RGBA"))
    rop = ref[..., 3] > 0
    rb, rcx = feet(rop)
    rys = np.where(rop.any(axis=1))[0]
    m0 = mask_of(paths[0])
    ys = np.where(m0.any(axis=1))[0]
    s = (rys.max() - rys.min() + 1) / (ys.max() - ys.min() + 1)  # frame 0 figure -> sprite figure (same picture)
    res = []
    for i in idx:
        m = mask_of(paths[i])
        im = Image.fromarray(np.dstack([np.asarray(frames[i]), m.astype(np.uint8) * 255]), "RGBA")
        w, h = round(im.width * s), round(im.height * s)
        a = np.asarray(im.convert("RGBa").resize((w, h), Image.Resampling.LANCZOS).convert("RGBA")).copy()
        a[..., 3] = np.clip((a[..., 3].astype(np.float32) - 40) * 255 / 170, 0, 255).astype(np.uint8)
        fb, fcx = feet(a[..., 3] > 0)
        canvas = np.zeros((ref.shape[0] + 80, ref.shape[1] + 160, 4), np.uint8)  # room for the glaive past the sprite
        oy, ox = 80 + rb - fb, 80 + int(round(rcx - fcx))
        y0, x0 = max(0, oy), max(0, ox)
        y1, x1 = min(canvas.shape[0], oy + h), min(canvas.shape[1], ox + w)
        canvas[y0:y1, x0:x1] = a[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
        # unmoved pixels -> the game sprite's own (both opaque, smoothed colors close)
        R = np.zeros_like(canvas)
        R[80:80 + ref.shape[0], 80:80 + ref.shape[1]] = ref
        both = (canvas[..., 3] > 0) & (R[..., 3] > 0)
        sm = lambda x: np.stack([ndimage.uniform_filter(x[..., c].astype(np.float32), 5) for c in range(3)], -1)
        keep = both & (np.abs(sm(canvas) - sm(R)).mean(-1) < STILL)
        keep = ndimage.binary_opening(keep, iterations=1)
        canvas[keep] = R[keep]
        # stray pixels: parts much smaller than the figure
        op = canvas[..., 3] > 0
        lab, n = ndimage.label(op)
        if n > 1:
            sz = ndimage.sum(op, lab, range(1, n + 1))
            canvas[np.isin(lab, np.nonzero(sz < sz.max() * 0.01)[0] + 1)] = 0
        res.append(canvas)
        print(f"frame {i:3d}: kept {keep.sum() / max(1, (R[..., 3] > 0).sum()):.0%} of the sprite's pixels")
    for j, c in enumerate(res):
        Image.fromarray(c, "RGBA").save(os.path.join(out, f"k_{j}.png"))
    H, W = res[0].shape[:2]
    bg = (58, 82, 62)
    for kx, name in ((1, "strip_1x.png"), (4, "strip.png")):
        st = Image.new("RGB", (len(res) * W * kx // 2, H * kx // 2), bg)
        for j, c in enumerate(res):
            im = Image.fromarray(c, "RGBA").resize((W * kx // 2, H * kx // 2), Image.LANCZOS if kx == 1 else Image.NEAREST)
            st.paste(im, (j * W * kx // 2, 0), im)
        st.save(os.path.join(out, name))
    # in game at 1920x1080 (stage x1.44, the canvas at that resolution): the unit is 0.9 x 48 px high per 104 sprite px
    stage = 1.44
    f = 0.9 * 48 / 104 * stage
    mp = Image.open(os.path.join(ROOT, "art", "map", "gpt2p.webp")).convert("RGB")
    cx, cy = 96 + 3.5 * 48, 96 + 3 * 48  # a cell in the middle of 홍군's board (world px)
    crop = mp.crop((int(cx - 110), int(cy - 90), int(cx + 130), int(cy + 70)))
    crop = crop.resize((round(crop.width * stage), round(crop.height * stage)), Image.NEAREST)
    feet_x, feet_y = round(110 * stage), round(110 * stage)  # the cell's bottom edge, minus a little
    swing = len(res) // 2  # the middle key frame: the swing
    gif = []
    for j, c in enumerate(res):
        im = Image.fromarray(c, "RGBA")
        im = im.convert("RGBa").resize((round(W * f), round(H * f)), Image.Resampling.LANCZOS).convert("RGBA")
        fr = crop.copy()
        fr.paste(im, (feet_x - round((80 + rcx) * f), feet_y - round((80 + rb) * f)), im)
        if j == swing:  # slash trail: a crescent arc ahead of him, white to pale green, fading toward its tail
            ov = Image.new("RGBA", fr.size, (0, 0, 0, 0))
            dr = ImageDraw.Draw(ov)
            bx, by, r = feet_x + 6, feet_y - 34, 46
            for t in range(10):
                a = int(230 * (1 - t / 10))
                dr.arc([bx - r + t, by - r + t, bx + r - t, by + r - t], -70 + t * 6, 60, fill=(220, 255, 230, a), width=3)
            fr.paste(ov, (0, 0), ov)
        gif.append(fr)
    dur = [260] + [70] * (len(gif) - 2) + [200]
    gif[0].save(os.path.join(out, "ingame.gif"), save_all=True, append_images=gif[1:], duration=dur, loop=0)
    raw = [fr.resize((fr.width // 2, fr.height // 2)) for fr in frames]
    raw[0].save(os.path.join(out, "clip_small.gif"), save_all=True, append_images=raw[1:], duration=1000 // 24, loop=0)


if __name__ == "__main__":
    main()
