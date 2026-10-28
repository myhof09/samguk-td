"""A Wan clip (wan_clip.py) -> game-size sprite frames (test; nothing here is used by the game):
pick K frames along the motion (rest -> peak -> rest) -> BiRefNet cutout -> nearest-neighbor downscale at the scale
that maps frame 0 onto the unit's game sprite -> feet (horse hooves) aligned to the game sprite -> colors locked to the
game sprite's palette -> pixels that barely moved replaced by the game sprite's own pixels (face, torso, horse) ->
stray pixels removed -> 1-px dark outline on the new edges.
    python wan_frames.py <tag> <sprite.png> [K]   -> out/<tag>/strip.png (1x and 4x), out/<tag>/loop.gif (1x and 3x),
                                                     out/<tag>/s_N.png
"""
import glob, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "ref", "approved"))
from build_v4 import mask_of, stray  # noqa: E402

STILL = 22.0  # mean color difference (5x5 smoothed) under which a pixel counts as unmoved -> the game sprite's pixel


def pick(frames, k):
    """k frame indices: frame 0, then frames whose distance from frame 0 rises to the peak and falls back."""
    small = [np.asarray(f.resize((f.width // 8, f.height // 8), Image.BILINEAR)).astype(np.float32) for f in frames]
    d = np.array([np.abs(s - small[0]).mean() for s in small])
    peak = int(np.argmax(d))
    up, down = (k + 1) // 2, k - (k + 1) // 2  # frames on the way out (incl. peak) and back (excl. rest)
    out = [0]
    for j in range(1, up):
        lv = d[peak] * j / up
        out.append(int(np.argmin(np.abs(d[1:peak + 1] - lv))) + 1)
    out.append(peak)
    for j in range(1, down):
        lv = d[peak] * (1 - j / down)
        out.append(peak + int(np.argmin(np.abs(d[peak:] - lv))))
    seen = []
    for i in out:
        if i not in seen:
            seen.append(i)
    return seen, d


def nn_down(rgb, m, s, top, left, size):
    """Nearest-neighbor: each sprite pixel takes the source pixel at its cell center (opaque if the mask is there)."""
    out = np.zeros((size, size, 4), np.uint8)
    H, W = m.shape
    for r in range(size):
        y = int(top + (r + 0.5) * s)
        for c in range(size):
            x = int(left + (c + 0.5) * s)
            if 0 <= y < H and 0 <= x < W and m[y, x]:
                out[r, c, :3] = rgb[y, x]
                out[r, c, 3] = 255
    return out


def lock(a, pal):
    """Every opaque pixel -> the nearest color of the palette (weighted RGB)."""
    a = a.copy()
    op = a[..., 3] > 0
    px = a[op][:, :3].astype(np.float32)
    w = np.array([0.30, 0.59, 0.11], np.float32) ** 0.5
    d = (((px[:, None, :] - pal[None, :, :]) * w) ** 2).sum(-1)
    a[op, :3] = pal[np.argmin(d, axis=1)].astype(np.uint8)
    return a


def lower_anchor(a):
    """Bottom row and the center column of the lowest 6 rows (the hooves)."""
    op = a[..., 3] > 0
    ys = np.where(op.any(axis=1))[0]
    b = ys.max()
    xs = np.where(op[b - 5:b + 1].any(axis=0))[0]
    return b, (xs.min() + xs.max()) / 2


def shift(a, dy, dx):
    out = np.zeros_like(a)
    H, W = a.shape[:2]
    ys, yd = (slice(0, H - dy), slice(dy, H)) if dy >= 0 else (slice(-dy, H), slice(0, H + dy))
    xs, xd = (slice(0, W - dx), slice(dx, W)) if dx >= 0 else (slice(-dx, W), slice(0, W + dx))
    out[yd, xd] = a[ys, xs]
    return out


def outline(a, keep, col):
    """1-px dark outline: opaque pixels on the edge (a transparent 4-neighbour) that are new (not the sprite's own)."""
    op = a[..., 3] > 0
    inner = ndimage.binary_erosion(op, structure=[[0, 1, 0], [1, 1, 1], [0, 1, 0]])
    edge = op & ~inner & ~keep
    a = a.copy()
    a[edge, :3] = col
    return a


def main():
    tag, sprite = sys.argv[1], sys.argv[2]
    k = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    out = os.path.join(HERE, "out", tag)
    paths = sorted(glob.glob(os.path.join(out, "f_*_.png")))
    frames = [Image.open(p).convert("RGB") for p in paths]
    idx, d = pick(frames, k)
    print("picked", idx, "of", len(frames), "peak diff", round(float(d.max()), 1))

    ref = np.asarray(Image.open(sprite).convert("RGBA"))
    size = ref.shape[0]
    rop = ref[..., 3] > 0
    pal = np.unique(ref[rop][:, :3], axis=0).astype(np.float32)
    redge = rop & ~ndimage.binary_erosion(rop)
    ecol = ref[redge][:, :3]
    col = ecol[np.argsort(ecol.astype(int).sum(1))[len(ecol) // 4]]  # a dark edge color of the sprite itself

    # scale / offset from frame 0's figure onto the sprite's figure (bounding boxes, height and width averaged)
    m0 = mask_of(paths[idx[0]])
    ys, xs = np.where(m0)
    rys, rxs = np.where(rop)
    s = ((ys.max() - ys.min() + 1) / (rys.max() - rys.min() + 1) + (xs.max() - xs.min() + 1) / (rxs.max() - rxs.min() + 1)) / 2
    top = ys.max() + 1 - (rys.max() + 1) * s
    left = xs.min() - rxs.min() * s
    ranchor = lower_anchor(ref)

    sprites = []
    for i in idx:
        p = paths[i]
        rgb = np.asarray(frames[i])
        a = nn_down(rgb, mask_of(p), s, top, left, size)
        b, cx = lower_anchor(a)
        a = shift(a, int(ranchor[0] - b), int(round(ranchor[1] - cx)))
        a = lock(a, pal)
        # unmoved pixels -> the game sprite's own (both opaque, 3x3 mean color close)
        both = (a[..., 3] > 0) & rop
        # compare smoothed colors (a nearest-sampled frame is noisier than the area-averaged sprite)
        sm = lambda x: np.stack([ndimage.uniform_filter(x[..., c].astype(np.float32), 5) for c in range(3)], -1)
        diff = np.where(both, np.abs(sm(a) - sm(ref)).mean(-1), 255.0)
        keep = both & (diff < STILL)
        keep = ndimage.binary_opening(keep)  # whole parts, not single pixels
        a[keep] = ref[keep]
        a = stray(a)
        a = outline(a, keep, col)
        sprites.append(a)
        print(f"frame {i:3d}: kept {keep.sum() / max(1, rop.sum()):.0%} of the sprite's pixels, "
              f"bbox x {np.where(a[..., 3].any(0))[0][[0, -1]]}")

    for j, a in enumerate(sprites):
        Image.fromarray(a, "RGBA").save(os.path.join(out, f"s_{j}.png"))
    bg = (58, 82, 62)  # the sheets' grass green
    for kx, name in ((1, "strip_1x.png"), (4, "strip.png")):
        st = Image.new("RGB", (len(sprites) * size * kx, size * kx), bg)
        for j, a in enumerate(sprites):
            im = Image.fromarray(a, "RGBA").resize((size * kx, size * kx), Image.NEAREST)
            st.paste(im, (j * size * kx, 0), im)
        st.save(os.path.join(out, name))
    for kx, name in ((1, "loop_1x.gif"), (3, "loop.gif")):
        ims = []
        for a in sprites:
            im = Image.new("RGB", (size, size), bg)
            im.paste(Image.fromarray(a, "RGBA"), (0, 0), Image.fromarray(a, "RGBA"))
            ims.append(im.resize((size * kx, size * kx), Image.NEAREST))
        dur = [240] + [90] * (len(ims) - 1)  # hold the stance, then the strike
        ims[0].save(os.path.join(out, name), save_all=True, append_images=ims[1:], duration=dur, loop=0)


if __name__ == "__main__":
    main()
