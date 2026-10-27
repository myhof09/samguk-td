"""Arena atlas: picked renders -> game-size frames -> ../map/arena.webp + arena.json (Phaser JSON-hash).
    python build_arena.py        (ComfyUI running for new BiRefNet masks; picks in picks.json)
Same finish as map v6 (art/map6/build_atlas.py): props = BiRefNet cutout, tight crop, plain area downscale to the
target size, stray pixels removed; tiles = area downscale to `px` and seamless by an offset blend (no repainting);
water_b = water shifted a few px (2-frame shimmer). Castle: the three damage states from the v6 atlas, regraded
toward the arena palette (`castle_grade` in picks.json). Writes preview_frames.png.
"""
import json, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(ROOT, "art", "map6"))
import build_atlas as ba  # noqa: E402

ba.RAW = os.path.join(HERE, "raw")
ba.A = json.load(open(os.path.join(HERE, "assets.json"), encoding="utf-8"))
OUT = os.path.join(ROOT, "art", "map")


def v6_frame(name):
    js = json.load(open(os.path.join(OUT, "atlas6.json")))
    f = js["frames"][name]["frame"]
    im = Image.open(os.path.join(OUT, "atlas6.webp")).convert("RGBA")
    return np.asarray(im.crop((f["x"], f["y"], f["x"] + f["w"], f["y"] + f["h"]))).copy()


def grade(a, g):
    """[saturation factor, value factor, cool shift]: a calmer, cooler castle next to the arena stone."""
    rgb = a[..., :3].astype(np.float32)
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    rgb = lum[..., None] + (rgb - lum[..., None]) * g[0]
    rgb *= g[1]
    rgb[..., 2] += g[2]
    rgb[..., 0] -= g[2] * 0.5
    out = a.copy()
    out[..., :3] = rgb.clip(0, 255).astype(np.uint8)
    return out


def grid4(a):
    """A 4 x 4 tile floor: move each grout line (the darkest column / row near a quarter mark) exactly onto the
    quarter marks by a piecewise-linear stretch, so the tiles sit on the 48 px cells."""
    n = a.shape[0]
    q = n // 4
    lum = a[..., :3].astype(np.float32).mean(axis=2)

    def marks(prof):
        out = [0]
        for k in (1, 2, 3):
            lo, hi = k * q - q // 4, k * q + q // 4
            out.append(lo + int(np.argmin(prof[lo:hi])))
        return out + [n]

    def warp(img, src, axis):
        dst = [0, q, 2 * q, 3 * q, n]
        idx = np.interp(np.arange(n) + 0.5, dst, src).astype(int).clip(0, n - 1)
        return np.take(img, idx, axis=axis)

    a = warp(a, marks(lum.mean(axis=0)), 1)
    lum = a[..., :3].astype(np.float32).mean(axis=2)
    return warp(a, marks(lum.mean(axis=1)), 0)


def main():
    picks = json.load(open(os.path.join(HERE, "picks.json"), encoding="utf-8"))
    frames = {}
    for uid, p in picks.items():
        if uid.startswith("_"):
            continue
        a = ba.A[uid]
        if a["kind"] == "tile":
            frames[uid] = ba.tile(p["file"], a["px"], p.get("hue"))
            if p.get("grid4"):
                frames[uid] = grid4(frames[uid])
            if "value" in p:  # darker / lighter tile, shading kept
                frames[uid][..., :3] = (frames[uid][..., :3].astype(np.float32) * p["value"]).clip(0, 255).astype(np.uint8)
            if uid == "water":
                frames["water_b"] = np.roll(np.roll(frames[uid], 3, axis=1), 2, axis=0)
        else:
            frames[uid] = ba.prop(uid, p["file"], p)
        print(uid, frames[uid].shape[:2], flush=True)
    g = picks.get("_castle_grade", [0.85, 0.95, 4])
    for s in range(3):
        frames[f"castle_{s}"] = grade(v6_frame(f"castle_{s}"), g)
    sheet = ba.pack(frames, os.path.join(OUT, "arena.webp"), os.path.join(OUT, "arena.json"))
    prev = Image.new("RGBA", (sheet.width * 2, sheet.height * 2), (40, 48, 56, 255))
    prev.alpha_composite(sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST))
    prev.save(os.path.join(HERE, "preview_frames.png"))
    print("atlas", sheet.size, os.path.getsize(os.path.join(OUT, "arena.webp")) // 1024, "KB")


if __name__ == "__main__":
    main()
