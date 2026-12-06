"""Cut the klein icon sheets into white block icons: art/ui/aug/icons/<id>_128.webp / _256.webp + index.json + contact.png.

  py -3.13 art/ui/aug/icons/cut_icons.py [--sheets D:/ai-game/_art_tests/aug_icons/sheets]   (ComfyUI on :8188 for BiRefNet)

Cells: a fixed grid per sheet (4x4; GRID lists sheets klein drew otherwise); a blob belongs to the cell holding its centre. Alpha = the white ink's brightness (keeps the
thin black inner lines, which BiRefNet fills in); BiRefNet's mask, grown a little, only removes specks outside the
object; then tiny islands are dropped, the icon is centred on its bounding box and scaled to the same padding.
picks.json: block id -> [sheet file stem, row, col] in that grid (main sheets: their own cell; retries: picked by eye).
"""
import argparse, io, json, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent)); sys.path.insert(0, str(HERE))
import comfy
from blocks import BLOCKS

FILL = 0.84  # icon's longer side / canvas
SIZES = (128, 256)


def birefnet(path: Path) -> np.ndarray:
    cache = path.with_name(path.stem + "_mask.png")
    if not cache.exists():
        name = comfy.upload(path.read_bytes(), "aug_icon_sheet.png")
        wf = {"1": {"class_type": "LoadImage", "inputs": {"image": name}},
              "2": {"class_type": "LoadBackgroundRemovalModel", "inputs": {"bg_removal_name": "birefnet.safetensors"}},
              "3": {"class_type": "RemoveBackground", "inputs": {"bg_removal_model": ["2", 0], "image": ["1", 0]}},
              "4": {"class_type": "MaskToImage", "inputs": {"mask": ["3", 0]}},
              "5": {"class_type": "SaveImage", "inputs": {"images": ["4", 0], "filename_prefix": "aug_icon_mask"}}}
        Image.open(io.BytesIO(comfy.run(wf)[0])).convert("L").save(cache)
    return np.asarray(Image.open(cache).convert("L")) / 255.0


GRID = {"sheetr30_s5000": (3, 4)}  # (cols, rows) of sheets klein did not draw as 4x4


def cut(rgb, mask, stem, r, c):
    """The cell's icon: every ink blob whose centre lies in the cell (blobs may spill a little over the cell line)."""
    cols, rows = GRID.get(stem, (4, 4))
    H, W = mask.shape
    cw, ch = W / cols, H / rows
    luma = rgb.astype(np.float32).max(axis=2)  # max channel: a tinted part still counts as ink
    a = np.clip((luma - 40) / 160, 0, 1)
    a = a * ndimage.binary_dilation(mask > 0.3, iterations=8)  # BiRefNet: specks away from the object go
    lab, n = ndimage.label(ndimage.binary_dilation(a > 0.25, iterations=4))
    idx = np.arange(1, n + 1)
    cy, cx = np.array(ndimage.center_of_mass(np.ones_like(a), lab, idx)).T
    size = ndimage.sum(np.ones_like(a), lab, idx)
    own = (cx >= c * cw) & (cx < (c + 1) * cw) & (cy >= r * ch) & (cy < (r + 1) * ch)
    big = size[own].max()
    good = idx[own & (size >= max(80, big * 0.01))]
    a = a * np.isin(lab, good)
    a[a < 0.03] = 0
    ys, xs = np.where(a > 0.05)
    return a[ys.min():ys.max() + 1, xs.min():xs.max() + 1]


def place(a, size):
    h, w = a.shape
    s = FILL * size / max(h, w)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    im = Image.fromarray((a * 255).astype(np.uint8)).resize((nw, nh), Image.LANCZOS)
    canvas = Image.new("L", (size, size), 0)
    canvas.paste(im, ((size - nw) // 2, (size - nh) // 2))
    white = Image.new("L", (size, size), 255)
    return Image.merge("RGBA", (white, white, white, canvas))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sheets", default="D:/ai-game/_art_tests/aug_icons/sheets")
    a = ap.parse_args()
    sd = Path(a.sheets)
    picks = json.loads((HERE / "picks.json").read_text(encoding="utf-8"))
    cache = {}
    index, total = {}, 0
    tiles = []
    for bid, _ in BLOCKS:
        stem, r, c = picks[bid]
        if stem not in cache:
            p = sd / f"{stem}.png"
            rgb = np.asarray(Image.open(p).convert("RGB"))
            cache[stem] = (rgb, birefnet(p))
        rgb, mask = cache[stem]
        al = cut(rgb, mask, stem, r, c)
        index[bid] = {}
        for s in SIZES:
            im = place(al, s)
            f = HERE / f"{bid}_{s}.webp"
            im.save(f, "WEBP", quality=90, alpha_quality=90, method=6)
            total += f.stat().st_size
            index[bid][str(s)] = f.name
        tiles.append((bid, place(al, 128)))
    (HERE / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    # contact sheet
    cols, cw, ch = 10, 150, 172
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cw, rows * ch), (24, 26, 34, 255))
    d = ImageDraw.Draw(sheet)
    font = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 15)
    for i, (bid, im) in enumerate(tiles):
        x, y = (i % cols) * cw, (i // cols) * ch
        d.rectangle([x + 10, y + 6, x + 10 + 129, y + 6 + 129], fill=(40, 44, 58, 255))
        sheet.alpha_composite(im, (x + 11, y + 7))
        tw = d.textlength(bid, font=font)
        d.text((x + (cw - tw) / 2, y + 142), bid, fill=(220, 220, 220, 255), font=font)
    sheet.convert("RGB").save(HERE / "contact.png", optimize=True)
    print(len(index), "icons,", total // 1024, "KB of WebP")


if __name__ == "__main__":
    main()
