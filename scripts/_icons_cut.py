import numpy as np
from PIL import Image
from scipy import ndimage
src = r"D:\ai-game\samguk-td\art\ref\gpt-ui2\매칭아이콘.png"
out = r"D:\ai-game\samguk-td\public-one\home"
import os
os.makedirs(out, exist_ok=True)
im = Image.open(src).convert("RGBA")
a = np.array(im)[:, :, 3]
mask = a > 8
big = ndimage.binary_dilation(mask, iterations=6)
lab, n = ndimage.label(big)
objs = ndimage.find_objects(lab)
items = []
for i, sl in enumerate(objs, 1):
    if sl is None: continue
    area = int((lab[sl] == i).sum())
    if area < 5000: continue
    y0, y1 = sl[0].start, sl[0].stop
    x0, x1 = sl[1].start, sl[1].stop
    items.append((area, x0, y0, x1, y1))
items.sort(reverse=True)
items = items[:5]
# order: top row left->right, then bottom row left->right
top = sorted([it for it in items if (it[2]+it[4])/2 < 512], key=lambda t: t[1])
bot = sorted([it for it in items if (it[2]+it[4])/2 >= 512], key=lambda t: t[1])
ordered = top + bot
names = ["quick", "friend", "vs", "solo", "record"]
for name, (area, x0, y0, x1, y1) in zip(names, ordered):
    crop = im.crop((x0, y0, x1, y1))
    ca = np.array(crop)[:, :, 3]
    ys, xs = np.where(ca > 4)
    crop = crop.crop((xs.min(), ys.min(), xs.max()+1, ys.max()+1))
    w, h = crop.size
    side = int(max(w, h) * 1.10)
    canvas = Image.new("RGBA", (side, side), (0,0,0,0))
    canvas.paste(crop, ((side-w)//2, (side-h)//2), crop)
    # premultiplied resize to 320
    arr = np.array(canvas).astype(np.float32)
    alpha = arr[..., 3:4] / 255.0
    prem = np.concatenate([arr[..., :3] * alpha, arr[..., 3:4]], axis=2).astype(np.uint8)
    small = np.array(Image.fromarray(prem, "RGBA").resize((320, 320), Image.LANCZOS)).astype(np.float32)
    sa = np.clip(small[..., 3:4], 0, 255)
    rgb = np.where(sa > 0, small[..., :3] * 255.0 / np.maximum(sa, 1), 0)
    outarr = np.concatenate([np.clip(rgb, 0, 255), sa], axis=2).astype(np.uint8)
    Image.fromarray(outarr, "RGBA").save(os.path.join(out, name + ".png"), optimize=True)
    print(name, (x0, y0, x1, y1), "->", crop.size, "side", side)
