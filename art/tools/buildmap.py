"""Build the map atlas from the chosen FLUX finals (art/raw/map/final_*).

    python art/tools/buildmap.py
Writes art/map/atlas.webp + art/map/atlas.json (Phaser JSON-hash atlas) and art/map/_preview.png.
Run with ComfyUI's embedded python (numpy, Pillow, scipy).

Frames:
  tex_<id>_<0..8>        48x48 seamless ground tiles; a 144x144 seamless texture cut 3x3
                         (place subtile (x%3, y%3) so neighbours always match)
  edge_<grass>_<mask>_<i> road border overlay: grass of subtile i over a jagged strip on every
                         side where the road does NOT continue (mask bits N1 E2 S4 W8 = road there)
  <object>[_<frame>]     cleaned pixel sprites (banner_0..3 waving), flame_0..3 (procedural),
                         castle_0..2 (intact / damaged / burning), mountains (backdrop)
"""
import glob, json, math, os, sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, r"D:\ai-game\_tools\pixel")
from pixel_cleanup import cleanup  # noqa: E402

ART = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(ART, "raw", "map")
OUT = os.path.join(ART, "map")
TMP = os.path.join(OUT, "_build")
P = json.load(open(os.path.join(ART, "prompts", "map.json"), encoding="utf-8"))
T = 48
TEX = T * 3  # 144: seamless texture size

frames: dict[str, Image.Image] = {}


def final(mid):
    fs = sorted(glob.glob(os.path.join(RAW, f"final_{mid}_*.png")))
    if not fs:
        raise SystemExit(f"missing final for {mid}")
    return fs[-1]


# ------------------------------------------------------------------ textures

