# 세종대왕 (신화 only) -> the game, like art/mythic/build_mythic.py: take 1 (column 0) of sejong_raw.png (4x2: top
# portraits, bottom field sprites, on #00FF00) keyed with a soft alpha, then
#   field sprite: 192x192, its figure (aura included) MYTH_H x 제갈량's figure height, the feet on his line, centred
#                 -> art/sprites/mythic/sejong.png (+ art/sprites/metrics.json generals/sejong = 제갈량's)
#   portrait:     the top square of the figure, 144x144 -> src/assets/portraits/mythic/sejong.webp
#   py -3.13 art/mythic/sejong/build_sejong.py
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[3]
RAW = Path(__file__).with_name('sejong_raw.png')
TAKE = 0
MYTH_H = 1.3


def key(img):
    a = np.asarray(img.convert('RGB')).astype(np.float32)
    edge = np.concatenate([a[:4].reshape(-1, 3), a[-4:].reshape(-1, 3), a[:, :4].reshape(-1, 3), a[:, -4:].reshape(-1, 3)])
    bg = np.median(edge, axis=0)
    dom = a[..., 1] - np.maximum(a[..., 0], a[..., 2])
    full = bg[1] - max(bg[0], bg[2])
    al = 1 - np.clip(dom / full, 0, 1)
    al = np.clip((al - 0.06) / 0.94, 0, 1)
    safe = np.maximum(al, 1e-3)[..., None]
    rgb = np.clip((a - (1 - al[..., None]) * bg) / safe, 0, 255)
    g = rgb[..., 1]
    cap = np.maximum(rgb[..., 0], rgb[..., 2])
    rgb[..., 1] = np.where(g > cap, cap + (g - cap) * 0.25, g)
    m = al > 0.08
    lab, n = ndimage.label(ndimage.binary_dilation(m, iterations=3))
    if n > 1:
        sizes = ndimage.sum(m, lab, range(1, n + 1))
        keep = np.isin(lab, [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.02])
        al = al * keep
    return Image.fromarray(np.dstack([rgb, al * 255]).astype(np.uint8), 'RGBA')


raw = Image.open(RAW).convert('RGB')
W, H = raw.size
cell = lambda c, r: raw.crop((round(W * c / 4) + 3, round(H * r / 2) + 3, round(W * (c + 1) / 4) - 3, round(H * (r + 1) / 2) - 3))
# field sprite
own = Image.open(ROOT / 'art/sprites/generals/zhugeliang.png').convert('RGBA')
ox0, oy0, ox1, oy1 = own.getbbox()
im = key(cell(TAKE, 1))
im = im.crop(im.getbbox())
h = (oy1 - oy0) * MYTH_H
k = min(h / im.height, 188 / im.width, (oy1 - 2) / im.height)
im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
c = Image.new('RGBA', (192, 192), (0, 0, 0, 0))
cx = (ox0 + ox1) / 2
c.alpha_composite(im, (int(round(min(192 - im.width, max(0, cx - im.width / 2)))), oy1 - im.height))
c.save(ROOT / 'art/sprites/mythic/sejong.png', optimize=True)
# portrait
p = key(cell(TAKE, 0))
x0, y0, x1, y1 = p.getbbox()
side = max(x1 - x0, 1)
sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
sq.alpha_composite(p.crop((x0, y0, x1, min(p.height, y0 + side))), (0, 0))
sq.resize((144, 144), Image.LANCZOS).save(ROOT / 'src/assets/portraits/mythic/sejong.webp', quality=90, method=6)
# metrics: the same as 제갈량's (the base the mythic sizes are made against)
mp = ROOT / 'art/sprites/metrics.json'
m = json.loads(mp.read_text(encoding='utf8'))
m['generals/sejong'] = m['generals/zhugeliang']
mp.write_text(json.dumps(m, indent=1) + '\n', encoding='utf8')
print('ok')
