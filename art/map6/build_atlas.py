"""Map v6 atlas: picked AI renders -> game-size frames -> one atlas (lossless WebP) + Phaser JSON-hash.
    python build_atlas.py          (ComfyUI running for BiRefNet masks; picks in picks.json)
Props: BiRefNet cutout (cached), tight crop, plain area downscale to the target size (AI shading kept).
Tiles: 1024 render -> area downscale to TILE px -> seamless by an offset blend (no repainting).
Water: frame b = frame a shifted by a few px (2-frame shimmer).
Atlas is reduced to a 256-colour palette, saved as lossless WebP.
Outputs: ../map/atlas6.webp, ../map/atlas6.json, preview_frames.png
"""
import json, os, sys, time, urllib.request, uuid
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw")
OUTDIR = os.path.join(os.path.dirname(HERE), "map")
URL = "http://127.0.0.1:8188"
COMFY_OUT = r"D:\ai-game\_tools\ComfyUI\ComfyUI_windows_portable\ComfyUI\output"
A = json.load(open(os.path.join(HERE, "assets.json"), encoding="utf-8"))
TILE = 96  # tile frame size in px (2 x 2 map tiles), repeats seamlessly


def _post(path, body):
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + path, json.dumps(body).encode(), {"Content-Type": "application/json"})))


def _upload(path):
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"image\"; filename=\"{os.path.basename(path)}\"\r\nContent-Type: image/png\r\n\r\n").encode() \
        + open(path, "rb").read() + f"\r\n--{b}\r\nContent-Disposition: form-data; name=\"overwrite\"\r\n\r\ntrue\r\n--{b}--\r\n".encode()
    return json.load(urllib.request.urlopen(urllib.request.Request(URL + "/upload/image", body, {"Content-Type": f"multipart/form-data; boundary={b}"})))["name"]


def mask_of(path):
    cache = os.path.splitext(path)[0] + "_mask.png"
    if not os.path.exists(cache):
        g = {"1": {"class_type": "LoadImage", "inputs": {"image": _upload(path)}},
             "2": {"class_type": "LoadBackgroundRemovalModel", "inputs": {"bg_removal_name": "birefnet.safetensors"}},
             "3": {"class_type": "RemoveBackground", "inputs": {"bg_removal_model": ["2", 0], "image": ["1", 0]}},
             "4": {"class_type": "MaskToImage", "inputs": {"mask": ["3", 0]}},
             "5": {"class_type": "SaveImage", "inputs": {"images": ["4", 0], "filename_prefix": "map6/mask"}}}
        pid = _post("/prompt", {"prompt": g})["prompt_id"]
        while True:
            time.sleep(0.5)
            h = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
            if pid in h:
                break
        i = [i for o in h[pid]["outputs"].values() for i in o.get("images", [])][0]
        Image.open(os.path.join(COMFY_OUT, i["subfolder"], i["filename"])).convert("L").save(cache)
    return np.asarray(Image.open(cache).convert("L")) > 127


def area_down(rgb, m, w, h):
    """Plain area average of the foreground pixels; coverage > 50% -> opaque."""
    H, W = m.shape
    out = np.zeros((h, w, 4), np.uint8)
    for r in range(h):
        y0, y1 = r * H // h, (r + 1) * H // h
        for c in range(w):
            x0, x1 = c * W // w, (c + 1) * W // w
            a = m[y0:y1, x0:x1]
            if a.sum() * 2 <= a.size:
                continue
            out[r, c, :3] = rgb[y0:y1, x0:x1][a].mean(axis=0)
            out[r, c, 3] = 255
    return out


def prop(uid, file, cfg):
    path = os.path.join(RAW, file)
    rgb = np.asarray(Image.open(path).convert("RGB")).astype(np.float32)
    m = mask_of(path)
    m = ndimage.binary_erosion(m, iterations=cfg.get("erode", 3))
    if "cut" in cfg:  # [x0, y0, x1, y1] box of the raw render to keep (drops a ground disc or a neighbour)
        x0, y0, x1, y1 = cfg["cut"]
        k = np.zeros_like(m)
        k[y0:y1, x0:x1] = True
        m &= k
    lab, n = ndimage.label(m)
    if n > 1:  # the object only (largest part and big neighbours)
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        m = np.isin(lab, np.nonzero(sizes >= sizes.max() * 0.05)[0] + 1)
    ys, xs = np.where(m)
    y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    rgb, m = rgb[y0:y1, x0:x1], m[y0:y1, x0:x1]
    if "target_h" in A[uid]:
        h = A[uid]["target_h"]
        w = max(1, round(m.shape[1] * h / m.shape[0]))
    else:
        w = A[uid]["target_w"]
        h = max(1, round(m.shape[0] * w / m.shape[1]))
    a = area_down(rgb, m, w, h)
    # stray edge pixels
    op = a[..., 3] > 0
    nb = ndimage.convolve(op.astype(int), np.ones((3, 3), int), mode="constant") - op
    a[op & (nb <= 1)] = 0
    return a