def seamless(img: Image.Image, size: int) -> Image.Image:
    """Downscale, then blend with a half-offset copy so opposite edges match (offset+blend)."""
    a = np.asarray(img.convert("RGB").resize((size, size), Image.BOX)).astype(float)
    b = np.roll(np.roll(a, size // 2, 0), size // 2, 1)
    y, x = np.mgrid[0:size, 0:size]
    d = np.minimum(np.minimum(x, size - 1 - x), np.minimum(y, size - 1 - y)) / (size / 2)
    m = np.clip(d * 1.6, 0, 1)[..., None]  # 0 at the edges (take the offset copy), 1 inside
    return Image.fromarray(np.clip(a * m + b * (1 - m), 0, 255).astype(np.uint8))


def mute(img: Image.Image, sat=0.75, bright=1.0) -> Image.Image:
    a = np.asarray(img).astype(float)
    g = a.mean(-1, keepdims=True)
    a = (g + (a - g) * sat) * bright
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def quant(img: Image.Image, colors=20) -> Image.Image:
    return img.quantize(colors=colors, method=Image.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")


TEXTURES = {  # id: (saturation, brightness)
    "grass_a": (0.85, 0.82),
    "road_a": (0.45, 1.08),
    "grass_b": (0.5, 0.82),
    "road_b": (0.6, 1.0),
    "paving": (0.5, 0.95),
    "water": (0.8, 0.95),
    "planks": (0.7, 0.95),
}
tex_img = {}
for tid, (sat, br) in TEXTURES.items():
    t = quant(mute(seamless(Image.open(final(tid)), TEX), sat, br))
    tex_img[tid] = t
    for i in range(9):
        x, y = (i % 3) * T, (i // 3) * T
        frames[f"tex_{tid}_{i}"] = t.crop((x, y, x + T, y + T)).convert("RGBA")
    if tid == "road_a":  # wheel ruts run along the road: a rotated copy for horizontal stretches
        r = t.rotate(90)
        for i in range(9):
            x, y = (i % 3) * T, (i // 3) * T
            frames[f"tex_road_a_h_{i}"] = r.crop((x, y, x + T, y + T)).convert("RGBA")

# ------------------------------------------------------------------ road edges

rng = np.random.default_rng(7)
# one jagged profile per side, shared by every tile so borders line up across tiles
PROFILE = {side: np.clip(np.round(5 + 2.2 * np.sin(np.arange(T) / 3.1 + k) + rng.normal(0, 0.8, T)), 3, 8).astype(int)
           for k, side in enumerate("NESW")}


def edge_mask(mask: int) -> np.ndarray:
    """True where grass covers the road (sides without road neighbour)."""
    m = np.zeros((T, T), bool)
    for bit, side in ((1, "N"), (2, "E"), (4, "S"), (8, "W")):
        if mask & bit:
            continue
        prof = PROFILE[side]
        for i in range(T):
            d = prof[i]
            if side == "N":
                m[:d, i] = True
            elif side == "S":
                m[T - d:, i] = True
            elif side == "W":
                m[i, :d] = True
            else:
                m[i, T - d:] = True
    return m


for grass in ("grass_a", "grass_b"):
    g = np.asarray(tex_img[grass])
    for mask in range(16):
        em = edge_mask(mask)
        if not em.any():
            continue
        # dark rim on the road side of the border
        pad = np.pad(em, 1)
        rim = ~em & (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:])
        for i in range(9):
            x, y = (i % 3) * T, (i // 3) * T
            sub = g[y:y + T, x:x + T]
            out = np.zeros((T, T, 4), np.uint8)
            out[em, :3] = sub[em]
            out[em, 3] = 255
            out[rim, :3] = (40, 32, 24)
            out[rim, 3] = 110
            frames[f"edge_{grass}_{mask}_{i}"] = Image.fromarray(out, "RGBA")

# ------------------------------------------------------------------ objects

os.makedirs(TMP, exist_ok=True)


def obj(mid, h=None, **kw):
    dst = os.path.join(TMP, f"{mid}.png")
    return cleanup(final(mid), dst, height=h or P[mid]["h"], colors=24, **kw)


for mid in ("tent", "palisade", "torch", "rack", "cart", "reeds", "dock", "bamboo", "gate", "brazier",
            "watchtower", "arch"):
    frames[mid] = obj(mid)
frames["pine"] = obj("pine", largest=True)  # the drafts put a hut next to the tree

# banner: 4 waving frames (cloth columns shifted by a travelling sine)
banner = obj("banner", largest=True)
ba = np.asarray(banner)
pole = int(np.argmax(ba[..., 3].sum(0) > ba.shape[0] * 0.6 * 255)) if (ba[..., 3].sum(0) > ba.shape[0] * 0.6 * 255).any() else 0
for k in range(4):
    out = np.zeros_like(ba)
    for x in range(ba.shape[1]):
        dist = abs(x - pole)
        dy = int(round(math.sin(dist / 5 + k * math.pi / 2) * min(2, dist / 6)))
        out[:, x] = np.roll(ba[:, x], dy, axis=0)
    frames[f"banner_{k}"] = Image.fromarray(out, "RGBA")

# castle: intact / damaged / burning
for i, mid in enumerate(("castle", "castle_damaged", "castle_burning")):
    # keep the gate tower and some wall on each side (~192x128), drop rubble specks
    frames[f"castle_{i}"] = cleanup(final(mid), os.path.join(TMP, f"{mid}.png"), height=128, colors=32, largest=True, crop_x=(0.3, 0.7))

# flames: procedural 12x16 pixel fire, 4 frames
for k in range(4):
    im = Image.new("RGBA", (12, 16), (0, 0, 0, 0))
    px = im.load()
    r2 = np.random.default_rng(100 + k)
    for y in range(16):
        for x in range(12):
            cx = 5.5 + math.sin(y / 3 + k * 1.6) * 1.2
            w = (y / 16) * 5.2 + 0.4  # wider at the bottom
            d = abs(x - cx) / w
            if d < 1 and r2.random() > d * 0.55 + (0.35 if y < 3 else 0):
                c = (255, 236, 140) if d < 0.35 and y > 7 else (255, 160, 40) if d < 0.7 else (214, 72, 24)
                px[x, y] = c + (255,)
    frames[f"flame_{k}"] = im

# backdrop: distant mountains, pixelated, muted
mt = Image.open(final("mountains")).convert("RGB")
mt = mute(quant(mt.resize((mt.width // 2, mt.height // 2), Image.BOX), 24), 0.7, 0.95)
frames["mountains"] = mt.convert("RGBA")

# ------------------------------------------------------------------ pack (shelf packer)

items = sorted(frames.items(), key=lambda kv: (-kv[1].height, kv[0]))
W = 2048
x = y = shelf = 0
pos = {}
for name, im in items:
    if x + im.width > W:
        x, y, shelf = 0, y + shelf + 1, 0
    pos[name] = (x, y)
    x += im.width + 1
    shelf = max(shelf, im.height)
H = y + shelf
atlas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
meta = {"frames": {}, "meta": {"image": "atlas.webp", "size": {"w": W, "h": H}, "scale": "1"}}
for name, im in items:
    px, py = pos[name]
    atlas.alpha_composite(im, (px, py))
    meta["frames"][name] = {"frame": {"x": px, "y": py, "w": im.width, "h": im.height}, "rotated": False, "trimmed": False,
                            "spriteSourceSize": {"x": 0, "y": 0, "w": im.width, "h": im.height},
                            "sourceSize": {"w": im.width, "h": im.height}}
os.makedirs(OUT, exist_ok=True)
atlas.save(os.path.join(OUT, "atlas.webp"), "WEBP", lossless=True, quality=100, method=6)
json.dump(meta, open(os.path.join(OUT, "atlas.json"), "w", encoding="utf-8"), separators=(",", ":"))
prev = Image.new("RGBA", atlas.size, (58, 82, 62, 255))
prev.alpha_composite(atlas)
prev.save(os.path.join(OUT, "_preview.png"))
print(f"atlas {W}x{H}, {len(frames)} frames, {os.path.getsize(os.path.join(OUT, 'atlas.webp')) // 1024} KB")