def tile(file, size=TILE, hue=None):
    img = Image.open(os.path.join(RAW, file)).convert("RGB").resize((size, size), Image.BOX)
    if hue:  # [hue 0-255, saturation factor, value factor]: recolour keeping the AI shading (autumn from the green tile)
        h, s_, v = [np.asarray(c).astype(np.float32) for c in img.convert("HSV").split()]
        hh = np.full_like(h, hue[0])
        img = Image.merge("HSV", [Image.fromarray(x.clip(0, 255).astype(np.uint8)) for x in (hh, s_ * hue[1], v * hue[2])]).convert("RGB")
    a = np.asarray(img).astype(np.float32)
    s = np.roll(np.roll(a, size // 2, axis=0), size // 2, axis=1)  # seams moved to the middle
    yy, xx = np.mgrid[0:size, 0:size]
    d = np.minimum(np.minimum(xx, size - 1 - xx), np.minimum(yy, size - 1 - yy)) / (size / 2)  # 0 at the edge, 1 at the center
    w = np.clip((d - 0.15) / 0.35, 0, 1)[..., None]  # near the edges use the shifted copy (continuous across the wrap)
    out = a * w + s * (1 - w)
    return np.dstack([out, np.full((size, size), 255.0)]).astype(np.uint8)


def pack(frames, path_png, path_json, width=1024):
    """Shelf packing, 1 px gap."""
    items = sorted(frames.items(), key=lambda kv: -kv[1].shape[0])
    x = y = shelf = 0
    pos = {}
    for name, a in items:
        h, w = a.shape[:2]
        if x + w > width:
            x, y, shelf = 0, y + shelf + 1, 0
        pos[name] = (x, y, w, h)
        x += w + 1
        shelf = max(shelf, h)
    H = y + shelf
    sheet = Image.new("RGBA", (width, H), (0, 0, 0, 0))
    for name, a in items:
        x, y, w, h = pos[name]
        sheet.paste(Image.fromarray(a, "RGBA"), (x, y))
    sheet = sheet.quantize(256, method=Image.FASTOCTREE).convert("RGBA")  # 256-colour palette: ~1/3 of the bytes
    sheet.save(path_png, "WEBP", lossless=True, quality=100, method=6)
    js = {"frames": {n: {"frame": {"x": x, "y": y, "w": w, "h": h}, "rotated": False, "trimmed": False,
                         "spriteSourceSize": {"x": 0, "y": 0, "w": w, "h": h}, "sourceSize": {"w": w, "h": h}}
                     for n, (x, y, w, h) in pos.items()},
          "meta": {"image": os.path.basename(path_png), "size": {"w": width, "h": H}, "scale": "1"}}
    json.dump(js, open(path_json, "w"), indent=1)
    return sheet


def main():
    picks = json.load(open(os.path.join(HERE, "picks.json"), encoding="utf-8"))
    frames = {}
    for uid, p in picks.items():
        if uid.startswith("_"):
            continue
        kind = A[uid.split(":")[0]]["kind"] if uid.split(":")[0] in A else "prop"
        if kind == "tile":
            frames[uid] = tile(p["file"], A[uid].get("tile", TILE), p.get("hue"))
            if uid == "water":
                frames["water_b"] = np.roll(np.roll(frames[uid], 3, axis=1), 2, axis=0)
        else:
            frames[uid] = prop(p.get("asset", uid), p["file"], p)
        print(uid, frames[uid].shape[:2], flush=True)
    sheet = pack(frames, os.path.join(OUTDIR, "atlas6.webp"), os.path.join(OUTDIR, "atlas6.json"))
    prev = Image.new("RGBA", (sheet.width * 2, sheet.height * 2), (58, 82, 62, 255))
    prev.alpha_composite(sheet.resize((sheet.width * 2, sheet.height * 2), Image.NEAREST))
    prev.save(os.path.join(HERE, "preview_frames.png"))
    print("atlas", sheet.size, os.path.getsize(os.path.join(OUTDIR, "atlas6.webp")) // 1024, "KB")


if __name__ == "__main__":
    main()
